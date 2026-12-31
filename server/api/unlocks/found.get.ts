import { noStore, requirePlayerSession } from '../../utils/playerAuth'
import { listFoundUnlocks } from '../../utils/unlocks'

/** The unlocks somebody has found, with the finder and the time (pages/unlocks). Unfound ones stay unnamed. */
export default defineEventHandler(async (event) => {
  noStore(event)
  requirePlayerSession(event)
  return await listFoundUnlocks()
})
