import { Player } from '../../models/Player'
import { Unlock } from '../../models/Unlock'
import { noStore, requirePlayerSession } from '../../utils/playerAuth'
import { ensureUnlockDocument, grantUnlock, isStateKey, unlockPlayerOf } from '../../utils/unlocks'

// Once it was handed out (here or before this process started), nothing more to do.
let settled = false
/** ALWAYS WATCHING found this long ago or less by the same player: the same profile visit (rule 3). */
const SAME_VISIT_MS = 60_000

/**
 * THE EYE UPON YOU: a profile (pages/players/[playerId], composables/unlocks/useSauron) the player opened.
 * The profiles each player has opened are kept on the unlock itself (state.viewed.<nameKey>),
 * across visits, until someone has opened every other league member's (dormant players left out,
 * as for ALWAYS WATCHING; a member who joins later has to be opened too).
 */
export default defineEventHandler(async (event) => {
  noStore(event)
  const session = requirePlayerSession(event)
  const body = await readBody<{ player?: unknown }>(event).catch(() => null)
  const viewed = typeof body?.player === 'string' ? body.player.trim().slice(0, 100) : ''
  const playerKey = session.userKey
  if (settled || !playerKey || !viewed || viewed === playerKey || !isStateKey(playerKey)) return { ok: true, unlocked: false }
  await ensureUnlockDocument('spotted')
  const members = await Player.find({ dormant: { $ne: true } }).select('nameKey').lean()
  const others = members.map(member => member.nameKey).filter((key): key is string => Boolean(key) && key !== playerKey)
  if (!others.includes(viewed)) return { ok: true, unlocked: false }
  const path = `state.viewed.${playerKey}`
  const added = await Unlock.updateOne({ key: 'spotted', ownerKey: null }, { $addToSet: { [path]: viewed } })
  // Owned already: nothing more to keep.
  if (!added.matchedCount) {
    settled = true
    return { ok: true, unlocked: false }
  }
  const current = await Unlock.findOne({ key: 'spotted', ownerKey: null }).select(path).lean()
  const seen = new Set((current?.state as { viewed?: Record<string, string[]> } | undefined)?.viewed?.[playerKey] ?? [])
  const missing = others.filter(key => !seen.has(key)).length
  if (missing) return { ok: true, unlocked: false, missing }
  // Rule 3: this very visit just brought them ALWAYS WATCHING (posted first, useSauron); the next profile brings this.
  const sauron = await Unlock.exists({ key: 'sauron', ownerKey: playerKey, unlockedAt: { $gt: new Date(Date.now() - SAME_VISIT_MS) } })
  if (sauron) return { ok: true, unlocked: false, missing: 0 }
  const unlocked = await grantUnlock('spotted', await unlockPlayerOf(session))
  settled = true
  return { ok: true, unlocked }
})
