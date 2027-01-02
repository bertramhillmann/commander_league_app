import { Unlock } from '../../models/Unlock'
import { noStore, requirePlayerSession } from '../../utils/playerAuth'
import { ensureUnlockDocument, grantUnlock, isStateKey, unlockPlayerOf } from '../../utils/unlocks'
import { leagueTimeOf } from '~/utils/timeZone'

/**
 * THE MISSING PLAYER ('herobrine'), two steps (composables/unlocks/useHerobrine, components/players/PlayerCarousel):
 * - `vanish`: the extra card in /players' carousel (1 in 50 there, at night) was clicked, and the
 *   tab closes. Only between `NIGHT_FROM` and `NIGHT_TO`, German time. Kept on the unlock's
 *   document, `state.vanished.<nameKey>` = then.
 * - `return`: the app was opened again afterwards: the unlock.
 */
const NIGHT_FROM = '22:00'
const NIGHT_TO = '04:00'

// Once someone owns it, nothing more to do.
let settled = false

export default defineEventHandler(async (event) => {
  noStore(event)
  const session = requirePlayerSession(event)
  const body = await readBody<{ step?: unknown }>(event).catch(() => null)
  const key = session.userKey
  if (body?.step !== 'vanish' && body?.step !== 'return') throw createError({ statusCode: 400, statusMessage: 'Unknown step.' })
  if (settled || !isStateKey(key)) return { ok: false }
  const path = `state.vanished.${key}`
  const now = Date.now()

  if (body.step === 'vanish') {
    const time = leagueTimeOf(now)
    if (!time || (time >= NIGHT_TO && time < NIGHT_FROM)) return { ok: false }
    await ensureUnlockDocument('herobrine')
    const result = await Unlock.updateOne({ key: 'herobrine', ownerKey: null }, { $set: { [path]: now } })
    if (!result.matchedCount) settled = true
    return { ok: result.modifiedCount === 1 }
  }

  const unlocked = await grantUnlock('herobrine', await unlockPlayerOf(session), { [path]: { $lt: now } })
  if (unlocked) settled = true
  return { ok: unlocked }
})
