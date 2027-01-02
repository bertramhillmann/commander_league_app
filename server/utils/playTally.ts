import { isLandCard, type PlayZone } from '../../utils/play'
import type { PlayTable } from './playTable'
import { noteTurnEnded } from './forrest'
import { notePeaceAttack, notePeaceTurnEnded } from './napoleon'
import { noteDummy } from './dummy'
import { isBasicSwamp, isCreature, type BoardCard } from './boardUnlocks'

// What the online table counts for each player during a game, saved with the result
// (server/models/Game.ts, players[].playStats) for the records on /statistics (utils/tableStats).
// Players never see it at the table. Counting stops once the game is over.

export type PlayerTally = {
  /** Turns the player took, and the play time they spent on them (see TableStats.playedMs). */
  turnsTaken: number
  turnMs: number
  longestTurnMs: number
  /** Life lost and gained over the game, commander damage included; biggestHit: most life lost in one change. */
  lifeLost: number
  lifeGained: number
  biggestHit: number
  lowestLife: number
  /** Cards moved from hand or command zone onto the stack or battlefield: lands apart from the rest. */
  spellsCast: number
  landsPlayed: number
  /** Tokens and token copies put onto the battlefield. */
  tokensCreated: number
  /** Cards looked at by scry and surveil. */
  cardsLooked: number
  /** Library searches, fetching a basic land included. */
  searches: number
  /** Times one of the player's commanders left the battlefield for another zone. */
  commanderRemovals: number
  /**
   * The player's own turn (1 = their first) in which one of their commanders first came onto the
   * battlefield; between their turns, the turn they last took. Unset while none has.
   */
  commanderTurn?: number
  /** Lands the player tapped (untapped to tapped, lands they control; "NISSA REVANE", server/utils/gameUnlocks). */
  landsTapped?: number
  /** Basic Swamps among them (Snow-Covered too; no tokens or face-down cards; "DARK RITUAL", server/utils/tallyUnlocks). */
  swampsTapped?: number
  /** Creature tokens the player removed from the battlefield, deleted or moved away ("SKULLCLAMP", server/utils/tallyUnlocks). */
  tokensDeleted?: number
  /** 1 once the player locked their life before any other player had changed it ("THE UNTOUCHABLE", server/utils/gameUnlocks). */
  lifeLockedFirst?: number
  /** Times one of the player's commanders went back to the command zone from another zone ("THE IMMORTAL", server/utils/gameUnlocks). */
  commanderReturns?: number
  /** The player's own cards (no tokens) put into their graveyard from any other zone, milled ones too ("LORD OF TERROR", server/utils/gameUnlocks). */
  graveyardCards?: number
  /** Pixels the player dragged cards across their own battlefield, on their own screen ("THE DARK WANDERER", server/utils/wanderer). */
  fieldDragPx?: number
  /**
   * Rare and mythic cards (no tokens) that went onto the stack or the battlefield, the player's own or
   * under their control there ("NO SECRET INGREDIENT", server/utils/gameUnlocks). 0 from the start of a
   * tally, so a saved 0 means none; tallies begun before it have none.
   */
  raresPlayed?: number
  /** 1 once the player attacked three different players in three of their turns in a row, one each turn ("NOW WE SHALL HAVE PEACE", server/utils/napoleon). */
  peaceMarch?: number
  /** 1 while the player attacked all three others in their current turn, kept if the game ends in it ("PEACE WAS NEVER AN OPTION", server/utils/napoleon). */
  warMarch?: number
}

