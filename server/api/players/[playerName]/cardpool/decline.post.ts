import { connectToDatabase } from '../../../../utils/mongoose'
import { Player } from '../../../../models/Player'
import { getPlayerSession, isAdminUser } from '../../../../utils/playerAuth'
import { buildPlayerLookup } from '../../../../utils/playerData'
import { removeCardsCopies } from '../../../../utils/cardpoolRemoval'
import { notifyIrregularReview, readReviewCardNames, recordIrregularReview } from '../../../../utils/adminLog'

/**
 * An admin declines a player's irregular cards: every irregular copy of them
 * leaves the player's cardpool (confirmed copies stay). When no copy of a card
 * is left, it leaves the player's decks too. The body names one card
 * (`cardName`) or several at once (`cardNames`); cards with no irregular copy
 * left are skipped. The admin log shows the decision, and the player is told
 * in one notification.
 */
export default defineEventHandler(async (event) => {
  const session = getPlayerSession(event)
  if (!session || !isAdminUser(useRuntimeConfig().admins, session.user)) {
    throw createError({ statusCode: 403, statusMessage: 'Only admins can decline irregular cards' })
  }

  const playerName = decodeURIComponent(getRouterParam(event, 'playerName') ?? '').trim()
  if (!playerName) throw createError({ statusCode: 400, statusMessage: 'playerName is required' })
  const cardNames = readReviewCardNames(await readBody(event))

  await connectToDatabase()
  const player = await Player.findOne(buildPlayerLookup(playerName).query).select('name nameKey').lean()
  if (!player) throw createError({ statusCode: 404, statusMessage: 'Player not found' })

  const result = await removeCardsCopies(player, cardNames, (copies) => copies.filter((card) => card.irregular))
  const declined = result.cards.filter((card) => card.removed)
  if (!declined.length) {
    throw createError({
      statusCode: 400,
      statusMessage: cardNames.length === 1 ? `${cardNames[0]} has no irregular copies` : 'None of these cards has irregular copies left',
    })
  }

  const cards = declined.map((card) => ({ name: card.name, copies: card.removed }))
  const skipped = result.cards.filter((card) => !card.removed).map((card) => card.name)
  await recordIrregularReview(player.name, cards.map((card) => card.name), 'declined', session.user)
  await notifyIrregularReview(player.name, cards, 'declined', session.user, { decks: result.decks })
  return {
    ok: true,
    // One card: the shape this endpoint always returned.
    ...(cardNames.length === 1 ? { name: declined[0]!.name, removed: declined[0]!.removed, remaining: declined[0]!.remaining } : {}),
    removed: cards.reduce((sum, card) => sum + card.copies, 0),
    cards,
    skipped,
    decks: result.decks,
  }
})
