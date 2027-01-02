import { noStore, requirePlayerSession } from '../../utils/playerAuth'
import { grantUnlock, unlockPlayerOf } from '../../utils/unlocks'

// Once it was handed out (here or before this process started), nothing more to do.
let settled = false
/** When each player's @rofl began (in memory). */
const started = new Map<string, number>()
/** Ten laughs a second apart: the claim comes this long after the start at the soonest. */
const LAUGHING_MS = 9_000
const FORGET_MS = 10 * 60_000

/**
 * THE KILLING JOKE ('joker'): @rofl in Fblthp's chat (composables/useChat `laughWithFblthp`) posts
 * `start`; his tenth laugh, the chat still open on him, posts `claim`. Only the browser sees the
 * chat: the server wants a start before and the time ten laughs take.
 */
export default defineEventHandler(async (event) => {
  noStore(event)
  const session = requirePlayerSession(event)
  if (settled) return { ok: true, unlocked: false }
  const body = await readBody<{ step?: unknown }>(event).catch(() => null)
  const now = Date.now()
  for (const [key, at] of started) if (now - at > FORGET_MS) started.delete(key)
  if (body?.step === 'start') {
    started.set(session.userKey, now)
    return { ok: true, unlocked: false }
  }
  if (body?.step !== 'claim') throw createError({ statusCode: 400, statusMessage: 'Unknown step.' })
  const at = started.get(session.userKey)
  if (at === undefined || now - at < LAUGHING_MS) return { ok: true, unlocked: false }
  started.delete(session.userKey)
  const unlocked = await grantUnlock('joker', await unlockPlayerOf(session))
  settled = true
  return { ok: true, unlocked }
})
