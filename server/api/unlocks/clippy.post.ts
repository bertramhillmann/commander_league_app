import { noStore, requirePlayerSession } from '../../utils/playerAuth'
import { grantUnlock, unlockPlayerOf } from '../../utils/unlocks'

// Once it was handed out (here or before this process started), nothing more to do.
let settled = false

/**
 * LOOKS LIKE YOU NEED HELP: the deck builder saw the player sit idle over a deck of 66 to 93
 * cards for 15 seconds (composables/unlocks/useClippy). The idle time can only be seen in the browser.
 */
export default defineEventHandler(async (event) => {
  noStore(event)
  const session = requirePlayerSession(event)
  const body = await readBody<{ count?: unknown }>(event).catch(() => null)
  const count = Number(body?.count)
  if (!Number.isInteger(count) || count < 66 || count > 93) {
    throw createError({ statusCode: 400, statusMessage: 'Clippy only helps with decks of 66 to 93 cards.' })
  }
  if (settled) return { ok: true, unlocked: false }
  const unlocked = await grantUnlock('clippy', await unlockPlayerOf(session))
  settled = true
  return { ok: true, unlocked }
})
