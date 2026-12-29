import { connectToDatabase } from '../../../../utils/mongoose'
import { getPlayerSession } from '../../../../utils/playerAuth'
import { loadImportList } from '../../../../utils/cardImport'
import { assertOwnCardpool, importCardsIntoCardpool } from '../../../../utils/cardpoolImport'
import { parseSourceChoice } from '../../../../utils/cardSources'

/**
 * Imports cards into the signed-in player's cardpool from an Archidekt or
 * Moxfield deck link, or a pasted list: every copy the list names, tagged with
 * where the cards came from (source). Maybeboard and sideboard cards are not
 * added. Importing a deck into a deck goes through decklists/external instead.
 */
export default defineEventHandler(async (event) => {
  const session = getPlayerSession(event)
  const playerName = decodeURIComponent(getRouterParam(event, 'playerName') ?? '').trim()
  assertOwnCardpool(session?.user, playerName)

  const body = await readBody<{ source?: unknown, from?: unknown }>(event)
  const source = typeof body?.source === 'string' ? body.source : ''
  const from = parseSourceChoice(body?.from)
  if (source.length > 100_000) {
    throw createError({ statusCode: 400, statusMessage: 'This list is too long' })
  }

  await connectToDatabase()
  const list = await loadImportList(source)
  const { added, initial, eventSet, banned } = await importCardsIntoCardpool(playerName, list.cards, from)

  return {
    ok: true,
    source: list.source,
    name: list.name,
    cards: list.cards.length,
    added,
    skippedMaybe: list.cards.filter((card) => card.board === 'maybe' || card.board === 'side').length,
    ...(initial ? { initial } : {}),
    ...(eventSet ? { eventSet } : {}),
    // Copies printed in a banned set: recognised, but not added.
    ...(banned ? { banned } : {}),
  }
})
