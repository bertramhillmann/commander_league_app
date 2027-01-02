import { loadLeagueInput } from './leagueGames'
import { grantFirstUnlocks, type UnlockCandidate } from './unlocks'
import type { TableUnlockNote } from './tableUnlocks'
import { resolveCatalogCards } from './cardCatalog'
import { splitCommanderNames } from '~/utils/cardpool'
import { commanderIdentityName, normalizeDeckIdentityKey } from '~/utils/deckLinks'
import { onlineGameLengthMs } from '~/utils/gameTypes'
import { buildLeagueStandings, compareGamesChronological, computeLeagueState } from '~/utils/league/engine'
import type { UnlockId } from '~/utils/unlocks'
import { buildPlayerColorCoverage, commanderColorKey } from '~/utils/commanderColors'
import { buildLeagueSeasonRanges, getResolvedLeagueSettings, hasActiveSeasons } from '~/utils/leagueSettings'
import { leagueDayOf } from '~/utils/timeZone'

/**
 * Every unlock a game can bring is handed out here, once the game is recorded, and only then
 * (server/utils/runningGameStates recordFinishedPlayTable for table games, server/utils/gameEntry
 * saveGameEntry for games entered by hand or approved). A table that is never recorded brings
 * nothing. Only games the league counts are looked at (server/utils/leagueGames: league window,
 * or the demo year; hidden games never), so older games neither unlock nor count towards a streak.
 *
 * What happened at the table during the game (a one-shot, 17 tokens, 10 Swamps …) was noted on
 * the table as it happened (server/utils/tableUnlocks) and arrives here as `tableNotes`. The
 * rules below read the recorded game and the league's games up to it.
 *
 * A player gets at most one unlock per recorded game: the first in the registry's order
 * (utils/unlocks) of those they qualify for that is still free (grantFirstUnlocks).
 */

type RawPlayer = {
  name: string
  commander?: string
  placement: number
  eliminatedBy?: string | null
  playStats?: {
    cardsDrawn?: number | null
    landsPlayed?: number | null
    landsTapped?: number | null
    swampsTapped?: number | null
    tokensDeleted?: number | null
    searches?: number | null
    lifeLockedFirst?: number | null
    raresPlayed?: number | null
    peaceMarch?: number | null
    warMarch?: number | null
    turnsTaken?: number | null
    lifeLost?: number | null
    lifeGained?: number | null
    turnMs?: number | null
    tokensCreated?: number | null
    commanderReturns?: number | null
    graveyardCards?: number | null
    fieldDragPx?: number | null
    lowestLife?: number | null
    mulligans?: number | null
    commanderTurn?: number | null
    commanders?: ReadonlyArray<{ name?: string, damageDealt?: number | null, zoneMs?: { battlefield?: number } | null }>
  } | null
}
type RawGame = { gameId: string, date: string | Date, players?: RawPlayer[], playStats?: Parameters<typeof onlineGameLengthMs>[0] | null, comments?: ReadonlyArray<{ author?: string, text?: string }> | null }
type LeaguePlayer = { name: string, commander: string, placement: number }
type LeagueGame = { gameId: string, hidden?: boolean, players: LeaguePlayer[] }
type Standing = { name: string, playerRating?: number, provisional?: boolean }

export type GameContext = {
  /** The recorded game, as saved: eliminations and what the table tracked (playStats). */
  raw: RawGame
  /** The recorded game as the league counts it: names, commanders, placements. */
  game: LeagueGame
  /** The league's games up to and including this one, oldest first, as the league counts them. */
  history: LeagueGame[]
  /** The same games as saved (for playStats), oldest first. */
  rawHistory: RawGame[]
  standings: Standing[]
  /** The league's members (the roster, dormant players left out). */
  members?: string[]
  /** Type lines of the sole winner's commanders and of everyone in an elimination (catalog cards), by lowercased card name ('' when unknown). */
  commanderTypes?: Map<string, string>
  /**
   * Color identities ('W', 'U', 'B', 'R', 'G') of commanders, by lowercased card name: of players in an elimination,
   * and of every player when the game has a sole winner (THE SPIRIT DRAGON). A card the catalog cannot find is missing.
   */
  commanderColors?: Map<string, string[]>
  /** THE UR-DRAGON: players of this game (nameKey) whose commanders now cover all five colours under the colour rule. */
  fiveColors?: Set<string>
  /** A NEW POWER IS RISING: players of this game (nameKey) three ranks or more up since the start of the game's day. */
  risers?: Set<string>
  /** DEATH IS AN ART: who watched the table game without a seat (internal names); none for games entered by hand. */
  spectators?: ReadonlyArray<{ name: string }>
}

const key = (name: string) => normalizeDeckIdentityKey(name)
/** SALTY AS FUCK: "ez" as a word of its own, "gg ez" included. */
const SALTY = /\bez\b/i
const soleWinner = <T extends { placement: number }>(players: readonly T[]) => {
  const first = players.filter(player => player.placement === 1)
  return first.length === 1 ? first[0]! : null
}
/** The single cards a league commander stands for: "Atraxa (2)" is Atraxa, partners are both. */
const commanderCards = (commander: string) => splitCommanderNames(commanderIdentityName(commander))
/** Whether a type line's front face is a creature of one of the creature types asked for. */
export const hasCreatureType = (typeLine: string, types: readonly string[]) => {
  const [front = ''] = typeLine.split(' // ')
  const subtypes = front.split(/\s+[—-]\s+/)[1] ?? ''
  return /\bCreature\b/i.test(front) && types.some(type => new RegExp(`\\b${type}\\b`, 'i').test(subtypes))
}

