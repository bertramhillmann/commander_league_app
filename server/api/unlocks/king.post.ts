import { noStore, requirePlayerSession } from '../../utils/playerAuth'
import { unlockPlayerOf } from '../../utils/unlocks'
import { claimKing, forgetKing } from '../../utils/forgottenKing'

/**
 * THE FORGOTTEN KING (server/utils/forgottenKing): step 'forget' from the player's own profile,
 * 'claim' when they clicked their true name in a table.
 */
export default defineEventHandler(async (event) => {
  noStore(event)
  const session = requirePlayerSession(event)
  const { step } = await readBody<{ step?: string }>(event) ?? {}
  const player = await unlockPlayerOf(session)
  if (step === 'forget') return { forgotten: await forgetKing(player) }
  if (step === 'claim') return { unlocked: await claimKing(player) }
  throw createError({ statusCode: 400, statusMessage: 'Unknown step.' })
})
