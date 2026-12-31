import type { ClientSession } from 'mongoose'
import { Cardpool } from '../models/Cardpool'
import { Player } from '../models/Player'
import { Wantlist } from '../models/Wantlist'
import { cardCatalogDatabase } from './cardCatalog'
import { setCardList } from './scryfallCatalog.mjs'
import { cardNameKey, isTradableCard } from '~/utils/cardpool'
import { isLoosterPending } from '~/utils/loosterWitness'
import { purchaseCategory } from '~/utils/shopOptions'
import { WANTED_SET_LOOSTERS, type WantableCards } from '~/utils/wantlist'

/** The cards on a player's wantlist, oldest first. */
export async function loadWantlistCards(playerNameKey: string) {
  const wantlist = await Wantlist.findOne({ playerNameKey }).select('cards').lean()
  return wantlist?.cards ?? []
}

/** Cards a player received (a trade, a paper trade) leave their wantlist. True if one was on it. */
export async function removeReceivedFromWantlist(playerNameKey: string, cardNames: string[], session?: ClientSession) {
  if (!cardNames.length) return false
  const result = await Wantlist.updateOne(
    { playerNameKey },
    { $pull: { cards: { nameKey: { $in: cardNames.map(cardNameKey) } } } },
    { session },
  )
  // Something left it: one of the cards was on their wantlist (DEMONIC TUTOR, server/utils/tradeUnlocks).
  return result.modifiedCount > 0
}

// ── Which cards can be wanted ────────────────────────────────────────────────

/** Codes of the sets one active player opened enough Loosters of. A Looster its witness has not confirmed does not count. */
async function openedSetCodes(): Promise<string[]> {
  const players = await Player.find({ dormant: { $ne: true }, [`purchases.${WANTED_SET_LOOSTERS - 1}`]: { $exists: true } })
    .select('purchases.type purchases.set purchases.witness')
    .lean()
  const codes = new Set<string>()
  for (const player of players) {
    const opened = new Map<string, number>()
    for (const purchase of player.purchases ?? []) {
      const code = purchase?.set?.trim().toLowerCase()
      if (!code || purchaseCategory(purchase.type) !== 'booster' || isLoosterPending(purchase)) continue
      const count = (opened.get(code) ?? 0) + 1
      opened.set(code, count)
      if (count >= WANTED_SET_LOOSTERS) codes.add(code)
    }
  }
  return [...codes].sort()
}

/** The opened sets with their cards. complete: false when one could not be loaded (Scryfall does not answer). */
async function loadOpenedSets(): Promise<{ sets: WantableCards['sets'], complete: boolean }> {
  const codes = await openedSetCodes()
  const db = await cardCatalogDatabase()
  const sets: WantableCards['sets'] = []
  let complete = true
  // One after the other: a set not asked for today is loaded from Scryfall.
  for (const code of codes) {
    const list = await setCardList(db, code).catch(() => null) as { name: string, names: string[] } | null
    if (list) sets.push({ name: list.name || code.toUpperCase(), cards: list.names.filter(isTradableCard) })
    else complete = false
  }
  return { sets, complete }
}

/** The cards in the other players' cardpools, each once. */
async function loadOwnedElsewhere(playerNameKey: string): Promise<string[]> {
  const owned = new Map<string, string>()
  // The raw collection, since older pools still hold plain names the schema would not cast.
  const pools = Cardpool.collection.find({ playerNameKey: { $ne: playerNameKey } }, { projection: { cards: 1 } })
  for await (const pool of pools) {
    for (const card of Array.isArray(pool.cards) ? pool.cards : []) {
      const name = typeof card === 'string' ? card : card?.name
      if (typeof name === 'string' && name && isTradableCard(name)) owned.set(cardNameKey(name), name)
    }
  }
  return [...owned.values()]
}

/** Every card this player can put on their wantlist. */
export async function loadWantableCards(playerNameKey: string): Promise<WantableCards> {
  const [owned, { sets }] = await Promise.all([loadOwnedElsewhere(playerNameKey), loadOpenedSets()])
  return { owned, sets }
}

/** The card called that among `cards`, as they spell it: by its whole name, else by one face's. */
function findCard(cards: string[], name: string) {
  const key = cardNameKey(name)
  return cards.find((card) => cardNameKey(card) === key)
    ?? cards.find((card) => card.split(' // ').some((face) => cardNameKey(face) === key))
}

/**
 * The card a player asked for, in its own spelling: one another player owns, else one of a
 * set someone opened enough Loosters of (then with the set's name). Throws when it is neither.
 */
export async function findWantableCard(cardName: string, playerNameKey: string): Promise<{ name: string, set?: string }> {
  const owned = findCard(await loadOwnedElsewhere(playerNameKey), cardName)
  if (owned) return { name: owned }

  const { sets, complete } = await loadOpenedSets()
  for (const set of sets) {
    const name = findCard(set.cards, cardName)
    if (name) return { name, set: set.name }
  }
  throw complete
    ? createError({ statusCode: 404, statusMessage: `No other player owns ${cardName}, and it is in no set a player opened ${WANTED_SET_LOOSTERS} Loosters of` })
    : createError({ statusCode: 503, statusMessage: 'The cards of the opened sets could not be loaded. Try again in a minute.' })
}
