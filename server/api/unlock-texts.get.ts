import { requirePlayerSession } from '../utils/playerAuth'
import { publicTextOverrides } from '../utils/unlockTexts'

/** The unlocks' titles and subtitles the editor changed (only those), for the browser (composables/unlocks/useUnlockTexts). */
export default defineEventHandler(async (event) => {
  requirePlayerSession(event)
  return await publicTextOverrides()
})
