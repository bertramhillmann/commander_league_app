import { connectToDatabase } from '../utils/mongoose'
import { Decklist } from '../models/Decklist'
import { Cardpool } from '../models/Cardpool'
import { countCardpoolCopies, deckCardsFromArchidekt, decklistIdentity, formatDeckLink } from '../utils/decklists'
import { fetchArchidektDeck } from '../utils/archidekt'
import { ensurePlayerExists } from '../utils/playerData'
import { ensureCardsInPool } from '../utils/cardpoolCards'
import { getPlayerSession } from '../utils/playerAuth'
import { extractArchidektDeckId } from '~/utils/archidekt'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'

type DeckLinkBody = {
  playerName?: string
  commanderName?: string
  archidektUrl?: string
}

export default defineEventHandler(async (event) => {
  const session = getPlayerSession(event)
  if (!session) {
    throw createError({ statusCode: 401, statusMessage: 'Authentication required' })
  }

  const body = await readBody<DeckLinkBody>(event)
  const playerName = (body.playerName ?? '').trim()
  const commanderName = (body.commanderName ?? '').trim()
  const archidektUrl = (body.archidektUrl ?? '').trim()
  const playerNameKey = normalizeDeckIdentityKey(playerName)

  if (!playerName || !commanderName) {
    throw createError({ statusCode: 400, statusMessage: 'playerName and commanderName are required' })
  }

  if (normalizeDeckIdentityKey(session.user) !== playerNameKey) {
    throw createError({ statusCode: 403, statusMessage: 'You can only edit your own commander decks' })
  }

  await connectToDatabase()
  const player = await ensurePlayerExists(playerName)
  const identity = decklistIdentity(player, commanderName)

  if (!archidektUrl) {
    await Decklist.updateOne(identity, { $set: { archidektUrl: '', archidektDeckId: '' } })
    await Decklist.deleteOne({
      ...identity,
      archidektDeckId: '',
      selectedTitle: { $in: ['', null] },
      'gameChangerSlots.0': { $exists: false },
      'cards.0': { $exists: false },
      retired: { $ne: true },
    })

    return { ok: true, deleted: true }
  }

  const archidektDeckId = extractArchidektDeckId(archidektUrl)
  if (!archidektDeckId) {
    throw createError({ statusCode: 400, statusMessage: 'Please enter a valid Archidekt deck URL' })
  }

  const normalizedUrl = `https://archidekt.com/decks/${archidektDeckId}`
  const deck = await fetchArchidektDeck(archidektDeckId).catch((error: any) => {
    throw createError({
      statusCode: error?.response?.status ?? 502,
      statusMessage: 'Failed to load deck from Archidekt',
    })
  })

  await ensureCardsInPool(playerName, deck.cards.map((card) => card.name))

  const link = await Decklist.findOneAndUpdate(
    identity,
    {
      $set: { playerName: player.name, commanderName, archidektUrl: normalizedUrl, archidektDeckId },
    },
    { upsert: true, new: true },
  ).lean()

  // A deck without cards yet starts from its Archidekt list; existing selections stay.
  if (!link?.cards?.length) {
    const pool = await Cardpool.findOne({ playerNameKey: player.nameKey }).select('cards').lean()
    const { cards, commander } = deckCardsFromArchidekt(deck.cards, countCardpoolCopies(pool?.cards ?? []))
    if (cards.length) await Decklist.updateOne(identity, { $set: { cards, ...(commander ? { commander } : {}) } })
  }

  return { ok: true, link: formatDeckLink(link) }
})
