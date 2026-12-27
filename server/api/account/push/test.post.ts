import { setTimeout as delay } from 'node:timers/promises'
import { isPushConfigured } from '../../../utils/firebase'
import { noStore, requirePlayerSession } from '../../../utils/playerAuth'
import { pushToPlayer } from '../../../utils/push'
import { PUSH_CHANNELS } from '~/utils/missives'

/**
 * Sends a test push notification to the signed-in player's own phones, a few seconds later:
 * Android shows none while the app is open, so there has to be time to leave it.
 */
const TEST_DELAY_MS = 5000

export default defineEventHandler(async (event) => {
  noStore(event)
  const session = requirePlayerSession(event)
  if (!isPushConfigured()) throw createError({ statusCode: 503, statusMessage: 'Push notifications are not set up on the server.' })
  await delay(TEST_DELAY_MS)
  const sent = await pushToPlayer(session.userKey, {
    notification: { title: 'It works', body: 'Your missives reach this phone.' },
    android: { priority: 'HIGH', ttl: '300s', notification: { channel_id: PUSH_CHANNELS.default, tag: 'test' } },
  })
  if (!sent) throw createError({ statusCode: 502, statusMessage: 'The test could not be delivered to your phone.' })
  return { ok: true, sent }
})
