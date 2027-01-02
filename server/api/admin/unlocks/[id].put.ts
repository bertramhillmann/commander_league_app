import { noStore } from '../../../utils/playerAuth'
import { requireUnlockEditor, updateUnlockTexts } from '../../../utils/unlockTexts'
import { isUnlockId, UNLOCKS } from '~/utils/unlocks'

/** Changes one unlock's texts or its tested tick (body: AdminUnlockUpdate). Only birt (UNLOCK_EDITOR). */
export default defineEventHandler(async (event) => {
  noStore(event)
  requireUnlockEditor(event)
  const id = getRouterParam(event, 'id')
  if (!isUnlockId(id) || UNLOCKS[id].placeholder) throw createError({ statusCode: 404, statusMessage: 'No such unlock' })
  return await updateUnlockTexts(id, await readBody(event))
})
