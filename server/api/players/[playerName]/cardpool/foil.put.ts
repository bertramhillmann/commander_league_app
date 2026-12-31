import { connectToDatabase } from '../../../../utils/mongoose'
import { getPlayerSession } from '../../../../utils/playerAuth'
import { assertOwnCardpool } from '../../../../utils/cardpoolImport'
import { mutateCardpool } from '../../../../utils/cardpoolCards'
import { ensurePlayerExists } from '../../../../utils/playerData'
import { cardNameKey } from '~/utils/cardpool'

/**
 * The signed-in player marks one copy of a card in their own cardpool as foil
 * ({ cardName, foil: true }) or takes the mark off one foil copy ({ foil: false }).
 * Answers with the card's copies and how many of them are foil now.
 */
export default defineEventHandler(async (event) => {
  const session = getPlayerSession(event)
  const playerName = decodeURIComponent(getRouterParam(event, 'playerName') ?? '').trim()
  assertOwnCardpool(session?.user, playerName)

  const body = await readBody<{ cardName?: unknown, foil?: unknown }>(event)
  const cardName = typeof body?.cardName === 'string' ? body.cardName.trim() : ''
  if (!cardName || cardName.length > 200 || typeof body?.foil !== 'boolean') {
    throw createError({ statusCode: 400, statusMessage: 'cardName and foil (true or false) are required' })
  }
  const foil = body.foil

  await connectToDatabase()
  const player = await ensurePlayerExists(playerName)

  const key = cardNameKey(cardName)
  let result: { cardName: string, quantity: number, foil: number } | null = null
  await mutateCardpool(player, (cards) => {
    const copies = cards.filter((card) => cardNameKey(card.name) === key)
    if (!copies.length) {
      throw createError({ statusCode: 404, statusMessage: 'This card is not in your cardpool' })
    }
    // Newest copy first, like a removal; foil off takes the mark from a foil copy.
    const target = [...copies].reverse().find((card) => Boolean(card.foil) !== foil)
    if (!target) {
      throw createError({ statusCode: 404, statusMessage: foil ? 'All your copies are foil already' : 'None of your copies is foil' })
    }
    const next = cards.map((card) => {
      if (card !== target) return card
      const { foil: _foil, foilAt: _foilAt, ...rest } = card
      return foil ? { ...rest, foil: true, foilAt: new Date() } : rest
    })
    result = {
      cardName: target.name,
      quantity: copies.length,
      foil: copies.filter((card) => card.foil).length + (foil ? 1 : -1),
    }
    return next
  })

  return result!
})
