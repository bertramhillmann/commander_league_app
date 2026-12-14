import { noStore, requirePlayerSession } from '../../utils/playerAuth'
import { setPlayerDisplayName } from '../../utils/playerAccounts'

/** Sets the signed-in player's own display name; an empty one means "use the login name". */
export default defineEventHandler(async (event) => {
  noStore(event)
  const session = requirePlayerSession(event)
  const body = await readBody<{ displayName?: unknown }>(event).catch(() => null)
  const result = await setPlayerDisplayName(session.userKey, body?.displayName ?? '', useRuntimeConfig(event).playerLogins)
  return { ok: true, displayName: result.displayName }
})