export const RULES = {
  GIMLI_PLAYERS: 4,
  VEGETA_RATING: 2000,
  FUUU_STREAK: 5,
  TIME_MS: 33 * 60 * 60 * 1000,
  ASH_COMMANDERS: 10,
  GOLLUM_STREAK: 17,
  WIZARD_TURN: 11,
  JACE_DRAWN: 42,
  NISSA_TAPPED: 111,
  GIDEON_LOST: 60,
  AJANI_GAINED: 100,
  TEFERI_SHARE: 0.5,
  NICOL_WINS: 3,
  GARRUK_DAMAGE: 77,
  /** Players in a game → different commanders that must have won such a game. */
  ATRAXA: { 3: 3, 4: 4 } as Record<number, number>,
  FORTY_TWO: 42,
  KRENKO_TOKENS: 100,
  SQUEE_RETURNS: 101,
  BLOOMBURROW_TYPES: ['Raccoon', 'Rat', 'Otter', 'Mouse', 'Bird', 'Bat', 'Frog'],
  LEO_SECONDS: 8,
  DIABLO_CARDS: 666,
  // 1,000,000 CSS pixels: about 265 meters (96 px to the inch).
  WANDERER_PIXELS: 1_000_000,
  BOND_STREAK: 7,
  // OH MY GOD THEY KILLED KENNY: eliminated in this many of the player's games in a row, each by someone else.
  KENNY_STREAK: 5,
  // YOUR BODY IS BROKEN: eliminated by someone else this many times over the league's games.
  BROKEN_ELIMINATIONS: 60,
  GREED_DRAWN: 1000,
  SOLEMN_LAST: 30,
  BLOOD_ELIMINATION: 111,
  RITUAL_SWAMPS: 400,
  // OPPOSITION AGENT: library searches over the league's table games.
  OPPOSITION_SEARCHES: 41,
  CLAMP_TOKENS: 444,
  SPHINX_PLAYERS: 4,
  UNTOUCHABLE_LOST: 20,
  MAZE_TURNS: 500,
  RISING_RANKS: 3,
  RISING_GAMES: 50,
  NEVERENDING_ROUNDS: 20,
  // WHAT COULD POSSIBLY GO WRONG?: mulligans taken before the winner kept.
  TIBALT_MULLIGANS: 3,
}

type Rule = (context: GameContext) => Array<{ name: string }>

/** One saved table count of this player, summed over the league's games. */
function leagueTally(rawHistory: readonly RawGame[], name: string, field: 'swampsTapped' | 'tokensDeleted' | 'turnsTaken' | 'searches') {
  let total = 0
  for (const past of rawHistory) total += past.players?.find(entry => key(entry.name) === key(name))?.playStats?.[field] ?? 0
  return total
}