export type TallyState = {
  /** Counting began mid-game (a table running when this was added): nothing is saved from it. */
  partial?: boolean
  players: Record<string, PlayerTally>
  /** Each player's life as last seen, to tell what changed. */
  life: Record<string, number>
  /** Whose turn it is, and the play time it began at. */
  turn?: { key: string, since: number }
  /** Each player's turns in a row of 30 seconds or less ("RUN FORREST RUN", server/utils/forrest). */
  quickTurns?: Record<string, number>
  /** Creatures each player moved from their graveyard onto the battlefield ("LILIANA VESS", server/utils/liliana). */
  reanimated?: Record<string, number>
  /** Red instants and sorceries cast from hand, by card id, until they reach the graveyard; and how many did, per owner ("CHANDRA NALAAR", server/utils/chandra). */
  castFromHand?: string[]
  redSpells?: Record<string, number>
  /** The different cards each player had in their scry zone, up to 21 ("THE FATE SHIFTER", server/utils/aminatou). */
  scried?: Record<string, string[]>
  /** Cards gone from the battlefield into exile and not out again; and how often each came back onto the battlefield ("DISPLACER KITTEN", server/utils/kitten). */
  blinking?: string[]
  blinks?: Record<string, number>
  /** How often each commander card (by card id) arrived on the battlefield from another zone ("THIS ISN'T EVEN MY FINAL FORM", server/utils/goku). */
  commanderArrivals?: Record<string, number>
  /** Players whose life (or commander damage) another player has changed ("THE UNTOUCHABLE", server/utils/gameUnlocks). */
  lifeTouched?: string[]
  /** Each player's turns passed in a row having only drawn; -1 once they did something this turn ("IS MAYONNAISE AN INSTRUMENT?", server/utils/mayonnaise). */
  idlePasses?: Record<string, number>
  /** The different instant and sorcery cards each player put onto the stack, up to 15 ("NARSET, ENLIGHTENED MASTER", server/utils/narset). */
  stackSpells?: Record<string, string[]>
  /** Own cards each player cast from their graveyard, still on the stack; and the permanent types of the cards each brought from their graveyard onto the battlefield, by card id ("NOTHING GOES TO WASTE", server/utils/muldrotha). */
  graveCast?: string[]
  wasteTypes?: Record<string, Record<string, string[]>>
  /** The players attacked in this turn by the player on turn, each player's run of turns with one attacked, and whether this turn set their mark ("NOW WE SHALL HAVE PEACE", server/utils/napoleon). */
  peace?: { targets: string[], runs: Record<string, string[]>, marked?: boolean, war?: boolean, turns?: Array<{ key: string, targets: string[] }> }
}

type Seat = PlayTable['players'][number]

/** What an action is about to change, taken before it is applied. */
export type ActionBefore = { zones: Map<string, PlayZone>, library: number, searching: boolean }

function emptyTally(life: number): PlayerTally {
  return {
    turnsTaken: 0, turnMs: 0, longestTurnMs: 0, lifeLost: 0, lifeGained: 0, biggestHit: 0, lowestLife: life,
    spellsCast: 0, landsPlayed: 0, tokensCreated: 0, cardsLooked: 0, searches: 0, commanderRemovals: 0, raresPlayed: 0,
  }
}

/** The table's tally, begun now if it has none; a table already under way counts as partial. */
export function tallyState(table: PlayTable): TallyState {
  const stats = table.stats!
  return stats.tally ??= {
    ...(stats.partial || table.turnNumber > 1 ? { partial: true } : {}),
    players: {},
    life: Object.fromEntries(table.players.map(player => [player.key, player.life])),
  }
}

function tallyOf(state: TallyState, key: string, life = 40) {
  return state.players[key] ??= emptyTally(life)
}

/**
 * After every change to a running table: life lost and gained since the last look, and the
 * turn clock. A turn ends when play passes to another player or the game is over.
 */
