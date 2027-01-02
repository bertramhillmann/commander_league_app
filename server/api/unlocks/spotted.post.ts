import { Player } from '../../models/Player'
import { Unlock } from '../../models/Unlock'
import { noStore, requirePlayerSession } from '../../utils/playerAuth'
import { ensureUnlockDocument, grantUnlock, isStateKey } from '../../utils/unlocks'

// Once it was handed out (here or before this process started), nothing more to do.
let settled = false

/**
 * THE EYE UPON YOU: the signed-in player opened another player's profile (pages/players/[playerId],
 * composables/unlocks/useSauron). Who has opened a profile is kept on the unlock itself
 * (state.viewedBy.<profile's nameKey> = viewers' nameKeys), across visits. The profile's owner
 * gets it once every other league member (dormant players left out, viewers and owners alike;
 * a member who joins later has to look too) has opened their profile at least once.
 * Only the opened profile is checked: a member turning dormant shows at that profile's next view.
 */
export default defineEventHandler(async (event) => {
  noStore(event)
  const session = requirePlayerSession(event)
  const body = await readBody<{ player?: unknown }>(event).catch(() => null)
  const profileKey = typeof body?.player === 'string' ? body.player.trim().slice(0, 100) : ''
  const viewerKey = session.userKey
  if (settled || !viewerKey || !profileKey || profileKey === viewerKey || !isStateKey(profileKey)) return { ok: true }
  await ensureUnlockDocument('spotted')
  const members = await Player.find({ dormant: { $ne: true } }).select('name nameKey').lean()
  const owner = members.find(member => member.nameKey === profileKey)
  // Both have to be active league members: a dormant viewer's look doesn't count.
  if (!owner?.name || !members.some(member => member.nameKey === viewerKey)) return { ok: true }
  const path = `state.viewedBy.${profileKey}`
  const added = await Unlock.updateOne({ key: 'spotted', ownerKey: null }, { $addToSet: { [path]: viewerKey } })
  // Owned already: nothing more to keep.
  if (!added.matchedCount) {
    settled = true
    return { ok: true }
  }
  const current = await Unlock.findOne({ key: 'spotted', ownerKey: null }).select(path).lean()
  const viewers = new Set((current?.state as { viewedBy?: Record<string, string[]> } | undefined)?.viewedBy?.[profileKey] ?? [])
  const missing = members.some(member => member.nameKey && member.nameKey !== profileKey && !viewers.has(member.nameKey))
  if (missing) return { ok: true }
  // The owner is someone else than the viewer: no rule-3 clash with ALWAYS WATCHING, which only the viewer can get here.
  if (await grantUnlock('spotted', { name: owner.name, nameKey: profileKey })) settled = true
  return { ok: true }
})
