import { setTimeout as delay } from 'node:timers/promises'
import { isPushConfigured } from '../../../utils/firebase'
import { noStore, requirePlayerSession } from '../../../utils/playerAuth'
import { pushToPlayer } from '../../../utils/push'
import { pushToBrowsers } from '../../../utils/webPush'
import { PUSH_CHANNELS } from '~/utils/missives'

/**
 * Sends a test push notification to the signed-in player's own phones and browsers, a few seconds later:
 * Android shows none while the app is open, so there has to be time to leave it.
 */
const TEST_DELAY_MS = 5000

export default defineEventHandler(async (event) => {
  noStore(event)
  const session = requirePlayerSession(event)
  await delay(TEST_DELAY_MS)
  const title = 'It works'
  const [phones, browsers] = await Promise.all([
    isPushConfigured()
      ? pushToPlayer(session.userKey, {
        notification: { title, body: 'Your missives reach this phone.' },
        android: { priority: 'HIGH', ttl: '300s', notification: { channel_id: PUSH_CHANNELS.default, tag: 'test' } },
      })
      : 0,
    pushToBrowsers(session.userKey, { title, body: 'Game invitations reach this browser.', tag: 'test', path: '/account' }, 300),
  ])
  const sent = phones + browsers
  if (!sent) throw createError({ statusCode: 502, statusMessage: 'The test could not be delivered.' })
  return { ok: true, sent }
})
