import { randomUUID } from 'node:crypto'
import { Player } from '../models/Player'
import { Unlock } from '../models/Unlock'
import { isInLeagueScope, loadLeagueGameScope } from './leagueGames'
import { connectToDatabase } from './mongoose'
import { announceUnlocks, grantUnlock } from './unlocks'
import { publishToAll } from './realtime'
import type { LiveCard, PlayTable } from './playTable'
import type { RingEvent } from '~/utils/play'

/**
 * THE CURSE OF THE ONE RING: unlocks SAMWISE ('samwise') and NAZGUL ('nazgul'), only one of them
 * ever: once either is found, the ring is gone for good.
 * - A player draws a card from their library (the table's `draw` action, server/utils/playTable):
 *   1 in `RING_CHANCE` they get a foil The One Ring (LTR #0) in their hand instead; the library
 *   keeps its card. One ring at a time on this server, only in the league's time.
 * - They move it out of their hand within `RING_KEEP_MS`: it burns (the table's `ringEvent`,
 *   components/games/OneRingEvent) and they unlock 'samwise'.
 * - Still in their hand after that: the table turns red, "<NAME> KEPT THE RING FOR HIMSELF", the
 *   card is shown and taken away (`settleRing`, timed by server/api/play-socket), and they unlock
 *   'nazgul', which becomes their player icon, locked for `NAZGUL_LOCK_MS` (setPlayerIcon), with a
 *   ring after their name on player cards (components/UI/RingMark).
 * Granted at once, like norin, not when the game is recorded.
 */

export const RING_CHANCE = 1 / 1000
export const RING_KEEP_MS = 5_000
export const NAZGUL_LOCK_MS = 9 * 24 * 60 * 60_000
/** How long the table shows what became of it. */
const RING_EVENT_MS = 8_000
const CHECK_EVERY_MS = 60_000

const THE_ONE_RING = {
  name: 'The One Ring',
  image: 'https://cards.scryfall.io/normal/front/9/3/93de9042-cc62-4ade-8d8d-68fdbc84bfae.jpg',
  typeLine: 'Legendary Artifact',
  manaCost: '{4}',
  set: 'ltr',
  colorIdentity: [] as string[],
}

// Whether a ring may turn up at all: neither icon found yet, and the league has started.
// Worked out now and then in the background; draws only read it.
let gone = false
let allowed = false
let checkedAt = Number.NEGATIVE_INFINITY
let checking = false
// The one ring out there right now, if any.
let out: { table: string, card: string } | null = null

function recheck(now: number) {
  if (gone || checking || now - checkedAt < CHECK_EVERY_MS) return
  checking = true
  checkedAt = now
  void (async () => {
    await connectToDatabase()
    const [owned, scope] = await Promise.all([
      Unlock.exists({ key: { $in: ['samwise', 'nazgul'] }, ownerKey: { $ne: null } }),
      loadLeagueGameScope(),
    ])
    gone = Boolean(owned)
    allowed = isInLeagueScope(Date.now(), scope)
  })().catch(error => console.error('[unlocks] One Ring check failed', error)).finally(() => { checking = false })
}

/**
 * A draw from `seat`'s library is about to happen. 1 in RING_CHANCE the ring takes the drawn card's
 * place: it goes into their hand and true comes back, so the library keeps its card.
 */
export function maybeDrawRing(table: PlayTable, seat: { key: string }, now = Date.now()) {
  recheck(now)
  if (gone || !allowed || out || table.stats?.endedAt !== undefined || Math.random() >= RING_CHANCE) return false
  const card: LiveCard = {
    ...THE_ONE_RING, colorIdentity: [], foil: true, ring: now,
    id: randomUUID(), owner: seat.key, controller: seat.key, zone: 'hand', tapped: false, faceDown: false, transformed: false,
  }
  table.cards.set(card.id, card)
  out = { table: table.id, card: card.id }
  return true
}

function seatOf(table: PlayTable, key: string) {
  return table.players.find(player => player.key === key)
}

function takeRing(table: PlayTable, card: LiveCard, outcome: RingEvent['outcome'], now: number) {
  table.cards.delete(card.id)
  for (const seat of table.players) seat.library = seat.library.filter(entry => entry.id !== card.id)
  if (out?.card === card.id) out = null
  const seat = seatOf(table, card.owner)
  table.ringEvent = { id: card.id, outcome, by: seat?.name ?? card.owner, image: THE_ONE_RING.image, at: now }
  if (!seat) return
  const player = { name: seat.name, nameKey: seat.key }
  // Whichever is found first, the ring is gone after it.
  gone = true
  const grant = outcome === 'dropped' ? grantUnlock('samwise', player) : claimNazgul(player, now)
  void grant.catch(error => console.error('[unlocks] Could not hand out the One Ring\'s icon', error))
}

/**
 * The ring is moving (playTable `moveCard`). Out of the hand in time: it burns, and true comes
 * back (the move is done, the card gone). Anything else is left to `settleRing`.
 */
export function dropRing(table: PlayTable, card: LiveCard, zone: string, now = Date.now()) {
  if (!card.ring) return false
  if (card.zone === 'hand' && zone !== 'hand' && now - card.ring <= RING_KEEP_MS) {
    takeRing(table, card, 'dropped', now)
    return true
  }
  // Too late (the timer had not come yet): kept all the same.
  if (now - card.ring > RING_KEEP_MS) {
    takeRing(table, card, 'kept', now)
    return true
  }
  return false
}

/** Rings kept past their time are taken now. True if the table changed (broadcast it). */
export function settleRing(table: PlayTable, now = Date.now()) {
  let changed = false
  for (const card of [...table.cards.values()]) {
    if (!card.ring || now - card.ring < RING_KEEP_MS) continue
    takeRing(table, card, card.zone === 'hand' ? 'kept' : 'dropped', now)
    changed = true
  }
  if (table.ringEvent && now - table.ringEvent.at >= RING_EVENT_MS) {
    table.ringEvent = undefined
    changed = true
  }
  return changed
}

/** When `settleRing` next has something to do on this table, in ms from now; null for nothing. */
export function ringDueIn(table: PlayTable, now = Date.now()) {
  const times: number[] = []
  for (const card of table.cards.values()) if (card.ring) times.push(card.ring + RING_KEEP_MS)
  if (table.ringEvent) times.push(table.ringEvent.at + RING_EVENT_MS)
  return times.length ? Math.max(0, Math.min(...times) - now) : null
}

/** The table's view of it (playTable viewPlayTable). */
export function viewRingEvent(table: PlayTable, now = Date.now()): RingEvent | undefined {
  const event = table.ringEvent
  if (!event || now - event.at >= RING_EVENT_MS) return undefined
  return { id: event.id, outcome: event.outcome, by: event.by, image: event.image }
}

/** NAZGUL: theirs, shown as their icon at once and kept there for NAZGUL_LOCK_MS. */
async function claimNazgul(player: { name: string, nameKey: string }, now: number) {
  if (!await grantUnlock('nazgul', player)) return false
  await Player.updateOne({ nameKey: player.nameKey }, { $set: { playerIcon: 'nazgul', iconLockedUntil: new Date(now + NAZGUL_LOCK_MS) } })
  publishToAll({ version: 1, type: 'player.icon', data: { name: player.name, icon: 'nazgul' } })
  announceUnlocks(player.nameKey)
  return true
}
