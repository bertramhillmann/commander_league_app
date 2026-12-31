import { noStore, requirePlayerSession } from '../../utils/playerAuth'
import { advanceCurse, claimCurse, offerTape } from '../../utils/samara'
import { unlockPlayerOf } from '../../utils/unlocks'

const STEPS = ['tape', 'watch', 'answer', 'finale', 'claim'] as const
type Step = typeof STEPS[number]

/** YOU ARE DEAD: one step of it (server/utils/samara). */
export default defineEventHandler(async (event) => {
  noStore(event)
  const session = requirePlayerSession(event)
  const body = await readBody<{ step?: unknown }>(event).catch(() => null)
  const step = body?.step as Step
  if (!STEPS.includes(step)) throw createError({ statusCode: 400, statusMessage: 'Unknown step.' })
  if (step === 'tape') {
    const tape = await offerTape({ key: session.userKey, name: session.user })
    return { ok: true, ...(tape ? { from: tape.from } : {}) }
  }
  if (step === 'claim') return { ok: true, unlocked: await claimCurse(await unlockPlayerOf(session)) }
  return { ok: await advanceCurse(session.userKey, step) }
})
