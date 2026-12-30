// League records from what the online table saved with each game (server/models/Game.ts playStats):
// turn order, who knocked out whom, commander damage and tax, cards drawn, zone times, game length,
// and the per-player counts of server/utils/playTally (turn times, life, spells, tokens, ...).
// Games entered by hand have none of this, so only table games count here.
// Each record is shown as a card on /statistics (components/statistics/TableStatCards.vue).

type TallyCount =
  | 'mulligans' | 'turnsTaken' | 'turnMs' | 'longestTurnMs' | 'lifeLost' | 'lifeGained' | 'biggestHit' | 'lowestLife'
  | 'spellsCast' | 'landsPlayed' | 'tokensCreated' | 'cardsLooked' | 'searches' | 'commanderRemovals'

export interface TableStatsGame {
  gameId: string
  date: string | Date
  playStats?: { startedAt: string | Date, endedAt: string | Date, durationMs: number | null, turns: number } | null
  players: {
    name: string
    commander: string
    placement: number
    eliminatedBy?: string | null
    commanderCasts?: number | null
    playStats?: ({
      cardsDrawn: number | null
      graveyardSize: number
      turnOrder?: number | null
      commanders: {
        name: string
        zoneMs: Record<string, number> | null
        damageTo: { player: string, amount: number }[]
        damageDealt: number
        casts?: number | null
      }[]
    } & Partial<Record<TallyCount, number | null>>) | null
  }[]
}

type GamePlayer = TableStatsGame['players'][number]

/** The colour of the card's edge, as a mana colour; c is colourless. */
export type TableCardColor = 'w' | 'u' | 'b' | 'r' | 'g' | 'c'

/** The rows the cards are shown in, in this order. */
export const TABLE_STAT_GROUPS = [
  { key: 'you', label: 'You' },
  { key: 'combat', label: 'Combat' },
  { key: 'cards', label: 'Cards & Spells' },
  { key: 'commanders', label: 'Commanders & Life' },
  { key: 'time', label: 'Time & Turns' },
] as const
export type TableStatGroup = typeof TABLE_STAT_GROUPS[number]['key']

export interface TableStatCard {
  key: string
  group: TableStatGroup
  /** Card name across the top. */
  title: string
  /** Type line, e.g. "Record — Eliminations". */
  type: string
  color: TableCardColor
  /** The player the card is about (portrait and profile link). */
  player?: string
  /** The commander the card is about, named under the art (and its art, unless `art` is set). */
  commander?: string
  /** Commander whose art fills the art box when the card is about the player, not that commander. */
  art?: string
  /** Big figure in the corner, with a word under it. */
  value: string
  unit: string
  /** Rules text: what the record is. Player names are written plainly; the page swaps in display names. */
  text: string
  /** Italic line under the rules text. */
  flavor?: string
  /** The next best, in order. */
  runnersUp?: { name: string, value: string }[]
  /** Seat bars for the turn-order card: win share of each seat against a fair share. */
  seats?: { seat: number, winRate: number, fairRate: number, games: number }[]
  /** A game to open from the card. */
  gameId?: string
  /** A card about the signed-in player. */
  personal?: boolean
}

/** Table games the league needs before any card is shown: fewer make for records nobody would take seriously. */
export const TABLE_STATS_MIN_TABLE_GAMES = 10
/** Fewest games a player or pairing needs before an average of theirs can win a card. */
export const TABLE_STATS_MIN_GAMES = 3
/** Commander damage that knocks a player out. */
const LETHAL_COMMANDER_DAMAGE = 21
/** Lowest life a winner must have fallen to for a comeback. */
const COMEBACK_LIFE = 10

const keyOf = (name: string) => name.trim().toLowerCase()

/** "1h 32m" or "48m". */
export function formatPlayTime(ms: number) {
  const minutes = Math.round(ms / 60000)
  const hours = Math.floor(minutes / 60)
  return hours > 0 ? `${hours}h ${String(minutes % 60).padStart(2, '0')}m` : `${minutes}m`
}

