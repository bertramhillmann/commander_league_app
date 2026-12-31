import { noStore, requirePlayerSession } from '../../utils/playerAuth'
import { isDeckLegal } from '../../utils/playDecks'
import { grantUnlock, unlockPlayerOf } from '../../utils/unlocks'

// Once it was handed out (here or before this process started), nothing more to do.
let settled = false

/**
 * FORGED IN PERFECTION ('masterpiece'): "End deck building" in the Cardpool's deck builder
 * (components/players/CardpoolPanel `endBuilding`) on a deck that is legal. The server checks the
 * deck as saved (server/utils/playDecks isDeckLegal), the same way the table checks its decks.
 */
export default defineEventHandler(async (event) => {
  noStore(event)
  const session = requirePlayerSession(event)
  if (settled) return { ok: true, unlocked: false }
  const body = await readBody<{ commanderNameKey?: unknown }>(event).catch(() => null)
  const key = typeof body?.commanderNameKey === 'string' ? body.commanderNameKey.slice(0, 300) : ''
  if (!key || !(await isDeckLegal(session.userKey, key))) return { ok: true, unlocked: false }
  const unlocked = await grantUnlock('masterpiece', await unlockPlayerOf(session))
  settled = true
  return { ok: true, unlocked }
})
