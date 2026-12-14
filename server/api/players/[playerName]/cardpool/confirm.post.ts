import { connectToDatabase } from '../../../../utils/mongoose'
import { Player } from '../../../../models/Player'
import { getPlayerSession, isAdminUser } from '../../../../utils/playerAuth'
import { buildPlayerLookup } from '../../../../utils/playerData'
import { mutateCardpool } from '../../../../utils/cardpoolCards'
import { notifyIrregularReview, recordIrregularReview } from '../../../../utils/adminLog'
import { cardNameKey } from '~/utils/cardpool'

/**
 * An admin confirms the legality of a player's irregular card: every irregular
 * copy of it becomes a regular cardpool card that decks may play. The admin log
 * shows the decision, and the player is told.
 */
export default defineEventHandler(async (event) => {
  const session = getPlayerSession(event)
  if (!session || !isAdminUser(useRuntimeConfig().admins, session.user)) {
    throw createError({ statusCode: 403, statusMessage: 'Only admins can confirm irregular cards' })
  }

  const playerName = decodeURIComponent(getRouterParam(event, 'playerName') ?? '').trim()
  const body = await readBody<{ cardName?: unknown }>(event)
  const cardName = typeof body?.cardName === 'string' ? body.cardName.trim() : ''
  if (!playerName || !cardName) throw createError({ statusCode: 400, statusMessage: 'playerName and cardName are required' })

  await connectToDatabase()
  const player = await Player.findOne(buildPlayerLookup(playerName).query).select('name nameKey').lean()
  if (!player) throw createError({ statusCode: 404, statusMessage: 'Player not found' })

  const key = cardNameKey(cardName)
  let confirmed = 0
  let name = cardName
  await mutateCardpool(player, (cards) => {
    confirmed = 0
    const next = cards.map((card) => {
      if (!card.irregular || cardNameKey(card.name) !== key) return card
      confirmed++
      name = card.name
      const { irregular: _irregular, ...rest } = card
      return rest
    })
    return confirmed ? next : null
  })
  if (!confirmed) throw createError({ statusCode: 400, statusMessage: `${cardName} has no irregular copies` })
  await recordIrregularReview(player.name, name, 'confirmed', session.user)
  await notifyIrregularReview(player.name, name, 'confirmed', session.user, { copies: confirmed })
  return { ok: true, confirmed }
})
