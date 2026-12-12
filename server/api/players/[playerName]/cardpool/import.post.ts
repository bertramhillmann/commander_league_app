import { connectToDatabase } from '../../../../utils/mongoose'
import { Cardpool } from '../../../../models/Cardpool'
import { Decklist } from '../../../../models/Decklist'
import { ensurePlayerExists } from '../../../../utils/playerData'
import { getPlayerSession } from '../../../../utils/playerAuth'
import { addImportedCards, pinCardpoolPrintings } from '../../../../utils/cardpoolCards'
import { loadImportList } from '../../../../utils/cardImport'
import {
  countCardpoolCopies,
  decklistIdentity,
  formatCardpoolDeck,
  sanitizeDeckCards,
  sanitizeDeckCommander,
} from '../../../../utils/decklists'
import {
  cardNameKey,
  deckCardQuantity,
  isBasicLand,
  isFreeBasicLand,
  MAYBEBOARD_GROUP,
  normalizeDeckGroups,
} from '~/utils/cardpool'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'

/**
 * Imports cards into the signed-in player's cardpool from an Archidekt or
 * Moxfield deck link, or a pasted list. With commanderName, the cards also go
 * into that deck (cards already in it stay). Maybeboard cards are not added to
 * the cardpool; a deck only takes them onto its Maybeboard when they are owned.
 */
export default defineEventHandler(async (event) => {
  const session = getPlayerSession(event)
  if (!session) {
    throw createError({ statusCode: 401, statusMessage: 'Authentication required' })
  }

  const playerName = decodeURIComponent(getRouterParam(event, 'playerName') ?? '').trim()
  if (!playerName || normalizeDeckIdentityKey(session.user) !== normalizeDeckIdentityKey(playerName)) {
    throw createError({ statusCode: 403, statusMessage: 'You can only import into your own cardpool' })
  }

  const body = await readBody<{ source?: unknown, commanderName?: unknown }>(event)
  const source = typeof body?.source === 'string' ? body.source : ''
  const commanderName = typeof body?.commanderName === 'string' ? body.commanderName.trim() : ''
  if (source.length > 100_000) {
    throw createError({ statusCode: 400, statusMessage: 'This list is too long' })
  }

  await connectToDatabase()
  const player = await ensurePlayerExists(playerName)
  const list = await loadImportList(source)

  // Basic lands are in every cardpool already.
  const owned = list.cards.filter((card) => card.board !== 'maybe' && !isFreeBasicLand(card.name))
  const added = await addImportedCards(player.name, owned)
  await pinCardpoolPrintings(player).catch((error) => console.warn('[Cardpool] Could not pin printings', error?.message))

  let deck = null
  if (commanderName) {
    const identity = decklistIdentity(player, commanderName)
    const [existing, pool] = await Promise.all([
      Decklist.findOne(identity).select('cards groups commander').lean(),
      Cardpool.findOne({ playerNameKey: player.nameKey }).select('cards').lean(),
    ])
    const groups = normalizeDeckGroups(existing?.groups)
    const cards = (existing?.cards ?? []).map((card) => ({ name: card.name, group: card.group ?? '', quantity: card.quantity ?? 1 }))
    for (const card of list.cards) {
      if (card.board === 'side') continue
      const maybe = card.board === 'maybe'
      const inDeck = cards.find((entry) => cardNameKey(entry.name) === cardNameKey(card.name))
      if (!inDeck) {
        cards.push({ name: card.name, group: maybe ? MAYBEBOARD_GROUP : '', quantity: card.quantity })
        continue
      }
      if (!maybe && inDeck.group === MAYBEBOARD_GROUP) inDeck.group = ''
      if (!maybe && isBasicLand(card.name)) {
        inDeck.quantity = deckCardQuantity({ name: card.name, quantity: Math.max(inDeck.quantity, card.quantity) })
      }
    }
    const poolCopies = countCardpoolCopies(pool?.cards ?? [])
    const commanders = list.cards.filter((card) => card.board === 'commander')
    const commander = existing?.commander
      || (commanders.length ? sanitizeDeckCommander(commanders.map((card) => card.name).join(' & '), poolCopies) : '')

    const saved = await Decklist.findOneAndUpdate(
      identity,
      {
        $set: { cards: sanitizeDeckCards(cards, poolCopies, groups), groups, commander },
        $setOnInsert: { playerName: player.name, commanderName },
      },
      { upsert: true, new: true },
    ).lean()
    deck = formatCardpoolDeck(saved!)
  }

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
