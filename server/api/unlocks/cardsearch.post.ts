import { noStore, requirePlayerSession } from '../../utils/playerAuth'
import { grantFirstUnlocks, unlockPlayerOf } from '../../utils/unlocks'
import { searchUnlocks } from '../../utils/cardSearch'

/**
 * LAVA AXE and THE IDIOT SANDWICH (server/utils/cardSearch): a search typed into a cardpool's text
 * search (composables/unlocks/useCardSearchUnlocks). Only the browser sees it, so the server checks the words
 * and can only grant; one search brings at most one of them (rule 3).
 */
export default defineEventHandler(async (event) => {
  noStore(event)
  const session = requirePlayerSession(event)
  const body = await readBody<{ query?: unknown, own?: unknown }>(event).catch(() => null)
  const query = typeof body?.query === 'string' ? body.query.slice(0, 200) : ''
  const found = searchUnlocks(query, body?.own === true)
  if (!found.length) return { ok: true }
  const player = await unlockPlayerOf(session)
  await grantFirstUnlocks(found.map(id => ({ id, player })))
  return { ok: true }
})
