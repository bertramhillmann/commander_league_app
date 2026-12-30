import { createHash } from 'node:crypto'
import type { ClientSession } from 'mongoose'
import { Player } from '../models/Player'
import { Trade } from '../models/Trade'
import { loadLeagueInput } from './leagueGames'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import { computeLeagueState } from '~/utils/league/engine'
import { formatLoosterPoints, roundLoosterPoints } from '~/utils/loosterPoints'
import { dayOf } from '~/utils/leagueTimeline'

// A player's L-Points: earned in games (played or missed), minus what they spent in the
// shop, plus or minus what changed hands in completed trades. Nothing stores the balance.
// The shop and the statistics work it out in the browser the same way.

let cached: { basis: string, earned: Promise<Map<string, number>> } | null = null

/** L-Points each player (by key) earned in games, as the pages show them. Replays the league only when something changed. */
export async function loadEarnedLoosterPoints(): Promise<Map<string, number>> {
  const { input } = await loadLeagueInput()
  const basis = createHash('sha256').update(JSON.stringify([input, dayOf(Date.now())])).digest('hex')
  if (cached?.basis === basis) return await cached.earned

  const earned = computeLeagueState(input, { yieldEvery: 5 }).then((state) => new Map(
    Object.values(state.players).map((player) => [normalizeDeckIdentityKey(player.name), player.totalLPoints]),
  ))
  const entry = { basis, earned }
  cached = entry
  earned.catch(() => {
    if (cached === entry) cached = null
  })
  return await earned
}

// How long the top menu may show L-Points earned in games before they are looked up again.
const RECENT_MS = 30_000
let recent: { at: number, earned: Promise<Map<string, number>> } | null = null

/**
 * loadEarnedLoosterPoints for showing only: at most RECENT_MS old, so that players changing
 * pages do not read the whole league each time. What is spent or traded is checked exactly.
 */
export async function loadRecentEarnedLoosterPoints(): Promise<Map<string, number>> {
  if (recent && Date.now() - recent.at < RECENT_MS) return await recent.earned
  const entry = { at: Date.now(), earned: loadEarnedLoosterPoints() }
  recent = entry
  entry.earned.catch(() => {
    if (recent === entry) recent = null
  })
  return await entry.earned
}

/** L-Points each player (by key) got in completed trades, minus those they gave. */
export async function tradedLoosterPoints(session: ClientSession | null = null) {
  const trades = await Trade.find({
    status: 'closed',
    outcome: 'completed',
    demo: { $ne: true },
    $or: [{ requestedPoints: { $gt: 0 } }, { offeredPoints: { $gt: 0 } }],
  }).select('requesterKey ownerKey requestedPoints offeredPoints').session(session).lean()

  const totals = new Map<string, number>()
  const add = (key: string, points: number) => totals.set(key, roundLoosterPoints((totals.get(key) ?? 0) + points))
  for (const trade of trades) {
    const toRequester = (trade.requestedPoints ?? 0) - (trade.offeredPoints ?? 0)
    add(trade.requesterKey, toRequester)
    add(trade.ownerKey, -toRequester)
  }
  return totals
}

/** What a player has left to spend or trade. `earned` comes from loadEarnedLoosterPoints. */
export async function loosterPointBalance(playerKey: string, earned: Map<string, number>, session: ClientSession | null = null) {
  const player = await Player.findOne({ nameKey: playerKey }).select('purchases.cost').session(session).lean()
  const traded = await tradedLoosterPoints(session)
  const spent = (player?.purchases ?? []).reduce((sum, purchase) => sum + Number(purchase?.cost ?? 0), 0)
  return roundLoosterPoints((earned.get(playerKey) ?? 0) - spent + (traded.get(playerKey) ?? 0))
}

/** Refuses the signed-in player L-Points they do not have. */
export async function assertOwnLoosterPoints(playerKey: string, points: number) {
  if (!points) return
  const balance = await loosterPointBalance(playerKey, await loadEarnedLoosterPoints())
  if (balance < points) {
    throw createError({
      statusCode: 409,
      statusMessage: `You only have ${formatLoosterPoints(Math.max(0, balance))} L-Points`,
    })
  }
}
