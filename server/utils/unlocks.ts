import { unlockTexts } from './unlockTexts'
import { Notification } from '../models/Notification'
import { forgottenKing } from './forgottenKing'
import { Player } from '../models/Player'
import { Unlock } from '../models/Unlock'
import { connectToDatabase } from './mongoose'
import { publishToAll, publishToPlayer } from './realtime'
import { tomStatusOf } from './tom'
import { isUnlockId, UNLOCK_IDS, UNLOCKS, type FoundUnlock, type UnlockId, type UnlockStatus } from '~/utils/unlocks'

/** A duplicate key: here, another request made the unlock's document first. */
export const isDuplicateKey = (error: unknown) => (error as { code?: number } | null)?.code === 11000

/** A player key usable as a field name in an unlock's `state` (no dots, no dollar signs). */
export const isStateKey = (key: string | null | undefined): key is string => Boolean(key) && !/[.$]/.test(key!)

let uniqueKeyChecked: Promise<void> | null = null

/**
 * "First one wins" holds only while unlocks.key has its unique index: without it, two requests
 * could each make a document for the same unlock and each claim one. Nothing is made or handed
 * out until the index is there (checked once per process; a failure is retried next time).
 */
function ensureUniqueKey() {
  uniqueKeyChecked ??= (async () => {
    // Builds the schema's indexes (autoIndex) and rejects if that failed, e.g. on duplicate keys.
    await Unlock.init()
    const indexes = await Unlock.collection.indexes()
    const unique = indexes.some(index => index.unique && Object.keys(index.key).join() === 'key')
    if (!unique) throw new Error('unlocks.key has no unique index')
  })().catch((error) => {
    uniqueKeyChecked = null
    console.error('[unlocks] refusing to hand out unlocks: the unique index on unlocks.key is missing', error)
    throw error
  })
  return uniqueKeyChecked
}

/**
 * Makes the unlock's document if it is missing, matched on its key alone. Anything that claims
 * or changes an unlock updates that one document afterwards and never upserts with more
 * conditions: such an upsert would make a second, unowned document once the first is owned.
 */
export async function ensureUnlockDocument(unlock: UnlockId) {
  await connectToDatabase()
  await ensureUniqueKey()
  try {
    await Unlock.updateOne({ key: unlock }, { $setOnInsert: { ownerKey: null } }, { upsert: true })
  } catch (error) {
    // Made meanwhile by another request: there is one, which is all this wants.
    if (!isDuplicateKey(error)) throw error
  }
}

/** The signed-in player as grantUnlock wants them: their name as the league spells it. */
export async function unlockPlayerOf(session: { user: string, userKey: string }) {
  await connectToDatabase()
  const player = await Player.findOne({ nameKey: session.userKey }).select('name').lean()
  return { name: player?.name ?? session.user, nameKey: session.userKey }
}

/** Tells a player's open pages to load their unlocks again (composables/unlocks/useUnlocks). */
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
 * The claim is one conditional update of the unlock's only document (`ownerKey: null`), so of
 * two players at the same moment exactly one gets it. Every unlock ends here, so every finder
 * gets the `unlock.gained` missive, and every connected player hears that it is gone.
 */
export async function grantUnlock(unlock: UnlockId, player: { name: string, nameKey: string }, where: Record<string, unknown> = {}) {
  // A number held free for an unlock to come (utils/unlocks PLACEHOLDER): nothing to find.
  if (UNLOCKS[unlock].placeholder) return false
  // Never made from `where`: that would let the conditions pass by writing them.
  if (Object.keys(where).length === 0) await ensureUnlockDocument(unlock)
  else {
    await connectToDatabase()
    await ensureUniqueKey()
  }
  const granted = await Unlock.findOneAndUpdate(
    { key: unlock, ownerKey: null, ...where },
    { $set: { ownerKey: player.nameKey, ownerName: player.name, unlockedAt: new Date() } },
    { new: true },
  ).lean()
  if (!granted) return false

  // Everyone connected: their pages stop offering it (composables/unlocks/useUnlocks `found`).
  publishToAll({ version: 1, type: 'unlock.found', data: { unlock, name: player.name } })

  // As the editor worded it on /admin/unlocks, else the registry's (server/utils/unlockTexts).
  const texts = await unlockTexts(unlock)
  // The notifications plugin pushes it to the player's open sockets and phones.
  await Notification.create({
    recipientKey: player.nameKey,
    sourceEventId: `unlock:${unlock}`,
    type: 'unlock.gained',
    unlock,
    title: texts.missiveTitle,
    message: texts.missiveMessage,
  }).catch((error) => {
    // Already told (only after a database restore): the unlock still counts.
    if (!isDuplicateKey(error)) throw error
  })
  announceUnlocks(player.nameKey)
  if (unlock !== 'squidward') void checkSquidward().catch(error => console.error('[unlocks] MUST BE NICE check failed', error))
  return true
}