/** Who qualifies with this game, per unlock. Each returns players of this game. */
export const GAME_RULES: Partial<Record<UnlockId, Rule>> = {
  // That still counts as one: a sole win in a four-player game, all three others eliminated by the winner.
  gimli: ({ raw }) => {
    const players = raw.players ?? []
    const winner = soleWinner(players)
    if (players.length !== RULES.GIMLI_PLAYERS || !winner) return []
    const others = players.filter(player => player !== winner)
    return others.every(player => player.eliminatedBy && key(player.eliminatedBy) === key(winner.name)) ? [winner] : []
  },

  // OVER 2000: a rounded rating over 2000 after this game, no longer provisional.
  vegeta: ({ game, standings }) => game.players.filter((player) => {
    const entry = standings.find(standing => key(standing.name) === key(player.name))
    return entry && !entry.provisional && typeof entry.playerRating === 'number' && Math.round(entry.playerRating) > RULES.VEGETA_RATING
  }),

  // FUCK YOU ALL: last place (a shared one too, not when everyone shares 1st) five games in a row, this one included.
  fuuu: ({ game, history }) => game.players.filter((player) => {
    let streak = 0
    for (const past of history) {
      const own = past.players.find(entry => key(entry.name) === key(player.name))
      if (!own) continue
      const last = Math.max(...past.players.map(entry => entry.placement))
      streak = last > 1 && own.placement === last ? streak + 1 : 0
    }
    return streak >= RULES.FUUU_STREAK
  }),

  // THE UR-DRAGON: the colour rule (utils/commanderColors) fulfilled: all five colours across the
  // player's league commanders with the minimum games each, without an admin's exceptions.
  urdragon: ({ game, fiveColors }) => game.players.filter(player => fiveColors?.has(key(player.name))),

  // DEATH IS AN ART: the league's 111th elimination (`eliminatedBy`, all players, games in order)
  // happened in this game: everyone who saw it, seated players first (in the game's order), then
  // the spectators of the table.
  bloodartist: ({ game, rawHistory, spectators }) => {
    const eliminations = (entry: RawGame) => (entry.players ?? []).filter(player => player.eliminatedBy).length
    const before = rawHistory.slice(0, -1).reduce((sum, entry) => sum + eliminations(entry), 0)
    const after = before + (rawHistory.length ? eliminations(rawHistory.at(-1)!) : 0)
    if (before >= RULES.BLOOD_ELIMINATION || after < RULES.BLOOD_ELIMINATION) return []
    const seated = new Set(game.players.map(player => key(player.name)))
    return [...game.players, ...(spectators ?? []).filter(spectator => !seated.has(key(spectator.name)))]
  },

  // SOLEMN SIMULACRUM: last place (as for FUCK YOU ALL) in 30 of the player's league games, this one included.
  sadrobot: ({ game, history }) => game.players.filter((player) => {
    let lasts = 0
    for (const past of history) {
      const own = past.players.find(entry => key(entry.name) === key(player.name))
      if (!own) continue
      const last = Math.max(...past.players.map(entry => entry.placement))
      if (last > 1 && own.placement === last) lasts++
    }
    return lasts >= RULES.SOLEMN_LAST
  }),

  // POT OF GREED: 1000 cards drawn from the library over the player's league table games, this one
  // included (the per-game `cardsDrawn`: opening hands and mulligans not counted).
  greed: ({ raw, rawHistory }) => (raw.players ?? []).filter((player) => {
    let drawn = 0
    for (const past of rawHistory) {
      const own = past.players?.find(entry => key(entry.name) === key(player.name))
      drawn += own?.playStats?.cardsDrawn ?? 0
    }
    return drawn >= RULES.GREED_DRAWN
  }),

  // FOR THE HORDE!: a player whose commanders' color identity includes red eliminated one whose
  // includes blue (`eliminatedBy`; partners count together). Several such players in one game:
  // only the best placed (a tie: the first of them in the game's order).
  sylvanas: ({ raw, game, commanderColors }) => {
    if (!commanderColors) return []
    const colorsOf = (name: string) => {
      const player = game.players.find(entry => key(entry.name) === key(name))
      return new Set(player ? commanderCards(player.commander).flatMap(card => commanderColors.get(card.toLowerCase()) ?? []) : [])
    }
    const horde = new Set((raw.players ?? [])
      .filter(victim => victim.eliminatedBy && key(victim.eliminatedBy) !== key(victim.name)
        && colorsOf(victim.name).has('U') && colorsOf(victim.eliminatedBy).has('R'))
      .map(victim => key(victim.eliminatedBy!)))
    const best = game.players
      .filter(player => horde.has(key(player.name)))
      .reduce<LeaguePlayer | null>((top, player) => (!top || player.placement < top.placement ? player : top), null)
    return best ? [best] : []
  },

  // BY FIRE BE PURGED!: every other player of the game was eliminated by this one (`eliminatedBy`),
  // whose commanders' color identity is red alone (partners together).
  ragnaros: ({ raw, game, commanderColors }) => {
    const players = raw.players ?? []
    if (!commanderColors || players.length < 2) return []
    return game.players.filter((player) => {
      const others = players.filter(entry => key(entry.name) !== key(player.name))
      if (!others.every(entry => entry.eliminatedBy && key(entry.eliminatedBy) === key(player.name))) return false
      const colors = new Set(commanderCards(player.commander).flatMap(card => commanderColors.get(card.toLowerCase()) ?? []))
      return colors.size === 1 && colors.has('R')
    })
  },

  // 007: seven of the player's league games in a row, this one included, without a win (placed 1st,
  // a shared 1st too) and without eliminating anyone (nobody's `eliminatedBy` names them in the
  // saved game; a game saved without eliminations counts as none).
  bond: ({ game, history, rawHistory }) => {
    const saved = new Map(rawHistory.map(past => [past.gameId, past]))
    return game.players.filter((player) => {
      let streak = 0
      for (const past of history) {
        const own = past.players.find(entry => key(entry.name) === key(player.name))
        if (!own) continue
        const eliminated = (saved.get(past.gameId)?.players ?? []).some(entry => entry.eliminatedBy && key(entry.eliminatedBy) === key(player.name))
        streak = own.placement !== 1 && !eliminated ? streak + 1 : 0
      }
      return streak >= RULES.BOND_STREAK
    })
  },

  // OH MY GOD THEY KILLED KENNY: eliminated (`eliminatedBy`, not by themselves) in each of the player's last
  // five league games, this one included, by five different players. A game saved without eliminations breaks it.
  kenny: ({ game, history, rawHistory }) => {
    const saved = new Map(rawHistory.map(past => [past.gameId, past]))
    return game.players.filter((player) => {
      const own = history.filter(past => past.players.some(entry => key(entry.name) === key(player.name))).slice(-RULES.KENNY_STREAK)
      if (own.length < RULES.KENNY_STREAK || own.at(-1)?.gameId !== game.gameId) return false
      const killers = own.map((past) => {
        const by = saved.get(past.gameId)?.players?.find(entry => key(entry.name) === key(player.name))?.eliminatedBy
        return by && key(by) !== key(player.name) ? key(by) : ''
      })
      return killers.every(Boolean) && new Set(killers).size === RULES.KENNY_STREAK
    })
  },

  // FOLLOW THE WHITE RABBIT: 33 hours of play time at the Commander table, this game included.
  time: ({ raw, rawHistory }) => (raw.players ?? []).filter((player) => {
    let total = 0
    for (const past of rawHistory) {
      if (!past.playStats || !past.players?.some(entry => key(entry.name) === key(player.name))) continue
      total += onlineGameLengthMs(past.playStats) ?? 0
    }
    return total >= RULES.TIME_MS
  }),

  // Gotta catch 'em all: a sole win with a commander that never won for this player before, the tenth to win.
  ash: ({ game, history }) => {
    const winner = soleWinner(game.players)
    if (!winner) return []
    const before = new Set<string>()
    for (const past of history) {
      if (past.gameId === game.gameId) continue
      const pastWinner = soleWinner(past.players)
      if (pastWinner && key(pastWinner.name) === key(winner.name)) before.add(key(pastWinner.commander))
    }
    const commander = key(winner.commander)
    return commander && !before.has(commander) && before.size + 1 >= RULES.ASH_COMMANDERS ? [winner] : []
  },

  // MIRROR: a sole win against another player with the same commander.
  mirror: ({ game }) => {
    const winner = soleWinner(game.players)
    const commander = winner && key(winner.commander)
    return winner && commander && game.players.some(player => player !== winner && key(player.commander) === commander) ? [winner] : []
  },

  // MY PRECIOUS: 17 of the player's games in a row with one commander, this one included.
  gollum: ({ game, history }) => game.players.filter((player) => {
    const commander = key(player.commander)
    if (!commander) return false
    let streak = 0
    for (const past of history) {
      const own = past.players.find(entry => key(entry.name) === key(player.name))
      if (own) streak = key(own.commander) === commander ? streak + 1 : 0
    }
    return streak >= RULES.GOLLUM_STREAK
  }),

  // Homer: a sole table win, none of the winner's commanders ever on the battlefield (zoneMs null: tracked only partly).
  homer: ({ raw }) => {
    const winner = soleWinner(raw.players ?? [])
    const commanders = winner?.playStats?.commanders ?? []
    return winner && commanders.length && commanders.every(commander => commander.zoneMs != null && (commander.zoneMs.battlefield ?? 0) === 0) ? [winner] : []
  },

  // THIS IS FINE: a sole table win after being down to 1 life or below.
  thisisfine: ({ raw }) => {
    const winner = soleWinner(raw.players ?? [])
    const lowest = winner?.playStats?.lowestLife
    return winner && typeof lowest === 'number' && lowest <= 1 ? [winner] : []
  },

  // WHAT COULD POSSIBLY GO WRONG?: a sole table win after 3 mulligans or more (`mulligans`, the opening hands
  // the winner threw back before keeping; a restart starts over). Games entered by hand have none.
  tibalt: ({ raw }) => {
    const winner = soleWinner(raw.players ?? [])
    const mulligans = winner?.playStats?.mulligans
    return winner && typeof mulligans === 'number' && mulligans >= RULES.TIBALT_MULLIGANS ? [winner] : []
  },

  // A WIZARD IS NEVER LATE: a sole table win, the commander first on the battlefield in the winner's 11th turn or later.
  gandalf: ({ raw }) => {
    const winner = soleWinner(raw.players ?? [])
    const turn = winner?.playStats?.commanderTurn
    return winner && typeof turn === 'number' && turn >= RULES.WIZARD_TURN ? [winner] : []
  },

  // JACE BELEREN: 42 cards drawn from the library in this table game (opening hands and mulligans not counted; null: tracked only partly).
  jace: ({ raw }) => (raw.players ?? []).filter(player => (player.playStats?.cardsDrawn ?? 0) >= RULES.JACE_DRAWN),

  // NISSA REVANE: 111 lands tapped over the league's table games, this one included.
  nissa: ({ raw, rawHistory }) => (raw.players ?? []).filter((player) => {
    let tapped = 0
    for (const past of rawHistory) {
      const own = past.players?.find(entry => key(entry.name) === key(player.name))
      tapped += own?.playStats?.landsTapped ?? 0
    }
    return tapped >= RULES.NISSA_TAPPED
  }),

  // DARK RITUAL: 400 basic Swamps tapped over the league's table games, this one included.
  darkritual: ({ raw, rawHistory }) => (raw.players ?? []).filter(player => leagueTally(rawHistory, player.name, 'swampsTapped') >= RULES.RITUAL_SWAMPS),

  // CONSECRATED SPHINX: in a four-player table game, more cards drawn (`cardsDrawn`) than the three
  // opponents together. Every player's count must be known (null: tracked only partly).
  sphinx: ({ raw }) => {
    const players = raw.players ?? []
    if (players.length !== RULES.SPHINX_PLAYERS || players.some(player => typeof player.playStats?.cardsDrawn !== 'number')) return []
    const total = players.reduce((sum, player) => sum + player.playStats!.cardsDrawn!, 0)
    return players.filter(player => player.playStats!.cardsDrawn! > total - player.playStats!.cardsDrawn!)
  },

  // THE UNTOUCHABLE: the player locked their life before any other player had changed it
  // (`lifeLockedFirst`) and lost 20 life or more in the game all the same (`lifeLost`); won or not.
  phage: ({ raw }) => (raw.players ?? []).filter(player => player.playStats?.lifeLockedFirst === 1
    && (player.playStats.lifeLost ?? 0) >= RULES.UNTOUCHABLE_LOST),

  // MAZE OF ITH: 500 turns taken (`turnsTaken`, turns ended) over the league's table games, this one included.
  // OPPOSITION AGENT: 41 library searches (`searches`, fetching a basic land included) over the league's table games,
  // this one included. Read live by server/utils/tallyUnlocks; this is the fallback at recording.
  opposition: ({ raw, rawHistory }) => (raw.players ?? []).filter(player => leagueTally(rawHistory, player.name, 'searches') >= RULES.OPPOSITION_SEARCHES),

  maze: ({ raw, rawHistory }) => (raw.players ?? []).filter(player => leagueTally(rawHistory, player.name, 'turnsTaken') >= RULES.MAZE_TURNS),

  // A NEW POWER IS RISING: three ranks or more up within one league day (worked out in awardRecordedGame: `risingPlayers`).
  saruman: ({ game, risers }) => game.players.filter(player => risers?.has(key(player.name))),

  // THE NEVERENDING STORY: a sole table win in a game that reached its 20th round (`playStats.turns`: the
  // table's round, raised each time play passes the first seat again; games entered by hand have none).
  fuchur: ({ raw }) => {
    const winner = soleWinner(raw.players ?? [])
    return winner && (raw.playStats?.turns ?? 0) >= RULES.NEVERENDING_ROUNDS ? [winner] : []
  },

  // NO SECRET INGREDIENT: a sole table win without a rare or mythic of the winner's, or under their control, ever
  // on the stack or the battlefield (`raresPlayed` 0; games saved before it was counted have none).
  panda: ({ raw }) => {
    const winner = soleWinner(raw.players ?? [])
    return winner && winner.playStats?.raresPlayed === 0 ? [winner] : []
  },

  // NOW WE SHALL HAVE PEACE: a sole win of a four-player table game by a player who attacked the other three in
  // three of their turns in a row, one each turn (`peaceMarch`, server/utils/napoleon).
  napoleon: ({ raw }) => {
    const players = raw.players ?? []
    const winner = soleWinner(players)
    return winner && players.length === 4 && winner.playStats?.peaceMarch === 1 ? [winner] : []
  },

  // PEACE WAS NEVER AN OPTION: a sole win of a four-player table game that ended in the turn in which the winner
  // attacked all three others (`warMarch`, server/utils/napoleon).
  goose: ({ raw }) => {
    const players = raw.players ?? []
    const winner = soleWinner(players)
    return winner && players.length === 4 && winner.playStats?.warMarch === 1 ? [winner] : []
  },

  // SALTY AS FUCK: the sole winner's own comment on the game says "ez" ("gg ez" too; any case, as a word).
  // Comments are saved with the game: written when finishing at the table, or with a game entered by hand.
  tergrid: ({ raw }) => {
    const winner = soleWinner(raw.players ?? [])
    return winner && (raw.comments ?? []).some(comment => key(comment.author ?? '') === key(winner.name) && SALTY.test(comment.text ?? '')) ? [winner] : []
  },

  // SKULLCLAMP: 444 creature tokens removed from the battlefield (deleted or moved off it) over the league's table games, this one included.
  skullclamp: ({ raw, rawHistory }) => (raw.players ?? []).filter(player => leagueTally(rawHistory, player.name, 'tokensDeleted') >= RULES.CLAMP_TOKENS),

  // GIDEON JURA: a sole table win after losing more than 60 life over the game (life gained back does not undo it; commander damage counts).
  gideon: ({ raw }) => {
    const winner = soleWinner(raw.players ?? [])
    const lost = winner?.playStats?.lifeLost
    return winner && typeof lost === 'number' && lost > RULES.GIDEON_LOST ? [winner] : []
  },

  // AJANI GOLDMANE: more than 100 life gained in this table game, won or not.
  ajani: ({ raw }) => (raw.players ?? []).filter(player => (player.playStats?.lifeGained ?? 0) > RULES.AJANI_GAINED),

  // BEND TIME: the player's turns took more than half of this table game's time (all players' turn times added up).
  teferi: ({ raw }) => {
    const players = raw.players ?? []
    if (players.length < 2 || !players.every(player => typeof player.playStats?.turnMs === 'number')) return []
    const total = players.reduce((sum, player) => sum + player.playStats!.turnMs!, 0)
    return total > 0 ? players.filter(player => player.playStats!.turnMs! > total * RULES.TEFERI_SHARE) : []
  },

  // NICOL BOLAS: the player's last three league games, this one included, are sole wins, each with a different commander.
  nicol: ({ game, history }) => {
    const winner = soleWinner(game.players)
    if (!winner) return []
    const own = history.filter(past => past.players.some(entry => key(entry.name) === key(winner.name))).slice(-RULES.NICOL_WINS)
    if (own.length < RULES.NICOL_WINS) return []
    const commanders = new Set<string>()
    for (const past of own) {
      const pastWinner = soleWinner(past.players)
      if (!pastWinner || key(pastWinner.name) !== key(winner.name)) return []
      commanders.add(key(pastWinner.commander))
    }
    return commanders.size === RULES.NICOL_WINS ? [winner] : []
  },

  // APEX PREDATOR: 77 commander damage dealt by one of the player's commanders (by name) over the league's table games, one they played in this one.
  garruk: ({ raw, rawHistory }) => (raw.players ?? []).filter((player) => {
    const playing = new Set((player.playStats?.commanders ?? []).map(commander => key(commander.name ?? '')).filter(Boolean))
    const dealt = new Map<string, number>()
    for (const past of rawHistory) {
      const own = past.players?.find(entry => key(entry.name) === key(player.name))
      for (const commander of own?.playStats?.commanders ?? []) {
        const name = key(commander.name ?? '')
        if (playing.has(name)) dealt.set(name, (dealt.get(name) ?? 0) + (commander.damageDealt ?? 0))
      }
    }
    return [...dealt.values()].some(total => total >= RULES.GARRUK_DAMAGE)
  }),

  // GRAND UNIFIER: 3 different commanders with a sole win in a 3-player game each, and 4 with a sole win in a 4-player game each; complete with this game, not before.
  atraxa: ({ game, history }) => {
    const winner = soleWinner(game.players)
    if (!winner || !(game.players.length in RULES.ATRAXA)) return []
    const complete = (games: readonly LeagueGame[]) => {
      const winners = new Map<number, Set<string>>()
      for (const past of games) {
        const pastWinner = soleWinner(past.players)
        if (!pastWinner || key(pastWinner.name) !== key(winner.name)) continue
        const commanders = winners.get(past.players.length) ?? new Set<string>()
        commanders.add(key(pastWinner.commander))
        winners.set(past.players.length, commanders)
      }
      return Object.entries(RULES.ATRAXA).every(([players, needed]) => (winners.get(Number(players))?.size ?? 0) >= needed)
    }
    return complete(history) && !complete(history.filter(past => past.gameId !== game.gameId)) ? [winner] : []
  },

  // FORTY-TWO: this is the player's 42nd league game. Several at once: only the best placed of them (the winner, if among them).
  fortytwo: ({ game, history }) => {
    const reached = game.players.filter(player =>
      history.filter(past => past.players.some(entry => key(entry.name) === key(player.name))).length === RULES.FORTY_TWO)
    const best = Math.min(...reached.map(player => player.placement))
    return reached.filter(player => player.placement === best)
  },

  // ALL WILL BE ONE: with one commander (one they play in this game), the player has eliminated every other league member at least once over the league's games.
  elesh: ({ raw, rawHistory, members = [] }) => (raw.players ?? []).filter((player) => {
    const others = new Set(members.map(key).filter(member => member !== key(player.name)))
    const commander = key(player.commander ?? '')
    if (!others.size || !commander) return false
    const victims = new Set<string>()
    for (const past of rawHistory) {
      const killer = past.players?.find(entry => key(entry.name) === key(player.name))
      if (!killer || key(killer.commander ?? '') !== commander) continue
      for (const entry of past.players ?? []) {
        if (entry.eliminatedBy && key(entry.eliminatedBy) === key(player.name)) victims.add(key(entry.name))
      }
    }
    return [...others].every(member => victims.has(member))
  }),

  // MOB BOSS: 100 or more tokens created in this table game (tokens and token copies put onto the battlefield), won or not.
  krenko: ({ raw }) => (raw.players ?? []).filter(player => (player.playStats?.tokensCreated ?? 0) >= RULES.KRENKO_TOKENS),

  // THE IMMORTAL: the player's commanders (any of them) went back to the command zone 101 times over the league's table games, this one included.
  squee: ({ raw, rawHistory }) => (raw.players ?? []).filter((player) => {
    let returns = 0
    for (const past of rawHistory) {
      const own = past.players?.find(entry => key(entry.name) === key(player.name))
      returns += own?.playStats?.commanderReturns ?? 0
    }
    return returns >= RULES.SQUEE_RETURNS
  }),

  // LORD OF TERROR: 666 of the player's own cards put into their graveyard over the league's table games, this one included.
  diablo: ({ raw, rawHistory }) => (raw.players ?? []).filter((player) => {
    let cards = 0
    for (const past of rawHistory) {
      const own = past.players?.find(entry => key(entry.name) === key(player.name))
      cards += own?.playStats?.graveyardCards ?? 0
    }
    return cards >= RULES.DIABLO_CARDS
  }),

  // THE DARK WANDERER: the player's cards dragged across their own battlefield, in pixels on their
  // own screen, over their league table games up to this one (server/utils/wanderer).
  wanderer: ({ raw, rawHistory }) => (raw.players ?? []).filter((player) => {
    let px = 0
    for (const past of rawHistory) {
      const own = past.players?.find(entry => key(entry.name) === key(player.name))
      px += own?.playStats?.fieldDragPx ?? 0
    }
    return px >= RULES.WANDERER_PIXELS
  }),

  // BLOOMBURROW: the sole winner's commander (one of them, with partners) is a Raccoon, Rat, Otter,
  // Mouse, Bird, Bat or Frog creature: the front face's creature types, as the card catalog has them.
  bria: ({ game, commanderTypes }) => {
    const winner = soleWinner(game.players)
    if (!winner || !commanderTypes) return []
    return commanderCards(winner.commander)
      .some(name => hasCreatureType(commanderTypes.get(name.toLowerCase()) ?? '', RULES.BLOOMBURROW_TYPES)) ? [winner] : []
  },

  // RED BULL: last place (a shared one too) in a game won alone by a player whose commander (front face;
  // one of partners) is a Unicorn creature, by the card catalog's type line (`commanderTypes`, as for bria).
  redbull: ({ game, commanderTypes }) => {
    const winner = soleWinner(game.players)
    if (!winner || !commanderTypes) return []
    if (!commanderCards(winner.commander).some(name => hasCreatureType(commanderTypes.get(name.toLowerCase()) ?? '', ['Unicorn']))) return []
    const last = Math.max(...game.players.map(player => player.placement))
    return last > 1 ? game.players.filter(player => player.placement === last) : []
  },

  // THE SPIRIT DRAGON: a sole win with a colorless commander (partners together; every card known to the
  // catalog) against opponents whose commanders' colour identities together hold all five colours.
  ugin: ({ game, commanderColors }) => {
    const winner = soleWinner(game.players)
    if (!winner || !commanderColors || game.players.length < 2) return []
    const own = commanderCards(winner.commander)
    if (!own.length || !own.every(card => commanderColors.get(card.toLowerCase())?.length === 0)) return []
    const opposed = new Set(game.players
      .filter(player => player !== winner)
      .flatMap(player => commanderCards(player.commander).flatMap(card => commanderColors.get(card.toLowerCase()) ?? [])))
    return ['W', 'U', 'B', 'R', 'G'].every(color => opposed.has(color)) ? [winner] : []
  },

  // CLEVER GIRL: eliminated (`eliminatedBy`) a player whose commander (front face; one of partners) is a Human
  // creature, with a commander that is a Dinosaur creature (catalog type lines, `commanderTypes`).
  clevergirl: ({ raw, game, commanderTypes }) => {
    if (!commanderTypes) return []
    const isOf = (name: string, type: string) => commanderCards(game.players.find(player => key(player.name) === key(name))?.commander ?? '')
      .some(card => hasCreatureType(commanderTypes.get(card.toLowerCase()) ?? '', [type]))
    const hunters = new Set((raw.players ?? [])
      .filter(prey => prey.eliminatedBy && key(prey.eliminatedBy) !== key(prey.name) && isOf(prey.name, 'Human') && isOf(prey.eliminatedBy, 'Dinosaur'))
      .map(prey => key(prey.eliminatedBy!)))
    return game.players.filter(player => hunters.has(key(player.name)))
  },

  // TASK FAILED SUCCESSFULLY: a sole table win with the fewest cards drawn, lands played and life gained of all
  // players, each (a tie counts as fewest). Every player's three counts must be known (games entered by hand: none).
  bean: ({ raw }) => {
    const players = raw.players ?? []
    const winner = soleWinner(players)
    if (!winner || players.length < 2) return []
    const counts = (['cardsDrawn', 'landsPlayed', 'lifeGained'] as const).map(field => players.map(player => player.playStats?.[field]))
    if (counts.some(values => values.some(value => typeof value !== 'number'))) return []
    const at = players.indexOf(winner)
    return counts.every(values => (values as number[]).every(value => values[at]! <= value)) ? [winner] : []
  },

  // YOUR BODY IS BROKEN: eliminated (`eliminatedBy`, not by themselves) in 60 of the league's games, this one included.
  broken: ({ raw, rawHistory }) => (raw.players ?? []).filter((player) => {
    let times = 0
    for (const past of rawHistory) {
      const by = past.players?.find(entry => key(entry.name) === key(player.name))?.eliminatedBy
      if (by && key(by) !== key(player.name)) times++
    }
    return times >= RULES.BROKEN_ELIMINATIONS
  }),

  // FINALLY: a sole win with a commander that the same player had finished second with 8 times or
  // more in the league's earlier games ("Atraxa (2)" is Atraxa). Earlier wins with it do not matter.
  leo: ({ game, history }) => {
    const winner = soleWinner(game.players)
    if (!winner) return []
    const commander = key(commanderIdentityName(winner.commander))
    let seconds = 0
    for (const past of history) {
      if (past.gameId === game.gameId) continue
      const entry = past.players.find(player => key(player.name) === key(winner.name))
      if (entry?.placement === 2 && key(commanderIdentityName(entry.commander)) === commander) seconds++
    }
    return seconds >= RULES.LEO_SECONDS ? [winner] : []
  },
}

