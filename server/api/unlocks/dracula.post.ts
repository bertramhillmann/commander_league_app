import { noStore, requirePlayerSession } from '../../utils/playerAuth'
import { unlockPlayerOf } from '../../utils/unlocks'
import { claimVlad, letVladIn } from '../../utils/vlad'

/**
 * LET THE RIGHT ONE IN (server/utils/vlad): `letIn` when the player let Vlad in, `claim` when they
 * clicked Thirst for Discovery in his cardpool.
 */
export default defineEventHandler(async (event) => {
  noStore(event)
  const session = requirePlayerSession(event)
  const body = await readBody<{ step?: unknown }>(event).catch(() => null)
  const player = await unlockPlayerOf(session)
  if (body?.step === 'letIn') {
    letVladIn(player)
    return { unlocked: false }
  }
  if (body?.step !== 'claim') throw createError({ statusCode: 400, statusMessage: 'Unknown step' })
  return { unlocked: await claimVlad(player) }
})
