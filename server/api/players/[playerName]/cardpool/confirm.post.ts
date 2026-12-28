import { connectToDatabase } from '../../../../utils/mongoose'
import { Player } from '../../../../models/Player'
import { getPlayerSession, isAdminUser } from '../../../../utils/playerAuth'
import { buildPlayerLookup } from '../../../../utils/playerData'
import { mutateCardpool } from '../../../../utils/cardpoolCards'
import { notifyIrregularReview, readReviewCardNames, recordIrregularReview } from '../../../../utils/adminLog'
import { cardNameKey } from '~/utils/cardpool'

/**
 * An admin confirms the legality of a player's irregular cards: every irregular
 * copy of them becomes a regular cardpool card that decks may play. The body
 * names one card (`cardName`) or several at once (`cardNames`); cards with no
 * irregular copy left are skipped. The admin log shows the decision, and the
 * player is told in one notification.
 */
export default defineEventHandler(async (event) => {
  const session = getPlayerSession(event)
  if (!session || !isAdminUser(useRuntimeConfig().admins, session.user)) {
    throw createError({ statusCode: 403, statusMessage: 'Only admins can confirm irregular cards' })
  }

  const playerName = decodeURIComponent(getRouterParam(event, 'playerName') ?? '').trim()
  if (!playerName) throw createError({ statusCode: 400, statusMessage: 'playerName is required' })
  const cardNames = readReviewCardNames(await readBody(event))

  await connectToDatabase()
  const player = await Player.findOne(buildPlayerLookup(playerName).query).select('name nameKey').lean()
  if (!player) throw createError({ statusCode: 404, statusMessage: 'Player not found' })

  const wanted = new Set(cardNames.map(cardNameKey))
  let confirmed = new Map<string, { name: string, copies: number }>()
  await mutateCardpool(player, (cards) => {
    confirmed = new Map()
    const next = cards.map((card) => {
      const key = cardNameKey(card.name)
      if (!card.irregular || !wanted.has(key)) return card
      const entry = confirmed.get(key)
      if (entry) entry.copies++
      else confirmed.set(key, { name: card.name, copies: 1 })
      const { irregular: _irregular, ...rest } = card
      return rest
    })
    return confirmed.size ? next : null
  })
  if (!confirmed.size) {
    throw createError({
      statusCode: 400,
      statusMessage: cardNames.length === 1 ? `${cardNames[0]} has no irregular copies` : 'None of these cards has irregular copies left',
    })
  }

  const cards = [...confirmed.values()]
  const skipped = cardNames.filter((name) => !confirmed.has(cardNameKey(name)))
  await recordIrregularReview(player.name, cards.map((card) => card.name), 'confirmed', session.user)
  await notifyIrregularReview(player.name, cards, 'confirmed', session.user)
  return { ok: true, confirmed: cards.reduce((sum, card) => sum + card.copies, 0), cards, skipped }
})