/**
 * Type lines of commanders, by lowercased card name: the sole winner's (BLOOMBURROW, RED BULL) and
 * those of everyone in one of the game's eliminations (CLEVER GIRL). A card the catalog cannot find is ''.
 */
async function gameCommanderTypes(raw: RawGame, game: LeagueGame) {
  const winner = soleWinner(game.players)
  const involved = new Set((raw.players ?? []).flatMap(player => player.eliminatedBy ? [key(player.name), key(player.eliminatedBy)] : []))
  const names = [...new Set(game.players
    .filter(player => player === winner || involved.has(key(player.name)))
    .flatMap(player => commanderCards(player.commander)))]
  if (!names.length) return new Map<string, string>()
  try {
    const { cards } = await resolveCatalogCards(names.map(name => ({ name })), true)
    return new Map(names.map((name, index) => [name.toLowerCase(), String((cards[index] as { type_line?: string } | null)?.type_line ?? '')]))
  } catch (error) {
    console.error('[unlocks] Commander types for game', game.gameId, 'could not be looked up', error)
    return new Map<string, string>()
  }
}

/**
 * Color identities of the commanders of everyone in one of the game's eliminations (FOR THE HORDE!,
 * BY FIRE BE PURGED!), and of every player when the game has a sole winner (THE SPIRIT DRAGON).
 * A card the catalog cannot find is left out, so it is never taken for colorless.
 */
