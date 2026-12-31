import { Notification } from '../../models/Notification'
import { connectToDatabase } from '../../utils/mongoose'
import { noStore, requirePlayerSession } from '../../utils/playerAuth'
import { grantUnlock, unlockPlayerOf } from '../../utils/unlocks'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'

/** More than this many open missives, dismissed with "Dismiss all". */
const APOCOLLAPSE_MISSIVES = 10
/** The dismissals must be this fresh. */
const FRESH_MS = 2 * 60_000

// Once it was handed out (here or before this process started), nothing more to do.
let settled = false

/**
 * THE APOCOLLAPSE (unlock 'sheoldred'): "Dismiss all" in the missives panel
 * (components/UI/Notifications) cleared more than APOCOLLAPSE_MISSIVES open missives at once.
 * The client sends the ids it dismissed; they must be the player's own and read just now.
 */
export default defineEventHandler(async (event) => {
  noStore(event)
  const session = requirePlayerSession(event)
  if (settled) return { ok: true, unlocked: false }
  const body = await readBody<{ ids?: unknown }>(event).catch(() => null)
  const ids = [...new Set(Array.isArray(body?.ids) ? body.ids.filter((id): id is string => typeof id === 'string' && /^[a-f0-9]{24}$/i.test(id)) : [])]
  if (ids.length <= APOCOLLAPSE_MISSIVES || ids.length > 500) return { ok: true, unlocked: false }

  await connectToDatabase()
  const dismissed = await Notification.countDocuments({
    _id: { $in: ids },
    recipientKey: normalizeDeckIdentityKey(session.user),
    readAt: { $gte: new Date(Date.now() - FRESH_MS) },
  })
  if (dismissed <= APOCOLLAPSE_MISSIVES) return { ok: true, unlocked: false }
  const unlocked = await grantUnlock('sheoldred', await unlockPlayerOf(session))
  settled = true
  return { ok: true, unlocked }
})