export function tallyChanges(table: PlayTable, running: boolean) {
  const state = tallyState(table)
  const playedMs = table.stats!.playedMs
  for (const player of table.players) {
    const before = state.life[player.key]
    state.life[player.key] = player.life
    const tally = tallyOf(state, player.key, before ?? player.life)
    if (!running || before === undefined) continue
    const delta = player.life - before
    if (delta < 0) {
      tally.lifeLost += -delta
      tally.biggestHit = Math.max(tally.biggestHit, -delta)
    } else if (delta > 0) {
      tally.lifeGained += delta
    }
    tally.lowestLife = Math.min(tally.lowestLife, player.life)
  }

  const current = running ? table.players[table.turnIndex]?.key : undefined
  if (state.turn?.key === current) return
  if (state.turn) {
    const tally = tallyOf(state, state.turn.key)
    const ms = Math.max(0, playedMs - state.turn.since)
    tally.turnsTaken++
    tally.turnMs += ms
    tally.longestTurnMs = Math.max(tally.longestTurnMs, ms)
    noteTurnEnded(table, state, table.players.find(player => player.key === state.turn!.key), ms)
    notePeaceTurnEnded(state, state.turn.key, running, tally)
  }
  state.turn = current ? { key: current, since: playedMs } : undefined
  // Attacked by each of the three others, one after another, and back on turn: TRAININGS DUMMY (server/utils/dummy).
  if (current) noteDummy(table, state, current)
}

/** A commander left the battlefield for another zone (its clock moved on, see trackStats). */
export function tallyCommanderRemoval(table: PlayTable, ownerKey: string) {
  tallyOf(tallyState(table), ownerKey).commanderRemovals++
}

/** One of the player's commanders came onto the battlefield: the first time, notes the turn. */
export function tallyCommanderEntry(table: PlayTable, ownerKey: string) {
  const state = tallyState(table)
  const tally = tallyOf(state, ownerKey)
  tally.commanderTurn ??= tally.turnsTaken + (state.turn?.key === ownerKey ? 1 : 0)
}

/** A card was just tapped (it was untapped): a land counts for its controller while the game runs. */
export function tallyLandTap(table: PlayTable, card: BoardCard & { zone: PlayZone, faceDown: boolean, transformed: boolean }) {
  if (card.zone !== 'battlefield' || !isLandCard(card) || !table.stats || table.stats.endedAt !== undefined) return
  const tally = tallyOf(tallyState(table), card.controller)
  tally.landsTapped = (tally.landsTapped ?? 0) + 1
  if (isBasicSwamp(card)) tally.swampsTapped = (tally.swampsTapped ?? 0) + 1
}

/** A token on the battlefield as a creature, before it is deleted or moved where it ceases to exist. */
export function isCreatureToken(card: BoardCard) {
  return Boolean(card.token) && !card.ability && card.zone === 'battlefield' && isCreature(card)
}

/** Another player changed this player's life or commander damage, while the game runs. */
export function tallyLifeTouched(table: PlayTable, targetKey: string) {
  if (!table.stats || table.stats.endedAt !== undefined) return
  const state = tallyState(table)
  if (!state.lifeTouched?.includes(targetKey)) (state.lifeTouched ??= []).push(targetKey)
}

/** The player locked their life: noted when nobody else had changed it yet, while the game runs. */
export function tallyLifeLock(table: PlayTable, key: string) {
  if (!table.stats || table.stats.endedAt !== undefined) return
  const state = tallyState(table)
  if (state.lifeTouched?.includes(key)) return
  tallyOf(state, key).lifeLockedFirst = 1
}

/** A creature token left the battlefield for good, by this player's hand (delete, or moved off it), while the game runs. */
export function tallyTokenDeleted(table: PlayTable, actorKey: string) {
  if (!table.stats || table.stats.endedAt !== undefined) return
  const tally = tallyOf(tallyState(table), actorKey)
  tally.tokensDeleted = (tally.tokensDeleted ?? 0) + 1
}

/** A card went into its owner's graveyard from another zone (a token does not count), while the game runs. */
export function tallyGraveyardCard(table: PlayTable, card: { owner: string, token?: boolean }) {
  if (card.token || !table.stats || table.stats.endedAt !== undefined) return
  const tally = tallyOf(tallyState(table), card.owner)
  tally.graveyardCards = (tally.graveyardCards ?? 0) + 1
}

const RARE = new Set(['rare', 'mythic'])

