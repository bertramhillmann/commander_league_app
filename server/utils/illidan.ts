import { Settings } from '../models/Settings'
import { connectToDatabase } from './mongoose'
import { toPublicSettings } from './leagueSettingsDocument'
import { grantUnlock } from './unlocks'
import { getLeagueWindow, getResolvedLeagueSettings } from '~/utils/leagueSettings'
import { leagueDayOf, leagueToday } from '~/utils/timeZone'

/**
 * I AM PREPARED ('illidan'): the first player to be online on the league's first day, its League
 * Start (admin settings), German time (utils/timeZone). Online as for Myspace Tom (server/utils/tom):
 * the lobby's presence while the app is in front (server/api/play-socket). Nobody online that day:
 * nobody gets it.
 */

const STARTS_FOR_MS = 60_000

// This process's memory, so a presence tick costs no database read: the league's first day
// (re-read every minute, an admin may move it) and whether the icon is gone.
let opening: { day: string | null, at: number } | null = null
let settled = false
let claiming = false

async function openingDay(now: number) {
  if (opening && now - opening.at < STARTS_FOR_MS) return opening.day
  await connectToDatabase()
  const doc = await Settings.findOne({ key: 'league' }).lean()
  const { startMs } = getLeagueWindow(getResolvedLeagueSettings(doc ? toPublicSettings(doc) : null).seasons)
  opening = { day: startMs === null ? null : leagueDayOf(startMs), at: now }
  return opening.day
}

/** A player is looking at the app right now. Called on every presence tick. */
export function noticeLeagueOpening(playerKey: string, playerName: string, now = Date.now()) {
  if (settled || claiming || !playerKey) return
  claiming = true
  claimOpening(playerKey, playerName, now)
    .catch(error => console.error('[unlocks] Could not hand out illidan', error))
    .finally(() => { claiming = false })
}

async function claimOpening(playerKey: string, playerName: string, now: number) {
  const day = await openingDay(now)
  if (!day || leagueToday(now) !== day) return
  await grantUnlock('illidan', { name: playerName, nameKey: playerKey })
  // Theirs now, or someone's already: either way nothing more to do.
  settled = true
}