async function gameCommanderColors(raw: RawGame, game: LeagueGame) {
  const involved = new Set((raw.players ?? []).flatMap(player => player.eliminatedBy ? [key(player.name), key(player.eliminatedBy)] : []))
  const everyone = Boolean(soleWinner(game.players))
  const names = [...new Set(game.players.filter(player => everyone || involved.has(key(player.name))).flatMap(player => commanderCards(player.commander)))]
  if (!names.length) return new Map<string, string[]>()
  try {
    const { cards } = await resolveCatalogCards(names.map(name => ({ name })), true)
    return new Map(names.flatMap((name, index) => {
      const card = cards[index] as { color_identity?: unknown } | null
      if (!card) return []
      const colors = card.color_identity
      return [[name.toLowerCase(), Array.isArray(colors) ? colors.map(String) : []] as [string, string[]]]
    }))
  } catch (error) {
    console.error('[unlocks] Commander colors for game', game.gameId, 'could not be looked up', error)
    return new Map<string, string[]>()
  }
}

/**
 * THE UR-DRAGON: players of this game who fulfil the colour rule after it, as the app counts it
 * (buildPlayerColorCoverage: commanders with the rating's minimum games, colour identities from the
 * catalog, a pair as both cards together), but without exceptions an admin made. A commander the
 * catalog cannot place leaves the player out this time.
 */
