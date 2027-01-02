import { noStore } from '../../utils/playerAuth'
import { listAdminUnlocks, requireUnlockEditor } from '../../utils/unlockTexts'

/** Every unlock with its texts, test checklist and finder, for /admin/unlocks. Only birt (UNLOCK_EDITOR). */
export default defineEventHandler(async (event) => {
  noStore(event)
  requireUnlockEditor(event)
  return await listAdminUnlocks()
})
