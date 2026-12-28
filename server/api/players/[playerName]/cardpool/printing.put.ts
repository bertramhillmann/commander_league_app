import { connectToDatabase } from '../../../../utils/mongoose'
import { getPlayerSession } from '../../../../utils/playerAuth'
import { resolveCatalogCards } from '../../../../utils/cardCatalog'
import { setCardpoolPrinting } from '../../../../utils/cardpoolCards'
import { cardNameKey, type CardPrinting } from '~/utils/cardpool'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'

const SCRYFALL_ID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i

// Switches the printing of a card in the signed-in player's own cardpool (all copies).
export default defineEventHandler(async (event) => {
  const session = getPlayerSession(event)
  if (!session) {
    throw createError({ statusCode: 401, statusMessage: 'Authentication required' })
  }

  const playerName = decodeURIComponent(getRouterParam(event, 'playerName') ?? '').trim()
  if (!playerName || normalizeDeckIdentityKey(session.user) !== normalizeDeckIdentityKey(playerName)) {
    throw createError({ statusCode: 403, statusMessage: 'You can only change your own cardpool' })
  }

  const body = await readBody<{ cardName?: unknown, printingId?: unknown }>(event)
  const cardName = typeof body?.cardName === 'string' ? body.cardName.trim() : ''
  const printingId = typeof body?.printingId === 'string' ? body.printingId.trim() : ''
  if (!cardName || cardName.length > 200 || !SCRYFALL_ID.test(printingId)) {
    throw createError({ statusCode: 400, statusMessage: 'cardName and a Scryfall printingId are required' })
  }

  await connectToDatabase()

  // The printing must really be one of this card's.
  const { cards } = await resolveCatalogCards([{ name: cardName, id: printingId }], true)
  const card = cards[0] as { id: string, name: string, set: string, collector_number?: string, card_faces?: Array<{ name: string }> } | null
  const names = card ? [card.name, ...card.name.split(' // '), ...(card.card_faces ?? []).map((face) => face.name)].map(cardNameKey) : []
  if (!card || !names.includes(cardNameKey(cardName))) {
    throw createError({ statusCode: 404, statusMessage: 'That printing does not belong to this card' })
  }

  const printing: CardPrinting = {
    id: card.id.toLowerCase(),
    set: card.set.toLowerCase(),
    ...(card.collector_number ? { collectorNumber: card.collector_number } : {}),
  }
  const changed = await setCardpoolPrinting(playerName, cardName, printing)
  if (!changed) {
    throw createError({ statusCode: 404, statusMessage: 'This card is not in your cardpool' })
  }

  return { ok: true, printing, copies: changed }
})