async function fiveColorPlayers(game: LeagueGame, history: readonly LeagueGame[], minimumGames: number) {
  const players = new Set(game.players.map(player => key(player.name)))
  const games = new Map<string, Map<string, number>>()
  for (const past of history) {
    for (const player of past.players) {
      if (!players.has(key(player.name)) || !player.commander) continue
      const own = games.get(key(player.name)) ?? new Map<string, number>()
      own.set(player.commander, (own.get(player.commander) ?? 0) + 1)
      games.set(key(player.name), own)
    }
  }
  const commanders = [...new Set([...games.values()].flatMap(own => [...own.keys()]))]
  const cardNames = [...new Set(commanders.flatMap(commanderCards))]
  if (!cardNames.length) return new Set<string>()
  try {
    const { cards } = await resolveCatalogCards(cardNames.map(name => ({ name })), true)
    const colorsOf = new Map(cardNames.map((name, index) => {
      const colors = (cards[index] as { color_identity?: unknown } | null)?.color_identity
      return [name.toLowerCase(), Array.isArray(colors) ? colors.map(String) : null]
    }))
    const identities: Record<string, string[] | undefined> = {}
    for (const commander of commanders) {
      const parts = commanderCards(commander).map(name => colorsOf.get(name.toLowerCase()) ?? null)
      if (parts.length && parts.every(Boolean)) identities[commanderColorKey(commander)] = [...new Set(parts.flat() as string[])]
    }
    return new Set([...games].filter(([, own]) => {
      const coverage = buildPlayerColorCoverage(own, identities, minimumGames, false)
      return coverage.status === 'complete'
    }).map(([player]) => player))
  } catch (error) {
    console.error('[unlocks] Commander colours for game', game.gameId, 'could not be looked up', error)
    return new Set<string>()
  }
}

