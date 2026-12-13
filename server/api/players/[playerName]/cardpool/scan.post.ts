import { connectToDatabase } from '../../../../utils/mongoose'
import { getPlayerSession } from '../../../../utils/playerAuth'
import { normalizePrinting } from '../../../../utils/cardpoolCards'
import { assertOwnCardpool, importCardsIntoCardpool } from '../../../../utils/cardpoolImport'
import type { ImportListCard } from '../../../../utils/cardImport'

const MAX_SCANNED_CARDS = 500

/**
 * Adds the cards the player scanned with the camera and confirmed: one entry per
 * physical card. Like the list import, a card is added only as often as the player
 * owns fewer copies than they scanned, so scanning a collection twice adds nothing.
 * With commanderName (scanning while building a deck) the cards go into that deck too.
 */
export default defineEventHandler(async (event) => {
  const session = getPlayerSession(event)
  const playerName = decodeURIComponent(getRouterParam(event, 'playerName') ?? '').trim()
  assertOwnCardpool(session?.user, playerName)

  const body = await readBody<{ cards?: unknown, commanderName?: unknown }>(event)
  const commanderName = typeof body?.commanderName === 'string' ? body.commanderName.trim() : ''
  const scanned = Array.isArray(body?.cards) ? body.cards : []
  if (!scanned.length) {
    throw createError({ statusCode: 400, statusMessage: 'No cards were scanned' })
  }
  if (scanned.length > MAX_SCANNED_CARDS) {
    throw createError({ statusCode: 400, statusMessage: `Add at most ${MAX_SCANNED_CARDS} cards at once` })
  }

  const cards: ImportListCard[] = scanned.flatMap((card: any) => {
    const name = typeof card?.name === 'string' ? card.name.trim() : ''
    if (!name || name.length > 200) return []
    const printing = normalizePrinting(card?.printing ?? {})
    return [{ name, quantity: 1, board: 'main' as const, ...(printing ? { printing } : {}) }]
  })
  if (!cards.length) {
    throw createError({ statusCode: 400, statusMessage: 'No cards were scanned' })
  }

  await connectToDatabase()
  const { added, deck } = await importCardsIntoCardpool(playerName, cards, commanderName)
  return { ok: true, cards: cards.length, added, deck }
})
