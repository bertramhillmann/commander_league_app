import { Unlock } from '../models/Unlock'
import { connectToDatabase } from './mongoose'
import { announceUnlocks, grantUnlock, isDuplicateKey } from './unlocks'
import { leagueToday } from '~/utils/timeZone'

/**
 * Myspace Tom (utils/tom). Every league day (German time) the first player to be online after
 * midnight becomes his host: Tom shows in their players widget until the day ends. If they
 * accept his friend request (POST /api/unlocks/tom), the unlock is theirs and the nightly
 * hunt stops for good.
 *
 * The unlock's document keeps tonight's host in `state`: { day, hostKey, hostName, since }.
 * "Online" is a player looking at the app (the Play socket's presence, server/api/play-socket).
 */

type TomState = { day?: string, hostKey?: string, hostName?: string, since?: Date }

// This process's memory of what is decided, so a presence tick costs no database read:
// the league day that has its host already, or 'owned' once Tom has his friend.
let settled = ''
let claiming: Promise<void> | null = null

/** A player is looking at the app right now. Called often (every presence tick): cheap until midnight. */
export function noticeActivePlayer(playerKey: string, playerName: string) {
  if (settled === 'owned' || claiming || !playerKey) return
  const day = leagueToday()
  if (settled === day) return
  claiming = claimTonight(day, playerKey, playerName)
    .catch(error => console.error('[unlocks] Tom could not find his host', error))
    .finally(() => { claiming = null })
}

async function claimTonight(day: string, playerKey: string, playerName: string) {
  await connectToDatabase()
  const current = await Unlock.findOne({ key: 'tom' }).lean()
  if (current?.ownerKey) {
    settled = 'owned'
    return
  }
  if ((current?.state as TomState | undefined)?.day === day) {
    settled = day
    return
  }
  let previous
  try {
    previous = await Unlock.findOneAndUpdate(
      { key: 'tom', ownerKey: null, 'state.day': { $ne: day } },
      { $set: { state: { day, hostKey: playerKey, hostName: playerName, since: new Date() } } },
      { upsert: true, new: false },
    ).lean()
  } catch (error) {
    // Someone else became tonight's host (or Tom's friend) a moment earlier.
    if (isDuplicateKey(error)) return
    throw error
  }
  settled = day
  announceUnlocks(playerKey)
  // Last night's host does not see him any more.
  const before = (previous?.state as TomState | undefined)?.hostKey
  if (before && before !== playerKey) announceUnlocks(before)
}

/** 'friend': the player owns Tom. 'host': he waits for them today. */
export async function tomStatusOf(playerKey: string): Promise<'host' | 'friend' | null> {
  const tom = await Unlock.findOne({ key: 'tom' }).select('ownerKey state').lean()
  if (!tom) return null
  if (tom.ownerKey) return tom.ownerKey === playerKey ? 'friend' : null
  const state = tom.state as TomState | undefined
  return state?.day === leagueToday() && state.hostKey === playerKey ? 'host' : null
}

/** The player accepted Tom's friend request. False if he is not theirs to befriend (any more). */
export async function befriendTom(player: { name: string, nameKey: string }) {
  const granted = await grantUnlock('tom', player, { 'state.day': leagueToday(), 'state.hostKey': player.nameKey })
  if (granted) settled = 'owned'
  return granted
}
