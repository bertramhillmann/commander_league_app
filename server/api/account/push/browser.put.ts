import { PushBrowser } from '../../../models/PushBrowser'
import { noStore, requirePlayerSession } from '../../../utils/playerAuth'
import { parseSubscription } from '../../../utils/webPush'
import { notePushAllowed } from '../../../utils/navi'

/** Registers the browser this request comes from. It belongs to the player who signed in on it last. */
export default defineEventHandler(async (event) => {
  noStore(event)
  const session = requirePlayerSession(event)
  const body = await readBody<{ subscription?: unknown }>(event).catch(() => null)
  const subscription = parseSubscription(body?.subscription)
  const origin = getRequestHeader(event, 'origin') ?? ''
  if (!subscription || !URL.canParse(origin)) throw createError({ statusCode: 400, statusMessage: 'Invalid browser subscription.' })

  const { endpoint, keys } = subscription
  await PushBrowser.updateOne(
    { endpoint },
    {
      $set: {
        keys, playerKey: session.userKey, sessionHash: session.tokenHash, updatedAt: new Date(),
        // Push services take https addresses only; a local development server has none.
        origin: origin.startsWith('https://') ? origin : 'https://localhost',
      },
    },
    { upsert: true },
  )
  // The same browser under a new address: the old one is not used any more.
  await PushBrowser.deleteMany({ sessionHash: session.tokenHash, endpoint: { $ne: endpoint } })
  // Push allowed in this browser (LISTEN!: server/utils/navi).
  notePushAllowed(session)
  return { ok: true }
})
