import { connectToDatabase } from '../../../../utils/mongoose'
import { getPlayerSession } from '../../../../utils/playerAuth'
import { loadImportList } from '../../../../utils/cardImport'
import { assertOwnCardpool, importCardsIntoCardpool } from '../../../../utils/cardpoolImport'

/**
 * Imports cards into the signed-in player's cardpool from an Archidekt or
 * Moxfield deck link, or a pasted list. With commanderName, the cards also go
 * into that deck (cards already in it stay). Maybeboard cards are not added to
 * the cardpool; a deck only takes them onto its Maybeboard when they are owned.
 */
export default defineEventHandler(async (event) => {
  const session = getPlayerSession(event)
  const playerName = decodeURIComponent(getRouterParam(event, 'playerName') ?? '').trim()
  assertOwnCardpool(session?.user, playerName)

  const body = await readBody<{ source?: unknown, commanderName?: unknown }>(event)
  const source = typeof body?.source === 'string' ? body.source : ''
  const commanderName = typeof body?.commanderName === 'string' ? body.commanderName.trim() : ''
  if (source.length > 100_000) {
    throw createError({ statusCode: 400, statusMessage: 'This list is too long' })
  }

  await connectToDatabase()
  const list = await loadImportList(source)
  const { added, deck } = await importCardsIntoCardpool(playerName, list.cards, commanderName)

  return {
    ok: true,
    source: list.source,
    name: list.name,
    cards: list.cards.length,
    added,
    skippedMaybe: list.cards.filter((card) => card.board === 'maybe').length,
    deck,
  }
})
