import { Player } from '../../../models/Player'
import { noStore, requirePlayerSession } from '../../../utils/playerAuth'
import { PUSH_CATEGORIES, resolvePushPreferences } from '~/utils/missives'

/** Allows or forbids categories of missives as push notifications; categories left out stay as they are. */
export default defineEventHandler(async (event) => {
  noStore(event)
  const session = requirePlayerSession(event)
  const body = await readBody<{ preferences?: Record<string, unknown> }>(event).catch(() => null)
  const changes = PUSH_CATEGORIES
    .filter(({ id }) => typeof body?.preferences?.[id] === 'boolean')
    .map(({ id }) => [`pushPreferences.${id}`, body!.preferences![id]])
  if (!changes.length) throw createError({ statusCode: 400, statusMessage: 'Nothing to change.' })

  const player = await Player.findOneAndUpdate({ nameKey: session.userKey }, { $set: Object.fromEntries(changes) }, { new: true })
    .select('pushPreferences').lean()
  if (!player) throw createError({ statusCode: 404, statusMessage: 'Player not found' })
  return { preferences: resolvePushPreferences(player.pushPreferences) }
})