/**
 * Every unlock the recorded game qualifies its players for: table notes first, in the order they
 * happened. A note read off the final board (`ifWinner`) counts only for the game's sole winner.
 */
export function gameCandidates(context: GameContext, tableNotes: readonly TableUnlockNote[] = []): UnlockCandidate[] {
  const winner = soleWinner(context.game.players)
  const candidates: UnlockCandidate[] = tableNotes
    .filter(note => !note.ifWinner || (winner && key(winner.name) === note.key))
    .map(note => ({ id: note.id, player: { name: note.name, nameKey: note.key } }))
  for (const [id, rule] of Object.entries(GAME_RULES) as Array<[UnlockId, Rule]>) {
    for (const player of rule(context)) candidates.push({ id, player: { name: player.name, nameKey: key(player.name) } })
  }
  return candidates
}

type LeagueInput = Awaited<ReturnType<typeof loadLeagueInput>>['input']

/** Places in the standings as the pages show them (dormant players left out), from these games only. */
async function ranksAfter(input: LeagueInput, dormant: ReadonlySet<string>, games: readonly RawGame[]) {
  const subset = { ...input, rawGames: games as LeagueInput['rawGames'] }
  const state = await computeLeagueState(subset, { yieldEvery: 5 })
  const ranks = new Map<string, number>()
  buildLeagueStandings(state.players, input.rawSettings, { games: [...state.games].sort(compareGamesChronological), gameRecords: state.gameRecords })
    .filter(entry => !dormant.has(key(entry.name)))
    .forEach((entry, index) => ranks.set(key(entry.name), index + 1))
  return ranks
}