/** "3:05", minutes and seconds. */
const formatTurnTime = (ms: number) => {
  const seconds = Math.round(ms / 1000)
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}
const pct = (rate: number) => `${Math.round(rate * 100)}%`
const ordinal = (n: number) => `${n}${n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'}`
const oneDecimal = (value: number) => (Math.round(value * 10) / 10).toFixed(1)
const whole = (value: number) => String(Math.round(value))
const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`
/** "Ramos" for "Ramos, Dragon Engine". */
const shortName = (commander: string) => commander.split(',')[0]!.trim()

/** The time of day a moment falls on in Germany, "01:42", and minutes past noon for comparing nights. */
function berlinClock(moment: string | Date) {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Berlin', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(new Date(moment))
  const hour = Number(parts.find(part => part.type === 'hour')?.value ?? 0)
  const minute = Number(parts.find(part => part.type === 'minute')?.value ?? 0)
  return { label: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`, sinceNoon: ((hour + 12) % 24) * 60 + minute }
}

type TallyEntry = { name: string, total: number, games: number, extra: Map<string, number>, score: number }

/** Totals and game counts per name, with the first spelling of each name kept for display. */
class Tally {
  private entries = new Map<string, Omit<TallyEntry, 'score'>>()

  /** extraKey: what the amount came from (a commander), weighted by the amount, or by 1 with `countOnly`. */
  add(name: string, amount = 1, games = 0, extraKey?: string, countOnly = false) {
    const key = keyOf(name)
    const entry = this.entries.get(key) ?? { name, total: 0, games: 0, extra: new Map() }
    entry.total += amount
    entry.games += games
    if (extraKey) entry.extra.set(extraKey, (entry.extra.get(extraKey) ?? 0) + (countOnly ? 1 : amount))
    this.entries.set(key, entry)
  }

  get(name: string) {
    return this.entries.get(keyOf(name))
  }

  /**
   * Best first: highest total, or with `average` the highest (or with `lowest` the lowest)
   * average among those with enough games. Nothing at zero counts.
   */
  ranked({ average = false, lowest = false } = {}): TallyEntry[] {
    const list = [...this.entries.values()]
      .filter(entry => !average || entry.games >= TABLE_STATS_MIN_GAMES)
      .map(entry => ({ ...entry, score: average ? entry.total / entry.games : entry.total }))
      .filter(entry => entry.score > 0)
    return list.sort((a, b) => (lowest ? a.score - b.score : b.score - a.score) || b.games - a.games)
  }

  /** The value most often added under `extraKey` (e.g. a player's most played commander). */
  static top(extra: Map<string, number>) {
    return [...extra.entries()].sort((a, b) => b[1] - a[1])[0]?.[0]
  }
}

const pairKey = (player: string, commander: string) => `${player}\u0000${commander}`
const splitPair = (key: string) => {
  const [player, commander] = key.split('\u0000')
  return { player: player!, commander: commander! }
}

type CardBase = Pick<TableStatCard, 'key' | 'group' | 'title' | 'type' | 'color' | 'unit'> & {
  format?: (value: number) => string
}