/**
 * A card just went onto the stack or the battlefield, while the game runs: a rare or mythic (no token)
 * counts for its owner and for whoever controls it there. A tally begun before the count was kept stays without it.
 */
export function tallyRarePlayed(table: PlayTable, card: { owner: string, controller: string, token?: boolean, rarity?: string }) {
  if (card.token || !card.rarity || !RARE.has(card.rarity) || !table.stats || table.stats.endedAt !== undefined) return
  const state = tallyState(table)
  for (const key of new Set([card.owner, card.controller])) {
    const tally = tallyOf(state, key)
    if (tally.raresPlayed !== undefined) tally.raresPlayed++
  }
}

/** A player dragged a card across their own battlefield, this many pixels, while the game runs. */
export function tallyFieldDrag(table: PlayTable, key: string, px: number) {
  if (!table.stats || table.stats.endedAt !== undefined) return
  const tally = tallyOf(tallyState(table), key)
  tally.fieldDragPx = (tally.fieldDragPx ?? 0) + px
}

/** One of a player's commanders went back to the command zone, while the game runs. */
export function tallyCommanderReturn(table: PlayTable, ownerKey: string) {
  if (!table.stats || table.stats.endedAt !== undefined) return
  const tally = tallyOf(tallyState(table), ownerKey)
  tally.commanderReturns = (tally.commanderReturns ?? 0) + 1
}

/** Where the cards an action names are now, and the actor's library, before it is applied. */
export function beforeAction(table: PlayTable, seat: Seat, payload: unknown): ActionBefore {
  const action = (payload ?? {}) as Record<string, unknown>
  const ids = action.type === 'moveMany' && Array.isArray(action.cards)
    ? action.cards.map(entry => (entry as { id?: unknown } | null)?.id)
    : [action.id]
  const zones = new Map<string, PlayZone>()
  for (const id of ids) {
    const card = typeof id === 'string' ? table.cards.get(id) : undefined
    // A card in the highlight zone counts as where it was taken from.
    if (card) zones.set(card.id, card.zone === 'highlight' ? card.back?.zone ?? card.zone : card.zone)
  }
  return { zones, library: seat.library.length, searching: seat.searching }
}

/** Counts an action that was applied to a running table, by the player who took it. */
export function tallyAction(table: PlayTable, seat: Seat, payload: unknown, before: ActionBefore) {
  const action = (payload ?? {}) as Record<string, unknown>
  const tally = tallyOf(tallyState(table), seat.key, seat.life)
  switch (action.type) {
    case 'look':
      tally.cardsLooked += Math.min(typeof action.count === 'number' ? action.count : 0, before.library)
      return
    case 'search':
      if (!before.searching) tally.searches++
      return
    case 'fetchBasic':
      tally.searches++
      return
    case 'token':
      tally.tokensCreated++
      return
    case 'clone':
      if (action.zone !== 'stack') tally.tokensCreated++
      return
    case 'attack':
      // Only in the attacker's own turn.
      if (typeof action.target === 'string' && table.players[table.turnIndex]?.key === seat.key) notePeaceAttack(tallyState(table), seat.key, action.target, tally)
      return
    case 'move':
    case 'moveMany':
      for (const [id, from] of before.zones) {
        const card = table.cards.get(id)
        if (!card || (from !== 'hand' && from !== 'command')) continue
        if (card.zone !== 'stack' && card.zone !== 'battlefield') continue
        if (isLandCard(card)) tally.landsPlayed++
        else tally.spellsCast++
      }
  }
}

/** A player's tally as saved with the game: nothing when counting began mid-game. */
export function finalTally(table: PlayTable, key: string): Partial<PlayerTally> & { mulligans?: number } {
  const seat = table.players.find(player => player.key === key)
  const state = table.stats?.tally
  if (!state || state.partial || table.stats?.partial) return {}
  const tally = state.players[key] ?? emptyTally(seat?.life ?? 40)
  return { ...tally, mulligans: seat?.mulligans ?? 0 }
}
