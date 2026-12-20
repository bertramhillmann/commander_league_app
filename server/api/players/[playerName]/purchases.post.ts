import mongoose from 'mongoose'
import { connectToDatabase } from '../../../utils/mongoose'
import { Player } from '../../../models/Player'
import { ensurePlayerExists } from '../../../utils/playerData'
import { addShopCard, loadCardpoolCards, loosterCardPrinting, syncPurchaseCards } from '../../../utils/cardpoolCards'
import { getPlayerSession, isAdminUser } from '../../../utils/playerAuth'
import { flattenPlayerPurchases, normalizeCardPrintings, normalizeEuroPrice, parseCardListInput, parsePurchaseDate } from '../../../utils/purchases'
import { normalizeCardNames } from '../../../utils/playerData'
import { Settings } from '../../../models/Settings'
import { getReleasedShopCard, storedShopCards } from '../../../utils/shopCards'
import { assertNotDraftLocked, assertStandardSet } from '../../../utils/standardSetRestriction'
import { draftLockedSets, normalizeLeagueEvents } from '~/utils/leagueEvents'
import { resolveLoosterCost } from '../../../utils/loosterCost'
import { formatPlayerName } from '~/utils/playerNames'
import { getShopItemByType, getStartedSeasonCount, isShopReleased, shopReleaseMoment } from '~/utils/shopOptions'

type PurchaseBody = {
  name?: string
  type?: string
  cost?: number
  set?: string
  set_name?: string
  cards?: string[] | string
  cardPrintings?: unknown
  date?: string
  priceEuro?: number
}

export default defineEventHandler(async (event) => {
  const session = getPlayerSession(event)
  if (!session) {
    throw createError({ statusCode: 401, statusMessage: 'Authentication required' })
  }

  const config = useRuntimeConfig()
  const playerName = formatPlayerName(getRouterParam(event, 'playerName') ?? '')
  const body = await readBody<PurchaseBody>(event)

  if (!playerName) {
    throw createError({ statusCode: 400, statusMessage: 'playerName is required' })
  }

  const isOwner = formatPlayerName(session.user).toLowerCase() === playerName.toLowerCase()
  const isAdmin = isAdminUser(config.admins, session.user)
  if (!isOwner && !isAdmin) {
    throw createError({ statusCode: 403, statusMessage: 'You can only add purchases to your own player record' })
  }

  const type = (body.type ?? 'looster').trim() || 'looster'
  const set = (body.set ?? '').trim()
  const setName = (body.set_name ?? '').trim()
  const purchaseDate = parsePurchaseDate(body.date)
  const priceEuro = normalizeEuroPrice(body.priceEuro)

  await connectToDatabase()
  await ensurePlayerExists(playerName)
  const settingsDoc = await Settings.findOne({ key: 'league' }).lean()
  const loosterCost = await resolveLoosterCost(settingsDoc?.shop)
  const shopItem = getShopItemByType(type, settingsDoc, loosterCost) 
    ?? getReleasedShopCard(storedShopCards(settingsDoc), type, getStartedSeasonCount(settingsDoc))

  if (!shopItem) {
    throw createError({ statusCode: 400, statusMessage: 'Unknown shop item.' })
  }

  // A single card is always the one its shop item names, whatever the client sent.
  const isShopCard = shopItem.category === 'card'
  const purchaseName = isShopCard ? shopItem.name : (body.name ?? 'Looster').trim() || 'Looster'

  if (!isShopReleased(shopItem.release, settingsDoc)) {
    throw createError({
      statusCode: 400,
      statusMessage: `${shopItem.name} is not available until ${shopReleaseMoment(shopItem.release)}.`,
    })
  }

  // With the shop setting on, a Looster has to name a set that was once Standard legal.
  if (shopItem.purchaseType === 'looster' && settingsDoc?.shop?.standardSetsOnly === true) {
    assertStandardSet(set, 'Looster')
  }

  // A new set opens with the league's draft of it, not with its release: no Loosters of it before.
  if (shopItem.purchaseType === 'looster') {
    assertNotDraftLocked(set, draftLockedSets(normalizeLeagueEvents(settingsDoc?.dates)))
  }

  // A Looster can be registered before its cards (or even its set) are known.
  // Card art is resolved asynchronously by the client and scoped to its set where possible.
  const cards = shopItem.purchaseType === 'looster'
    ? normalizeCardNames(parseCardListInput(body.cards))
    : isShopCard ? [shopItem.name] : []
  const cardPrintings = shopItem.purchaseType === 'looster'
    ? normalizeCardPrintings(body.cardPrintings, cards)
    : []

  const purchaseId = new mongoose.Types.ObjectId()
  // Everything but Loosters is bought once per player. The check is part of the
  // write, so two requests at the same time cannot both buy it.
  const once = shopItem.purchaseType !== 'looster'
  const saved = await Player.updateOne(
    { name: playerName, ...(once ? { 'purchases.type': { $ne: shopItem.purchaseType } } : {}) },
    {
      $push: {
        purchases: {
          _id: purchaseId,
          name: purchaseName,
          type,
          cost: shopItem.cost,
          set,
          set_name: setName,
          cards,
          cardPrintings,
          date: purchaseDate,
          priceEuro,
        },
      },
    },
  )

  if (once && saved.matchedCount === 0) {
    throw createError({ statusCode: 400, statusMessage: `${shopItem.name} has already been purchased.` })
  }

  // Bought cards go straight into the cardpool, each as a copy of its own.
  if (isShopCard) {
    await addShopCard(playerName, purchaseId.toString(), shopItem.name)
  } else if (cards.length > 0) {
    await syncPurchaseCards(playerName, purchaseId.toString(), cards, (name) => loosterCardPrinting(name, cardPrintings, set))
  }

  const player = await Player.findOne({ name: playerName }).lean()
  const cardpool = player?.nameKey ? await loadCardpoolCards(player.nameKey) : []
  return {
    ok: true,
    playerName,
    cardpool: cardpool.map((card) => card.name),
    purchases: flattenPlayerPurchases(playerName, player?.purchases ?? []),
  }
})
