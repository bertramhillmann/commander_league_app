import { connectToDatabase } from '../../../../utils/mongoose'
import { Decklist } from '../../../../models/Decklist'
import { Player } from '../../../../models/Player'
import { getPlayerSession } from '../../../../utils/playerAuth'
import { cardCatalogDatabase, resolveCatalogCards } from '../../../../utils/cardCatalog'
import { requestCards } from '../../../../utils/scryfallCatalog.mjs'
import { catalogPrinting, loadCardpoolCards, mutateCardpool } from '../../../../utils/cardpoolCards'
import { ensurePlayerExists } from '../../../../utils/playerData'
import { cardNameKey, isFreeBasicLand, type CardPrinting } from '~/utils/cardpool'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'

type CatalogCard = { id: string, name: string, set: string, set_name?: string, layout?: string, collector_number?: string }

const isArtSeries = (card: CatalogCard) => card.layout === 'art_series' || /\bart series\b/i.test(card.set_name ?? '')

/**
 * Fixes the name of a card in the signed-in player's cardpool that Scryfall
 * cannot find (usually a typo; a card Scryfall matches is refused): every copy,
 * the decks playing it and the loosters it came from take the new name, and the
 * card data is fetched anew.
 */
export default defineEventHandler(async (event) => {
  const session = getPlayerSession(event)
  if (!session) {
    throw createError({ statusCode: 401, statusMessage: 'Authentication required' })
  }

  const playerName = decodeURIComponent(getRouterParam(event, 'playerName') ?? '').trim()
  if (!playerName || normalizeDeckIdentityKey(session.user) !== normalizeDeckIdentityKey(playerName)) {
    throw createError({ statusCode: 403, statusMessage: 'You can only change your own cardpool' })
  }

  const body = await readBody<{ from?: unknown, to?: unknown }>(event)
  const from = typeof body?.from === 'string' ? body.from.trim() : ''
  const to = typeof body?.to === 'string' ? body.to.trim() : ''
  if (!from || !to || from.length > 200 || to.length > 200) {
    throw createError({ statusCode: 400, statusMessage: 'The old and the new card name are required' })
  }
  if (isFreeBasicLand(to)) {
    throw createError({ statusCode: 400, statusMessage: 'Basic lands are in every cardpool already' })
  }

  await connectToDatabase()
  const player = await ensurePlayerExists(playerName)
  const fromKey = cardNameKey(from)
  const copies = (await loadCardpoolCards(player.nameKey)).filter((card) => cardNameKey(card.name) === fromKey)
  if (!copies.length) {
    throw createError({ statusCode: 404, statusMessage: 'This card is not in your cardpool' })
  }

  // Only names Scryfall does not know can be fixed: a card it matches is that card.
  const current = await resolveCatalogCards([{ name: from }], true)
  if (current.cards[0]) {
    throw createError({ statusCode: 400, statusMessage: `${from} matches a card on Scryfall, so its name can't be changed` })
  }
  if (current.pending[0]) {
    throw createError({ statusCode: 503, statusMessage: 'Scryfall is still looking this card up. Try again in a moment.' })
  }

  // The new name must be a real card. Interactive: wait a moment for the catalog.
  const { cards } = await resolveCatalogCards([{ name: to }], true)
  const card = cards[0] as CatalogCard | null
  if (!card) {
    throw createError({ statusCode: 404, statusMessage: `Scryfall knows no card named “${to}”` })
  }
  const newName = card.name.includes(' // ') && card.name.split(' // ').every((face) => cardNameKey(face) === cardNameKey(card.name.split(' // ')[0]!))
    ? card.name.split(' // ')[0]!
    : card.name
  const newKey = cardNameKey(newName)

  // Keep the set the copies were in, if the card was printed there.
  const set = copies.find((copy) => copy.printing?.set)?.printing?.set
  let printing: CardPrinting | undefined = isArtSeries(card) ? undefined : catalogPrinting(card)
  if (set) {
    const [inSet] = (await requestCards(await cardCatalogDatabase(), [{ name: newName, setCode: set }])).cards as Array<CatalogCard | null>
    if (inSet && !isArtSeries(inSet)) printing = catalogPrinting(inSet)
  }

  await mutateCardpool(player, (current) => {
    let changed = false
    const next = current.map((entry) => {
      if (cardNameKey(entry.name) !== fromKey) return entry
      changed = true
      const { printing: _old, ...rest } = entry
      return { ...rest, name: newName, ...(printing ? { printing } : {}) }
    })
    return changed ? next : null
  })

  // Decks: the card keeps its place; a deck that has the new card already keeps that one.
  const decks = await Decklist.find({ playerNameKey: player.nameKey }).select('cards commander').lean()
  for (const deck of decks) {
    const holds = (deck.cards ?? []).some((entry) => cardNameKey(entry.name) === fromKey)
    const leads = cardNameKey(deck.commander ?? '') === fromKey
    if (!holds && !leads) continue
    const hasNew = (deck.cards ?? []).some((entry) => cardNameKey(entry.name) === newKey)
    const deckCards = (deck.cards ?? []).flatMap((entry) => {
      if (cardNameKey(entry.name) !== fromKey) return [entry]
      return hasNew ? [] : [{ ...entry, name: newName }]
    })
    await Decklist.updateOne({ _id: deck._id }, { $set: { cards: deckCards, ...(leads ? { commander: newName } : {}) } })
  }

  // Loosters the copies came from: editing one later must not bring the typo back.
  const purchaseIds = [...new Set(copies.map((copy) => copy.purchaseId).filter((id): id is string => Boolean(id)))]
  if (purchaseIds.length) {
    const record = await Player.findOne({ nameKey: player.nameKey })
    if (record) {
      for (const purchase of record.purchases) {
        if (!purchaseIds.includes(String((purchase as unknown as { _id: unknown })._id))) continue
        purchase.cards = purchase.cards.map((name) => (cardNameKey(name) === fromKey ? newName : name))
        for (const entry of purchase.cardPrintings ?? []) {
          if (cardNameKey(entry.name) === fromKey) entry.name = newName
        }
      }
      record.markModified('purchases')
      await record.save()
    }
  }

  return { ok: true, name: newName, printing, copies: copies.length }
})
