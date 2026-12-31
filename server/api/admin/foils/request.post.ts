import { Cardpool } from '../../../models/Cardpool'
import { Notification } from '../../../models/Notification'
import { Player } from '../../../models/Player'
import { normalizeStoredCards } from '../../../utils/cardpoolCards'
import { foilProofNoticeId } from '../../../utils/foilProofs'
import { connectToDatabase } from '../../../utils/mongoose'
import { requireAdminSession } from '../../../utils/playerAuth'
import { cardNameKey } from '~/utils/cardpool'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'

/**
 * An admin asks a player to show the foil copy of a card in person: a missive to the
 * player. { player, card }. Answers with when it was asked.
 */
export default defineEventHandler(async (event) => {
  const session = requireAdminSession(event)
  const body = await readBody<{ player?: unknown, card?: unknown }>(event).catch(() => null)
  const playerName = typeof body?.player === 'string' ? body.player.trim() : ''
  const cardName = typeof body?.card === 'string' ? body.card.trim() : ''
  if (!playerName || !cardName || cardName.length > 200) {
    throw createError({ statusCode: 400, statusMessage: 'player and card are required' })
  }

  await connectToDatabase()
  const playerKey = normalizeDeckIdentityKey(playerName)
  const player = await Player.findOne({ nameKey: playerKey }).select('name nameKey').lean()
  const pool = player ? await Cardpool.findOne({ playerNameKey: player.nameKey }).select('cards').lean() : null
  const key = cardNameKey(cardName)
  const copy = normalizeStoredCards(pool?.cards).find((card) => card.foil && cardNameKey(card.name) === key)
  if (!player || !copy) {
    throw createError({ statusCode: 404, statusMessage: `${playerName} has no foil ${cardName} any more` })
  }

  const requestedAt = new Date()
  // The notifications plugin pushes it to the player's open sockets.
  await Notification.create({
    recipientKey: player.nameKey,
    sourceEventId: foilProofNoticeId(copy.name, requestedAt),
    type: 'foil.proof-requested',
    title: `Show your foil ${copy.name}`,
    message: `${session.user} asks you to show your foil ${copy.name} in person. Foil is only allowed for cards you own in foil. Take the foil mark off if you don't.`,
    players: [session.user],
    createdAt: requestedAt,
  })
  return { requestedAt: requestedAt.toISOString() }
})