// MUST BE NICE, once handed out (here or before this process started): nothing more to check.
let squidwardSettled = false

/**
 * MUST BE NICE (unlock 'squidward'): after every unlock handed out, if every active (not dormant)
 * player but one owns an unlock, that one gets it. Two players at least. Not checked when a player
 * turns dormant or joins: the next unlock handed out does it.
 */
export async function checkSquidward() {
  if (squidwardSettled) return false
  await connectToDatabase()
  if (await Unlock.exists({ key: 'squidward', ownerKey: { $ne: null } })) {
    squidwardSettled = true
    return false
  }
  const [members, owners] = await Promise.all([
    Player.find({ dormant: { $ne: true } }).select('name nameKey').lean(),
    Unlock.distinct('ownerKey', { ownerKey: { $ne: null } }),
  ])
  const owning = new Set(owners)
  const without = members.filter(member => member.nameKey && !owning.has(member.nameKey))
  if (members.length < 2 || without.length !== 1) return false
  const [last] = without
  const granted = await grantUnlock('squidward', { name: last!.name, nameKey: last!.nameKey })
  if (granted) squidwardSettled = true
  return granted
}

/** What the signed-in player has unlocked and shows, and which unlocks anybody has found. */
export async function unlockStatusOf(playerKey: string): Promise<UnlockStatus> {
  await connectToDatabase()
  const [taken, player, tom] = await Promise.all([
    Unlock.find({ ownerKey: { $ne: null } }).select('key ownerKey ownerName').lean(),
    Player.findOne({ nameKey: playerKey }).select('playerIcon iconLockedUntil').lean(),
    tomStatusOf(playerKey),
  ])
  const ownedIds = taken.filter(entry => entry.ownerKey === playerKey).map(entry => entry.key).filter(isUnlockId)
  const found = taken.map(entry => entry.key).filter(isUnlockId)
  const icon = player?.playerIcon
  const lockedUntil = player?.iconLockedUntil ? new Date(player.iconLockedUntil).getTime() : 0
  return {
    owned: ownedIds, found, icon: isUnlockId(icon) && ownedIds.includes(icon) ? icon : '', tom,
    ...(lockedUntil > Date.now() ? { iconLockedUntil: lockedUntil } : {}),
    ringBearer: taken.find(entry => entry.key === 'nazgul')?.ownerName ?? null,
    forgottenKing: forgottenKing(),
  }
}

/** Every unlock somebody owns, with who found it and when (GET /api/unlocks/found). */
export async function listFoundUnlocks(): Promise<FoundUnlock[]> {
  await connectToDatabase()
  const taken = await Unlock.find({ ownerKey: { $ne: null } }).select('key ownerKey ownerName unlockedAt').lean()
  return taken
    .filter(entry => isUnlockId(entry.key))
    .map(entry => ({
      id: entry.key,
      ownerName: entry.ownerName ?? entry.ownerKey ?? '',
      unlockedAt: entry.unlockedAt ? new Date(entry.unlockedAt).toISOString() : null,
    }))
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
  // NAZGUL (server/utils/oneRing): the ring decides for a while.
  const current = await Player.findOne({ nameKey: playerKey }).select('iconLockedUntil').lean()
  if (current?.iconLockedUntil && new Date(current.iconLockedUntil).getTime() > Date.now()) {
    throw createError({ statusCode: 423, statusMessage: 'The ring will not let you change your icon yet.' })
  }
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
