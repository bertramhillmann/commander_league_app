import { enqueueCardNames } from '../../../../utils/cardCatalog'
import { connectToDatabase } from '../../../../utils/mongoose'
import { Cardpool } from '../../../../models/Cardpool'
import { Decklist } from '../../../../models/Decklist'
import { fetchArchidektDeck } from '../../../../utils/archidekt'
import { ensurePlayerExists } from '../../../../utils/playerData'
import { getPlayerSession } from '../../../../utils/playerAuth'
import {
  countCardpoolCopies,
  deckCardsFromArchidekt,
  decklistIdentity,
  formatCardpoolDeck,
} from '../../../../utils/decklists'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'

// Fills a deck with the cards of its linked Archidekt list (those in the cardpool).
// Replaces the deck's cards; groups and sort order stay.
export default defineEventHandler(async (event) => {
  const session = getPlayerSession(event)
  if (!session) {
    throw createError({ statusCode: 401, statusMessage: 'Authentication required' })
  }

  const playerName = decodeURIComponent(getRouterParam(event, 'playerName') ?? '').trim()
  const body = await readBody<{ commanderName?: string }>(event)
  const commanderName = String(body?.commanderName ?? '').trim()

  if (!playerName || !commanderName) {
    throw createError({ statusCode: 400, statusMessage: 'playerName and commanderName are required' })
  }

  if (normalizeDeckIdentityKey(session.user) !== normalizeDeckIdentityKey(playerName)) {
    throw createError({ statusCode: 403, statusMessage: 'You can only edit your own decks' })
  }

  await connectToDatabase()
  const player = await ensurePlayerExists(playerName)
  const identity = decklistIdentity(player, commanderName)
  const existing = await Decklist.findOne(identity).select('archidektDeckId').lean()
  if (!existing?.archidektDeckId) {
    throw createError({ statusCode: 400, statusMessage: 'This deck has no Archidekt link' })
  }

  const archidektDeck = await fetchArchidektDeck(existing.archidektDeckId).catch((error: any) => {
    throw createError({
      statusCode: error?.response?.status ?? 502,
      statusMessage: 'Failed to load deck from Archidekt',
    })
  })

  const pool = await Cardpool.findOne({ playerNameKey: player.nameKey }).select('cards').lean()
  const { cards, commander } = deckCardsFromArchidekt(archidektDeck.cards, countCardpoolCopies(pool?.cards ?? []))

  const deck = await Decklist.findOneAndUpdate(
    identity,
    { $set: { cards, ...(commander ? { commander } : {}) } },
    { new: true },
  ).lean()
  await enqueueCardNames(archidektDeck.cards.map(card => card.name))
    .catch(error => console.warn('[Card catalog] Could not queue imported deck cards', error.name))
  return { ok: true, deck: formatCardpoolDeck(deck!) }
})