/**
 * A NEW POWER IS RISING: players of the game RULES.RISING_RANKS places or more higher in the
 * standings right after it than at the start of its league day (German time; the league's games
 * dated before that day). Only once RULES.RISING_GAMES league games were dated before that day,
 * and only for players who already played in the same season before that day: a day with their
 * first game of the season (or their first game at all) does not count.
 */
export async function risingPlayers(input: LeagueInput, players: ReadonlyArray<{ name: string, dormant?: boolean }>, rawGames: readonly RawGame[], at: number, game: LeagueGame) {
  const risers = new Set<string>()
  const day = leagueDayOf(rawGames[at]!.date)
  const before = rawGames.filter(entry => leagueDayOf(entry.date) < day)
  if (before.length < RULES.RISING_GAMES) return risers
  const settings = getResolvedLeagueSettings(input.rawSettings)
  const season = hasActiveSeasons(settings.seasons)
    ? buildLeagueSeasonRanges(settings.seasons).find(range => range.startDate <= day && day <= range.endDate)
    : undefined
  const seasonStart = season?.startDate ?? ''
  const candidates = game.players.filter(player => before.some(entry => leagueDayOf(entry.date) >= seasonStart
    && entry.players?.some(other => key(other.name) === key(player.name))))
  if (!candidates.length) return risers
  const dormant = new Set(players.filter(player => player.dormant).map(player => key(player.name)))
  const [start, now] = await Promise.all([ranksAfter(input, dormant, before), ranksAfter(input, dormant, rawGames.slice(0, at + 1))])
  for (const player of candidates) {
    const from = start.get(key(player.name))
    const to = now.get(key(player.name))
    if (from && to && from - to >= RULES.RISING_RANKS) risers.add(key(player.name))
  }
  return risers
}

/** After a game was recorded. Never throws. */
export function awardRecordedGame(gameId: string, tableNotes: readonly TableUnlockNote[] = [], spectators: ReadonlyArray<{ name: string }> = []) {
  void (async () => {
    const { input, players } = await loadLeagueInput()
    const rawGames = [...input.rawGames as RawGame[]].sort(compareGamesChronological)
    const at = rawGames.findIndex(game => game.gameId === gameId)
    // Not a game the league counts (outside the league window, hidden): nothing to hand out.
    if (at < 0) return

    const state = await computeLeagueState(input, { yieldEvery: 5 })
    const leagueGames = [...state.games].sort(compareGamesChronological) as LeagueGame[]
    const game = leagueGames.find(entry => entry.gameId === gameId)
    if (!game) return
    const standings = buildLeagueStandings(state.players, input.rawSettings, { games: leagueGames as typeof state.games, gameRecords: state.gameRecords }) as Standing[]
    const rawHistory = rawGames.slice(0, at + 1)
    const ids = new Set(rawHistory.map(entry => entry.gameId))
    const history = leagueGames.filter(entry => !entry.hidden && ids.has(entry.gameId))

    const members = players.filter(player => !player.dormant).map(player => player.name)
    const commanderTypes = await gameCommanderTypes(rawGames[at]!, game)
    const commanderColors = await gameCommanderColors(rawGames[at]!, game)
    const minimumGames = getResolvedLeagueSettings(input.rawSettings).playerRating.minimumGamesForAverageCommanderMmr
    const fiveColors = await fiveColorPlayers(game, history, minimumGames)
    const risers = await risingPlayers(input, players, rawGames, at, game)
    await grantFirstUnlocks(gameCandidates({ raw: rawGames[at]!, game, history, rawHistory, standings, members, commanderTypes, commanderColors, fiveColors, spectators, risers }, tableNotes))
  })().catch(error => console.error('[unlocks] Unlocks for game', gameId, 'could not be handed out', error))
}
