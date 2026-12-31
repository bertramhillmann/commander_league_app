import { noStore, requirePlayerSession } from '../../utils/playerAuth'
import { setPlayerIcon } from '../../utils/unlocks'

/** Shows one of the signed-in player's unlocked icons instead of their portrait; '' shows the portrait. */
export default defineEventHandler(async (event) => {
  noStore(event)
  const session = requirePlayerSession(event)
  const body = await readBody<{ icon?: unknown }>(event).catch(() => null)
  const icon = await setPlayerIcon(session.userKey, body?.icon ?? '')
  return { ok: true, icon }
})
