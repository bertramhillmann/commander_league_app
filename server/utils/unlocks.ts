import { Notification } from '../models/Notification'
import { Player } from '../models/Player'
import { Unlock } from '../models/Unlock'
import { connectToDatabase } from './mongoose'
import { publishToAll, publishToPlayer } from './realtime'
import { tomStatusOf } from './tom'
import { isUnlockId, UNLOCK_IDS, UNLOCKS, type UnlockId, type UnlockStatus } from '~/utils/unlocks'

/** A duplicate key: here, another request made or claimed the unlock's document first. */
export const isDuplicateKey = (error: unknown) => (error as { code?: number } | null)?.code === 11000

/** The signed-in player as grantUnlock wants them: their name as the league spells it. */
export async function unlockPlayerOf(session: { user: string, userKey: string }) {
  await connectToDatabase()
  const player = await Player.findOne({ nameKey: session.userKey }).select('name').lean()
  return { name: player?.name ?? session.user, nameKey: session.userKey }
}

/** Tells a player's open pages to load their unlocks again (composables/useUnlocks). */
export function announceUnlocks(playerKey: string) {
  publishToPlayer(playerKey, { version: 1, type: 'unlocks.changed' })
}

export type UnlockCandidate = { id: UnlockId, player: { name: string, nameKey: string } }

/**
 * Hands out what one event (a recorded game, a completed trade) qualifies players for: each
 * player gets at most one unlock, the first in the registry's order (utils/unlocks UNLOCK_IDS)
 * of theirs that is still free. Players are served in the order they first appear. Never throws.
 */
export async function grantFirstUnlocks(candidates: readonly UnlockCandidate[]) {
  const byPlayer = new Map<string, { player: UnlockCandidate['player'], ids: Set<UnlockId> }>()
  for (const { id, player } of candidates) {
    const entry = byPlayer.get(player.nameKey) ?? { player, ids: new Set<UnlockId>() }
    entry.ids.add(id)
    byPlayer.set(player.nameKey, entry)
  }
  for (const { player, ids } of byPlayer.values()) {
    for (const id of UNLOCK_IDS.filter(entry => ids.has(entry))) {
      try {
        if (await grantUnlock(id, player)) break
      } catch (error) {
        console.error(`[unlocks] ${id} could not be granted to ${player.name}`, error)
        break
      }
    }
  }
}

/**
 * Gives `unlock` to the player, unless somebody owns it already. True if they got it.
 *
 * `where`: more conditions on the unlock's document (its `state`), checked in the same atomic
 * update. With them, the document must exist already. Without them it is made when missing.
 *
 * Every unlock ends here, so every finder gets the `unlock.gained` missive.
 */
export async function grantUnlock(unlock: UnlockId, player: { name: string, nameKey: string }, where: Record<string, unknown> = {}) {
  await connectToDatabase()
  const conditional = Object.keys(where).length > 0
  let granted
  try {
    granted = await Unlock.findOneAndUpdate(
      { key: unlock, ownerKey: null, ...where },
      { $set: { ownerKey: player.nameKey, ownerName: player.name, unlockedAt: new Date() } },
      // Never made from `where`: that would let the conditions pass by writing them.
      { new: true, upsert: !conditional },
    ).lean()
  } catch (error) {
    // Made meanwhile by someone else's grant: theirs.
    if (isDuplicateKey(error)) return false
    throw error
  }
  if (!granted) return false

  const { missive } = UNLOCKS[unlock]
  // The notifications plugin pushes it to the player's open sockets and phones.
  await Notification.create({
    recipientKey: player.nameKey,
    sourceEventId: `unlock:${unlock}`,
    type: 'unlock.gained',
    unlock,
    title: missive.title,
    message: missive.message,
  }).catch((error) => {
    // Already told (only after a database restore): the unlock still counts.
    if (!isDuplicateKey(error)) throw error
  })
  announceUnlocks(player.nameKey)
  return true
}

/** What the signed-in player has unlocked and shows. */
export async function unlockStatusOf(playerKey: string): Promise<UnlockStatus> {
  await connectToDatabase()
  const [owned, player, tom] = await Promise.all([
    Unlock.find({ ownerKey: playerKey }).select('key').lean(),
    Player.findOne({ nameKey: playerKey }).select('playerIcon').lean(),
    tomStatusOf(playerKey),
  ])
  const ownedIds = owned.map(entry => entry.key).filter(isUnlockId)
  const icon = player?.playerIcon
  return { owned: ownedIds, icon: isUnlockId(icon) && ownedIds.includes(icon) ? icon : '', tom }
}

/** Internal name → icon, for every player who shows one (GET /api/player-icons). */
export async function listPlayerIcons() {
  await connectToDatabase()
  const players = await Player.find({ playerIcon: { $type: 'string', $ne: '' } }).select('name playerIcon').lean()
  return players
    .filter(player => isUnlockId(player.playerIcon))
    .map(player => ({ name: player.name, icon: player.playerIcon as UnlockId }))
}

/** Shows an icon the player owns instead of their portrait; '' shows the portrait again. */
export async function setPlayerIcon(playerKey: string, raw: unknown) {
  if (raw !== '' && !isUnlockId(raw)) throw createError({ statusCode: 400, statusMessage: 'Choose one of your icons.' })
  await connectToDatabase()
  if (raw && !(await Unlock.exists({ key: raw, ownerKey: playerKey }))) {
    throw createError({ statusCode: 403, statusMessage: 'That icon belongs to someone else.' })
  }
  const player = await Player.findOneAndUpdate(
    { nameKey: playerKey },
    raw ? { $set: { playerIcon: raw } } : { $unset: { playerIcon: 1 } },
    { new: true },
  ).select('name').lean()
  if (!player) throw createError({ statusCode: 404, statusMessage: 'Player not found' })
  publishToAll({ version: 1, type: 'player.icon', data: { name: player.name, icon: raw || null } })
  return raw
}
