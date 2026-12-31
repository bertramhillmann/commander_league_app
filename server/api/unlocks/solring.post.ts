import { noStore, requirePlayerSession } from '../../utils/playerAuth'
import { unlockPlayerOf } from '../../utils/unlocks'
import { claimSolRing, rollSolRing } from '../../utils/solRing'

/** FIRST TURN SOL RING (server/utils/solRing): step 'roll' on the day's first visit, 'claim' on a click. */
export default defineEventHandler(async (event) => {
  noStore(event)
  const session = requirePlayerSession(event)
  const { step } = await readBody<{ step?: string }>(event) ?? {}
  const player = await unlockPlayerOf(session)
  if (step === 'roll') return { ring: await rollSolRing(player) }
  if (step === 'claim') return { unlocked: await claimSolRing(player) }
  throw createError({ statusCode: 400, statusMessage: 'Unknown step.' })
})
