import { noStore, requirePlayerSession } from '../../utils/playerAuth'
import { unlockPlayerOf } from '../../utils/unlocks'
import { claimQuiet, quietAnswered } from '../../utils/quiet'

/** THE QUIET PLACE (server/utils/quiet): `answered` when the player wrote back, `claim` when they never did. */
export default defineEventHandler(async (event) => {
  noStore(event)
  const session = requirePlayerSession(event)
  const body = await readBody<{ step?: unknown }>(event).catch(() => null)
  const player = await unlockPlayerOf(session)
  if (body?.step === 'answered') {
    quietAnswered(player)
    return { unlocked: false }
  }
  if (body?.step !== 'claim') throw createError({ statusCode: 400, statusMessage: 'Unknown step' })
  return { unlocked: await claimQuiet(player) }
})
