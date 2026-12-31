import { Unlock } from '../../models/Unlock'
import { noStore, requirePlayerSession } from '../../utils/playerAuth'
import { ensureUnlockDocument, grantUnlock, unlockPlayerOf } from '../../utils/unlocks'

/** Cards scanned in total, over every save. */
const SPARTA_CARDS = 300
/** Most cards one save may count (a whole binder at once is fine; more is not believable). */
const MAX_PER_SAVE = 500

// Once it was handed out (here or before this process started), nothing more to do.
let settled = false

/**
 * THIS IS SPARTA! ('sparta'): the card scanner saved cards (components/scanner/CardScanner, after a
 * save went through: into the cardpool, a Looster form or a paper trade). Each player's total is
 * kept on the unlock itself (state.scanned.<nameKey>) until someone reaches SPARTA_CARDS.
 */
export default defineEventHandler(async (event) => {
  noStore(event)
  const session = requirePlayerSession(event)
  const body = await readBody<{ count?: unknown }>(event).catch(() => null)
  const count = Math.min(MAX_PER_SAVE, Math.max(0, Math.floor(Number(body?.count) || 0)))
  const playerKey = session.userKey
  if (settled || !count || !playerKey || /[.$]/.test(playerKey)) return { ok: true, unlocked: false }
  await ensureUnlockDocument('sparta')
  const path = `state.scanned.${playerKey}`
  const current = await Unlock.findOneAndUpdate({ key: 'sparta', ownerKey: null }, { $inc: { [path]: count } }, { new: true }).select(path).lean()
  // Owned already: nothing more to count.
  if (!current) {
    settled = true
    return { ok: true, unlocked: false }
  }
  const scanned = (current.state as { scanned?: Record<string, number> } | undefined)?.scanned?.[playerKey] ?? 0
  if (scanned < SPARTA_CARDS) return { ok: true, unlocked: false }
  const unlocked = await grantUnlock('sparta', await unlockPlayerOf(session))
  settled = true
  return { ok: true, unlocked }
})
