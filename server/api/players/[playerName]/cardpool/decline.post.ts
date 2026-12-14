import { connectToDatabase } from '../../../../utils/mongoose'
import { Player } from '../../../../models/Player'
import { getPlayerSession, isAdminUser } from '../../../../utils/playerAuth'
import { buildPlayerLookup } from '../../../../utils/playerData'
import { removeCardCopies } from '../../../../utils/cardpoolRemoval'
import { notifyIrregularReview, recordIrregularReview } from '../../../../utils/adminLog'

/**
 * An admin declines a player's irregular card: every irregular copy of it
 * leaves the player's cardpool (confirmed copies stay). When no copy is left,
 * the card leaves the player's decks too. The admin log shows the decision,
 * and the player is told.
 */
export default defineEventHandler(async (event) => {
  const session = getPlayerSession(event)
  if (!session || !isAdminUser(useRuntimeConfig().admins, session.user)) {
    throw createError({ statusCode: 403, statusMessage: 'Only admins can decline irregular cards' })
  }

  const playerName = decodeURIComponent(getRouterParam(event, 'playerName') ?? '').trim()
  const body = await readBody<{ cardName?: unknown }>(event)
  const cardName = typeof body?.cardName === 'string' ? body.cardName.trim() : ''
  if (!playerName || !cardName) throw createError({ statusCode: 400, statusMessage: 'playerName and cardName are required' })

  await connectToDatabase()
  const player = await Player.findOne(buildPlayerLookup(playerName).query).select('name nameKey').lean()
  if (!player) throw createError({ statusCode: 404, statusMessage: 'Player not found' })

  const result = await removeCardCopies(player, cardName, (copies) => copies.filter((card) => card.irregular))
  if (!result.removed) throw createError({ statusCode: 400, statusMessage: `${cardName} has no irregular copies` })

  await recordIrregularReview(player.name, result.name, 'declined', session.user)
  await notifyIrregularReview(player.name, result.name, 'declined', session.user, { copies: result.removed, decks: result.decks })
  return { ok: true, ...result }
})
