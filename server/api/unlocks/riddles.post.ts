import { noStore, requirePlayerSession } from '../../utils/playerAuth'
import { unlockPlayerOf } from '../../utils/unlocks'
import { answerRiddle, askRiddle } from '../../utils/riddles'

/** RIDDLES IN THE DARK (server/utils/riddles): `ask` from a rules page, `answer` from the riddle's missive. */
export default defineEventHandler(async (event) => {
  noStore(event)
  const session = requirePlayerSession(event)
  const body = await readBody<{ step?: unknown, answer?: unknown }>(event).catch(() => null)
  if (body?.step === 'ask') return { ok: true, asked: await askRiddle({ nameKey: session.userKey }) }
  if (body?.step === 'answer') {
    const answer = typeof body.answer === 'string' ? body.answer.slice(0, 100) : ''
    return { ok: true, ...await answerRiddle(await unlockPlayerOf(session), answer) }
  }
  throw createError({ statusCode: 400, statusMessage: 'Unknown step.' })
})