export function computeTableStatCards(games: TableStatsGame[], viewer?: string | null): TableStatCard[] {
  const tableGames = games.filter(game => game.playStats && game.players?.length)
  if (tableGames.length < TABLE_STATS_MIN_TABLE_GAMES) return []

  const cards: TableStatCard[] = []
  const viewerKey = viewer ? keyOf(viewer) : ''
  const entries = tableGames.flatMap(game => game.players.map(player => ({ game, player })))

  // Most played commander per player at the table: the art for cards about a player.
  const commanderOf = new Tally()
  for (const { player } of entries) commanderOf.add(player.name, 1, 1, player.commander, true)
  const artFor = (name: string) => {
    const entry = commanderOf.get(name)
    return entry ? Tally.top(entry.extra) : undefined
  }

  /** A per-player total over every table game (games without the count are skipped). */
  const playerTotal = (count: (player: GamePlayer, game: TableStatsGame) => number | null | undefined) => {
    const tally = new Tally()
    for (const { game, player } of entries) {
      const value = count(player, game)
      if (value != null) tally.add(player.name, value, 1, player.commander)
    }
    return tally
  }
  /** The same per player and commander. */
  const pairTotal = (count: (player: GamePlayer, game: TableStatsGame) => number | null | undefined) => {
    const tally = new Tally()
    for (const { game, player } of entries) {
      const value = count(player, game)
      if (value != null) tally.add(pairKey(player.name, player.commander), value, 1)
    }
    return tally
  }
  const tallyCount = (field: TallyCount) => (player: GamePlayer) => player.playStats?.[field]

  /** A card for the player with the highest total (or average, or lowest average). */
  const playerCard = (base: CardBase, tally: Tally, text: (entry: TallyEntry) => string, order: { average?: boolean, lowest?: boolean } = {}) => {
    const ranked = tally.ranked(order)
    const top = ranked[0]
    if (!top) return
    const { format = whole, ...card } = base
    cards.push({
      ...card,
      player: top.name,
      art: Tally.top(top.extra) ?? artFor(top.name),
      value: format(top.score),
      text: text(top),
      runnersUp: ranked.slice(1, 3).map(entry => ({ name: entry.name, value: format(entry.score) })),
    })
  }
  /** A card for the player and commander with the highest average per game. */
  const pairCard = (base: CardBase, tally: Tally, text: (entry: TallyEntry) => string) => {
    const ranked = tally.ranked({ average: true })
    const top = ranked[0]
    if (!top) return
    const { format = oneDecimal, ...card } = base
    const { player, commander } = splitPair(top.name)
    cards.push({
      ...card,
      player,
      commander,
      value: format(top.score),
      text: text(top),
      runnersUp: ranked.slice(1, 3).map((entry) => {
        const pair = splitPair(entry.name)
        return { name: `${pair.player} · ${shortName(pair.commander)}`, value: format(entry.score) }
      }),
    })
  }
  /** A card about one game: the record holder and the game to open. */
  const gameCard = (card: Omit<TableStatCard, 'gameId'>, game: TableStatsGame) => cards.push({ ...card, gameId: game.gameId })

  // ── You ───────────────────────────────────────────────────────────────────
  const pairs = new Map<string, { killer: string, victim: string, count: number, decks: Map<string, number> }>()
  for (const { game, player } of entries) {
    if (!player.eliminatedBy) continue
    const key = `${keyOf(player.eliminatedBy)}>${keyOf(player.name)}`
    const pair = pairs.get(key) ?? { killer: player.eliminatedBy, victim: player.name, count: 0, decks: new Map() }
    pair.count++
    const deck = game.players.find(p => keyOf(p.name) === keyOf(player.eliminatedBy!))?.commander
    if (deck) pair.decks.set(deck, (pair.decks.get(deck) ?? 0) + 1)
    pairs.set(key, pair)
  }
  const rankedPairs = [...pairs.values()].sort((a, b) => b.count - a.count)

  if (viewerKey) {
    const against = rankedPairs.filter(pair => keyOf(pair.victim) === viewerKey)
    if (against[0] && against[0].count >= 2) {
      cards.push({
        key: 'your-nemesis',
        group: 'you',
        title: 'Your Nemesis',
        type: 'Personal — Eliminations',
        color: 'b',
        player: against[0].killer,
        art: Tally.top(against[0].decks) ?? artFor(against[0].killer),
        value: String(against[0].count),
        unit: 'times',
        text: 'Has knocked you out more often than anyone else at the table.',
        runnersUp: against.slice(1, 3).map(pair => ({ name: pair.killer, value: `${pair.count}×` })),
        personal: true,
      })
    }
    const by = rankedPairs.filter(pair => keyOf(pair.killer) === viewerKey)
    if (by[0] && by[0].count >= 2) {
      cards.push({
        key: 'your-victim',
        group: 'you',
        title: 'Favourite Victim',
        type: 'Personal — Eliminations',
        color: 'r',
        player: by[0].victim,
        art: artFor(by[0].victim),
        value: String(by[0].count),
        unit: 'times',
        text: 'You have knocked them out more often than anyone else.',
        runnersUp: by.slice(1, 3).map(pair => ({ name: pair.victim, value: `${pair.count}×` })),
        personal: true,
      })
    }
  }

  // ── Combat ────────────────────────────────────────────────────────────────
  const knockouts = new Tally()
  const commanderIn = (game: TableStatsGame, name: string) => game.players.find(p => keyOf(p.name) === keyOf(name))?.commander
  for (const { game, player } of entries) {
    if (player.eliminatedBy) knockouts.add(player.eliminatedBy, 1, 0, commanderIn(game, player.eliminatedBy))
  }
  playerCard(
    { key: 'executioner', group: 'combat', title: 'The Executioner', type: 'Record — Eliminations', color: 'r', unit: 'knockouts' },
    knockouts,
    () => 'Has knocked out more players than anyone else at the table.',
  )

  const grudge = rankedPairs[0]
  if (grudge && grudge.count >= 2) {
    cards.push({
      key: 'grudge',
      group: 'combat',
      title: 'Grudge Match',
      type: 'Record — Rivalry',
      color: 'b',
      player: grudge.killer,
      art: Tally.top(grudge.decks) ?? artFor(grudge.killer),
      value: `${grudge.count}×`,
      unit: 'knockouts',
      text: `Has knocked out ${grudge.victim} ${plural(grudge.count, 'time')}, more than any other pair.`,
      runnersUp: rankedPairs.slice(1, 3).map(pair => ({ name: `${pair.killer} → ${pair.victim}`, value: `${pair.count}×` })),
    })
  }

  // The first player out of each game: the one who placed last, alone.
  const firstBlood = new Tally()
  for (const game of tableGames) {
    const last = Math.max(...game.players.map(player => player.placement))
    const out = game.players.filter(player => player.placement === last)
    if (out.length === 1 && out[0]!.eliminatedBy) firstBlood.add(out[0]!.eliminatedBy, 1, 0, commanderIn(game, out[0]!.eliminatedBy))
  }
  playerCard(
    { key: 'first-blood', group: 'combat', title: 'First Blood', type: 'Record — First Knockout', color: 'r', unit: 'first knockouts' },
    firstBlood,
    entry => `Knocked out the first player of a game ${plural(entry.total, 'time')}, more than anyone.`,
  )

  const commanderDamage = (player: GamePlayer) => player.playStats
    ? player.playStats.commanders.reduce((sum, commander) => sum + (commander.damageDealt ?? 0), 0)
    : null
  pairCard(
    { key: 'damage', group: 'combat', title: 'Heavy Hitter', type: 'Record — Commander Damage', color: 'r', unit: 'per game' },
    pairTotal(commanderDamage),
    entry => `The most commander damage per game, over ${plural(entry.games, 'game')}.`,
  )
  playerCard(
    { key: 'carnage', group: 'combat', title: 'Commander Carnage', type: 'Record — Commander Damage', color: 'r', unit: 'damage dealt' },
    playerTotal(commanderDamage),
    entry => `The most commander damage dealt in all, over ${plural(entry.games, 'game')}.`,
  )

  const lethal = new Tally()
  for (const { game, player } of entries) {
    for (const commander of player.playStats?.commanders ?? []) {
      for (const hit of commander.damageTo ?? []) {
        const target = game.players.find(p => keyOf(p.name) === keyOf(hit.player))
        if (hit.amount >= LETHAL_COMMANDER_DAMAGE && target?.eliminatedBy && keyOf(target.eliminatedBy) === keyOf(player.name)) {
          lethal.add(pairKey(player.name, commander.name))
        }
      }
    }
  }
  const lethalRanked = lethal.ranked()
  if (lethalRanked[0]) {
    const { player, commander } = splitPair(lethalRanked[0].name)
    cards.push({
      key: 'lethal',
      group: 'combat',
      title: 'Twenty-One',
      type: 'Record — Commander Kills',
      color: 'r',
      player,
      commander,
      value: String(lethalRanked[0].total),
      unit: 'commander kills',
      text: `The most knockouts by ${LETHAL_COMMANDER_DAMAGE} commander damage.`,
      runnersUp: lethalRanked.slice(1, 3).map((entry) => {
        const pair = splitPair(entry.name)
        return { name: `${pair.player} · ${shortName(pair.commander)}`, value: String(entry.total) }
      }),
    })
  }

  // Commander damage taken: what everyone else's commanders dealt to this player.
  const taken = new Tally()
  for (const { game, player } of entries) {
    if (!player.playStats) continue
    const hits = game.players.flatMap(other => (other.playStats?.commanders ?? []).flatMap(commander => commander.damageTo ?? []))
      .filter(hit => keyOf(hit.player) === keyOf(player.name))
    taken.add(player.name, hits.reduce((sum, hit) => sum + hit.amount, 0), 1, player.commander)
  }
  playerCard(
    { key: 'punching-bag', group: 'combat', title: 'Punching Bag', type: 'Record — Damage Taken', color: 'c', unit: 'damage taken' },
    taken,
    entry => `Has taken the most commander damage, over ${plural(entry.games, 'game')}.`,
  )

  let ouch: { game: TableStatsGame, player: GamePlayer, hit: number } | undefined
  for (const { game, player } of entries) {
    const hit = player.playStats?.biggestHit ?? 0
    if (hit > (ouch?.hit ?? 0)) ouch = { game, player, hit }
  }
  if (ouch) {
    gameCard({
      key: 'ouch',
      group: 'combat',
      title: 'Ouch!',
      type: 'Instant — Biggest Hit',
      color: 'r',
      player: ouch.player.name,
      commander: ouch.player.commander,
      value: `−${ouch.hit}`,
      unit: 'life in one hit',
      text: `Lost ${ouch.hit} life at once, the biggest single hit at the table.`,
    }, ouch.game)
  }

  let comeback: { game: TableStatsGame, player: GamePlayer, life: number } | undefined
  for (const { game, player } of entries) {
    const life = player.playStats?.lowestLife
    if (player.placement !== 1 || life == null || life > COMEBACK_LIFE) continue
    if (!comeback || life < comeback.life) comeback = { game, player, life }
  }
  if (comeback) {
    gameCard({
      key: 'comeback',
      group: 'combat',
      title: 'Comeback Kid',
      type: 'Instant — Comeback',
      color: 'w',
      player: comeback.player.name,
      commander: comeback.player.commander,
      value: String(comeback.life),
      unit: 'life at worst',
      text: `Fell to ${plural(comeback.life, 'life')} and still won the game.`,
    }, comeback.game)
  }

  // ── Cards & Spells ────────────────────────────────────────────────────────
  const drawn = (player: GamePlayer) => player.playStats?.cardsDrawn
  pairCard(
    { key: 'draw', group: 'cards', title: 'Card Advantage', type: 'Record — Cards Drawn', color: 'u', unit: 'cards per game' },
    pairTotal(drawn),
    entry => `The most cards drawn per game, over ${plural(entry.games, 'game')}.`,
  )
  playerCard(
    { key: 'bookworm', group: 'cards', title: 'Bookworm', type: 'Record — Cards Drawn', color: 'u', unit: 'cards drawn' },
    playerTotal(drawn),
    entry => `The most cards drawn in all, over ${plural(entry.games, 'game')}.`,
  )
  pairCard(
    { key: 'spells', group: 'cards', title: 'Spellslinger', type: 'Record — Spells Cast', color: 'u', unit: 'spells per game' },
    pairTotal(tallyCount('spellsCast')),
    entry => `Casts the most spells per game, lands not counted (${plural(entry.games, 'game')}).`,
  )
  playerCard(
    { key: 'tokens', group: 'cards', title: 'Token Factory', type: 'Record — Tokens', color: 'g', unit: 'tokens made' },
    playerTotal(tallyCount('tokensCreated')),
    entry => `Has created the most tokens, over ${plural(entry.games, 'game')}.`,
  )
  playerCard(
    { key: 'scry', group: 'cards', title: 'Fortune Teller', type: 'Record — Scry & Surveil', color: 'u', unit: 'cards foreseen' },
    playerTotal(tallyCount('cardsLooked')),
    entry => `Has looked at the most cards with scry and surveil (${plural(entry.games, 'game')}).`,
  )
  playerCard(
    { key: 'tutor', group: 'cards', title: 'Tutor', type: 'Record — Library Searches', color: 'b', unit: 'searches' },
    playerTotal(tallyCount('searches')),
    entry => `Has searched their library the most, over ${plural(entry.games, 'game')}.`,
  )
  pairCard(
    { key: 'graveyard', group: 'cards', title: 'Gravedigger', type: 'Record — Graveyard', color: 'b', unit: 'cards in yard' },
    pairTotal(player => player.playStats?.graveyardSize),
    entry => `The biggest graveyard at the end of a game, over ${plural(entry.games, 'game')}.`,
  )
  playerCard(
    { key: 'mulligans', group: 'cards', title: 'Mulligan Master', type: 'Record — Mulligans', color: 'c', unit: 'mulligans' },
    playerTotal(tallyCount('mulligans')),
    entry => `Has sent back the most opening hands, over ${plural(entry.games, 'game')}.`,
  )

  // ── Commanders & Life ─────────────────────────────────────────────────────
  const presence = new Tally()
  for (const { player } of entries) {
    for (const commander of player.playStats?.commanders ?? []) {
      const zones = commander.zoneMs
      if (!zones) continue
      const total = Object.values(zones).reduce((sum, ms) => sum + ms, 0)
      if (total > 0) presence.add(pairKey(player.name, commander.name), (zones.battlefield ?? 0) / total, 1)
    }
  }
  pairCard(
    { key: 'presence', group: 'commanders', title: 'Ever-Present', type: 'Record — Battlefield Time', color: 'g', unit: 'battlefield', format: pct },
    presence,
    () => 'Spends more of the game on the battlefield than any other commander.',
  )
  pairCard(
    { key: 'removed', group: 'commanders', title: 'Lightning Rod', type: 'Record — Removals', color: 'r', unit: 'removals per game' },
    pairTotal(tallyCount('commanderRemovals')),
    entry => `The commander removed from the battlefield most often, over ${plural(entry.games, 'game')}.`,
  )

  // Commander tax: a commander cast n times paid 2 + 4 + … extra mana, n(n−1) in all.
  const taxOf = (casts: number) => casts * (casts - 1)
  const tax = playerTotal((player) => {
    const commanders = player.playStats?.commanders ?? []
    if (commanders.some(commander => commander.casts != null)) {
      return commanders.reduce((sum, commander) => sum + taxOf(commander.casts ?? 0), 0)
    }
    return player.commanderCasts != null ? taxOf(player.commanderCasts) : null
  })
  const taxPayers = tax.ranked()
  if (taxPayers[0]) {
    const leagueTax = taxPayers.reduce((sum, entry) => sum + entry.total, 0)
    cards.push({
      key: 'tax',
      group: 'commanders',
      title: 'Tax Collector',
      type: 'Record — Commander Tax',
      color: 'w',
      player: taxPayers[0].name,
      art: Tally.top(taxPayers[0].extra) ?? artFor(taxPayers[0].name),
      value: String(leagueTax),
      unit: 'mana paid in tax',
      text: `The whole table's commander tax so far. ${taxPayers[0].name} paid the most: ${taxPayers[0].total} mana.`,
      runnersUp: taxPayers.slice(1, 3).map(entry => ({ name: entry.name, value: String(entry.total) })),
    })
  }

  playerCard(
    { key: 'lifegain', group: 'commanders', title: 'Lifelinker', type: 'Record — Life Gained', color: 'w', unit: 'life gained' },
    playerTotal(tallyCount('lifeGained')),
    entry => `Has gained the most life, over ${plural(entry.games, 'game')}.`,
  )

  // ── Time & Turns ──────────────────────────────────────────────────────────
  const seatGames = tableGames.filter(game => game.players.every(player => player.playStats?.turnOrder))
  if (seatGames.length >= TABLE_STATS_MIN_GAMES) {
    const seats = new Map<number, { wins: number, games: number, fair: number }>()
    for (const game of seatGames) {
      const winners = game.players.filter(player => player.placement === 1).length || 1
      for (const player of game.players) {
        const seat = player.playStats!.turnOrder!
        const entry = seats.get(seat) ?? { wins: 0, games: 0, fair: 0 }
        entry.games++
        entry.fair += 1 / game.players.length
        if (player.placement === 1) entry.wins += 1 / winners
        seats.set(seat, entry)
      }
    }
    const rows = [...seats.entries()].sort((a, b) => a[0] - b[0])
      .map(([seat, entry]) => ({ seat, winRate: entry.wins / entry.games, fairRate: entry.fair / entry.games, games: entry.games }))
    const first = rows[0]!
    const best = [...rows].filter(row => row.games >= TABLE_STATS_MIN_GAMES).sort((a, b) => (b.winRate - b.fairRate) - (a.winRate - a.fairRate))[0] ?? first
    const edge = first.winRate - first.fairRate
    const bestEdge = best.winRate - best.fairRate
    const firstVerdict = Math.abs(edge) < 0.03
      ? 'Hardly matters'
      : edge > 0 ? `Worth ${Math.round(edge * 100)} points of win rate` : 'Going first hurts'
    cards.push({
      key: 'seat',
      group: 'time',
      title: 'First Seat Advantage',
      type: 'Enchantment — Turn Order',
      color: 'w',
      value: pct(first.winRate),
      unit: 'first seat wins',
      text: `The first seat wins ${pct(first.winRate)} of games; a fair share is ${pct(first.fairRate)}.`,
      flavor: best.seat !== first.seat && bestEdge >= 0.05
        ? `${firstVerdict}, but the ${ordinal(best.seat)} seat wins ${pct(best.winRate)}.`
        : `${firstVerdict}.`,
      seats: rows,
    })
  }

  // Average turn length: play time on their own turns over the turns they took.
  const turnTime = new Tally()
  for (const { player } of entries) {
    const turns = player.playStats?.turnsTaken
    const ms = player.playStats?.turnMs
    if (turns && ms != null) turnTime.add(player.name, ms / turns, 1, player.commander)
  }
  playerCard(
    { key: 'deep-thinker', group: 'time', title: 'Deep Thinker', type: 'Record — Turn Length', color: 'u', unit: 'min per turn', format: formatTurnTime },
    turnTime,
    entry => `Takes the longest turns at the table, over ${plural(entry.games, 'game')}.`,
    { average: true },
  )
  playerCard(
    { key: 'speed-demon', group: 'time', title: 'Speed Demon', type: 'Record — Turn Length', color: 'r', unit: 'min per turn', format: formatTurnTime },
    turnTime,
    entry => `Takes the quickest turns at the table, over ${plural(entry.games, 'game')}.`,
    { average: true, lowest: true },
  )
  playerCard(
    { key: 'time-served', group: 'time', title: 'Time Served', type: 'Record — Time at the Table', color: 'c', unit: 'at the table', format: formatPlayTime },
    playerTotal((_player, game) => game.playStats?.durationMs),
    entry => `Has spent the most time in table games, over ${plural(entry.games, 'game')}.`,
  )

  const timed = tableGames.filter(game => (game.playStats?.durationMs ?? 0) > 0)
  if (timed.length) {
    const longest = [...timed].sort((a, b) => b.playStats!.durationMs! - a.playStats!.durationMs!)[0]!
    const winner = longest.players.find(player => player.placement === 1)
    const average = timed.reduce((sum, game) => sum + game.playStats!.durationMs!, 0) / timed.length
    gameCard({
      key: 'marathon',
      group: 'time',
      title: 'The Marathon',
      type: 'Artifact — Length',
      color: 'c',
      player: winner?.name,
      commander: winner?.commander,
      value: formatPlayTime(longest.playStats!.durationMs!),
      unit: `${longest.playStats!.turns} turns`,
      text: `The longest table game: ${longest.players.length} players${winner ? `, won by ${winner.name}` : ''}.`,
      flavor: `An average table game takes ${formatPlayTime(average)} (${plural(timed.length, 'game')}).`,
    }, longest)
  }

  const fastest = tableGames
    .map(game => ({ game, winner: game.players.find(player => player.placement === 1) }))
    .filter((entry): entry is { game: TableStatsGame, winner: GamePlayer } => Boolean(entry.winner && entry.game.playStats?.turns))
    .sort((a, b) => a.game.playStats!.turns - b.game.playStats!.turns
      || (a.game.playStats!.durationMs ?? Infinity) - (b.game.playStats!.durationMs ?? Infinity))[0]
  if (fastest) {
    const { game, winner } = fastest
    gameCard({
      key: 'blitz',
      group: 'time',
      title: 'Blitz',
      type: 'Instant — Fastest Win',
      color: 'r',
      player: winner.name,
      commander: winner.commander,
      value: String(game.playStats!.turns),
      unit: 'turns',
      text: `Won a ${game.players.length}-player game in just ${plural(game.playStats!.turns, 'turn')}.`,
      flavor: game.playStats!.durationMs ? `Over in ${formatPlayTime(game.playStats!.durationMs)}.` : undefined,
    }, game)
  }

  // The game that ended latest at night, German time.
  const latest = tableGames
    .map(game => ({ game, clock: berlinClock(game.playStats!.endedAt) }))
    .sort((a, b) => b.clock.sinceNoon - a.clock.sinceNoon)[0]
  if (latest) {
    const winner = latest.game.players.find(player => player.placement === 1)
    gameCard({
      key: 'night-owl',
      group: 'time',
      title: 'Night Owl',
      type: 'Artifact — Latest Finish',
      color: 'b',
      player: winner?.name,
      commander: winner?.commander,
      value: latest.clock.label,
      unit: 'game over',
      text: `The latest finish at the table: a ${latest.game.players.length}-player game${winner ? ` won by ${winner.name}` : ''}.`,
    }, latest.game)
  }

  return cards
}
