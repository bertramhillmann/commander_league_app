import { Decklist } from '../models/Decklist'
import { Player } from '../models/Player'
import { Settings } from '../models/Settings'
import { decklistIdentity, loadCardpoolWithDecks, type CardpoolCopies } from './decklists'
import { connectToDatabase } from './mongoose'
import { cardCatalogDatabase, resolveCatalogCards } from './cardCatalog'
import { findCardLoyalty } from './scryfallCatalog.mjs'
import {
  cardNameKey, deckCardQuantity, deckCommanderName, deckRuleData, isCommanderCard, MAYBEBOARD_GROUP, validateDeck,
  type CardpoolDeck, type DeckCard, type DeckCardData,
} from '../../utils/cardpool'
import { normalizeDeckIdentityKey } from '../../utils/deckLinks'
import { deckSlotCapacity } from '../../utils/shopOptions'
import type { ScryfallCard } from '../../services/scryfallService'
import type { PodPick } from '../../utils/play'
import type { ImportedCard } from './playTable'

type PlayerDecks = { copies: Map<string, CardpoolCopies>, decks: CardpoolDeck[], slots: number }
type RuleData = ReturnType<typeof deckRuleData>

// Each player's cardpool, decks and game changer / combo slots.
async function loadPlayerDecks(playerNameKeys: string[]) {
  const keys = [...new Set(playerNameKeys)]
  const [pools, players, settingsDoc] = await Promise.all([
    Promise.all(keys.map(key => loadCardpoolWithDecks(key))),
    Player.find({ nameKey: { $in: keys } }).select('nameKey purchases.type').lean(),
    Settings.findOne({ key: 'league' }).select('standings').lean(),
  ])
  const purchases = new Map(players.map(player => [player.nameKey, player.purchases]))
  return new Map<string, PlayerDecks>(keys.map((key, index) => [key, {
    copies: new Map(pools[index]!.copies.map(card => [cardNameKey(card.name), card])),
    decks: pools[index]!.decks,
    slots: deckSlotCapacity(purchases.get(key), settingsDoc),
  }]))
}

// Type line, colour identity and pairing of every card the decks play, from the catalog.
async function loadRuleData(decks: CardpoolDeck[]) {
  const names = new Map<string, string>()
  for (const deck of decks) for (const card of deck.cards) names.set(cardNameKey(card.name), card.name)
  const keys = [...names.keys()]
  const catalog = await resolveCatalogCards(keys.map(key => ({ name: names.get(key)! })))
  const rules = new Map<string, RuleData>()
  keys.forEach((key, index) => {
    const card = catalog.cards[index] as ScryfallCard | null | undefined
    if (card) rules.set(key, deckRuleData(card))
  })
  return rules
}

/**
 * Why a deck cannot be played, or undefined when it can: the Cardpool's own
 * rules (validateDeck, the "Faulty" badge there), checked with the same data.
 * Cards still missing from the catalog get the benefit of the doubt, as there.
 */
function deckCardData(deck: CardpoolDeck, player: PlayerDecks, rules: Map<string, RuleData>) {
  const cardData = new Map<string, DeckCardData>()
  for (const card of deck.cards) {
    const key = cardNameKey(card.name)
    const copy = player.copies.get(key)
    const rule = rules.get(key)
    cardData.set(key, {
      typeLine: rule?.typeLine, colorIdentity: rule?.colorIdentity, canBeCommander: rule?.canBeCommander, pairing: rule?.pairing,
      quantity: copy?.quantity ?? 0, irregular: copy?.irregular, unlimited: copy?.unlimited, gameChanger: copy?.gameChanger,
      banned: copy?.banned,
      comboPartners: copy?.comboPartners,
    })
  }
  return cardData
}

function deckFault(deck: CardpoolDeck, player: PlayerDecks, rules: Map<string, RuleData>) {
  const cardData = deckCardData(deck, player, rules)
  const lost = deck.cards.find(card => card.group !== MAYBEBOARD_GROUP && !player.copies.has(cardNameKey(card.name)))
  if (lost) return `${lost.name} is no longer in the cardpool`
  const validation = validateDeck(deck, cardData, player.slots)
  return validation.valid ? undefined : validation.issues[0]
}

// Decks that can go to a table: active, built, and not faulty.
export async function listPlayDecks() {
  await connectToDatabase()
  const stored = await Decklist.find({ retired: { $ne: true }, 'cards.0': { $exists: true } })
    .select('playerName playerNameKey')
    .lean()
  const names = new Map(stored.map(deck => [deck.playerNameKey, deck.playerName]))
  const players = await loadPlayerDecks([...names.keys()])
  const active = [...players.values()].flatMap(player => player.decks.filter(deck => !deck.retired && deck.cards.length))
  const rules = await loadRuleData(active)
  return [...players].flatMap(([key, player]) => player.decks.flatMap(deck =>
    isPlayable(deck, player, rules) ? [{ name: names.get(key)!, commander: deck.commanderName }] : []))
}

// Active, built (a commander and other cards) and not faulty.
function isPlayable(deck: CardpoolDeck, player: PlayerDecks, rules: Map<string, RuleData>) {
  const commander = deckCommanderName(deck)
  const main: DeckCard[] = deck.cards.filter(card => card.group !== MAYBEBOARD_GROUP)
  return !deck.retired && main.some(card => isCommanderCard(card.name, commander)) &&
    main.some(card => !isCommanderCard(card.name, commander)) && !deckFault(deck, player, rules)
}

/**
 * Whether one of a player's decks (by its commanderNameKey) is legal as saved: what the Cardpool's
 * "Legal" badge says, checked like the decks offered at the table (FORGED IN PERFECTION).
 */
export async function isDeckLegal(playerNameKey: string, commanderNameKey: string) {
  await connectToDatabase()
  const player = (await loadPlayerDecks([playerNameKey])).get(playerNameKey)
  const deck = player?.decks.find(entry => entry.commanderNameKey === commanderNameKey)
  if (!player || !deck) return false
  return isPlayable(deck, player, await loadRuleData([deck]))
}

/**
 * The deck builder's "n / 99" of each of a player's decks, retired ones too: the cards besides the
 * commanders, the Maybeboard left out (validateDeck's mainCount, with the same data as the Cardpool).
 * THE DAVINCI CODE (server/utils/davinci).
 */
export async function deckMainCounts(playerNameKey: string) {
  await connectToDatabase()
  const player = (await loadPlayerDecks([playerNameKey])).get(playerNameKey)
  if (!player?.decks.length) return []
  const rules = await loadRuleData(player.decks)
  return player.decks.map(deck => validateDeck(deck, deckCardData(deck, player, rules), player.slots).mainCount)
}

export async function importPlayDecks(picks: PodPick[]) {
  await connectToDatabase()
  const players = await loadPlayerDecks(picks.map(pick => normalizeDeckIdentityKey(pick.name)))
  const chosen = picks.map(pick => {
    const key = normalizeDeckIdentityKey(pick.name)
    const player = players.get(key)!
    const deck = player.decks.find(entry => entry.commanderNameKey === decklistIdentity({ nameKey: key }, pick.commander).commanderNameKey)
    if (!deck || deck.retired) throw new Error(`${pick.name} needs an active cardpool deck for ${pick.commander}.`)
    return { pick, key, player, deck }
  })
  const rules = await loadRuleData(chosen.map(({ deck }) => deck))
  const decks = chosen.map(({ pick, key, player, deck }) => {
    const commanderName = deckCommanderName(deck)
    const main = deck.cards.filter(card => card.group !== MAYBEBOARD_GROUP)
    const configuredNames = commanderName.split(/\s*(?:\/\/|\/|&|\+)\s*/).map(cardNameKey)
    const hasFullName = main.some(card => cardNameKey(card.name) === cardNameKey(commanderName))
    if (!hasFullName && !configuredNames.every(name => main.some(card => cardNameKey(card.name) === name))) {
      throw new Error(`${pick.name} needs all selected commanders in the main deck.`)
    }
    const entries = main.map(card => {
      const poolCard = player.copies.get(cardNameKey(card.name))
      if (!poolCard) throw new Error(`${pick.name} needs to update the saved deck after changes to their cardpool.`)
      return {
        // A skin shows the card in another printing, for everyone at the table.
        identifier: card.skin
          ? { name: card.name, id: card.skin }
          : { name: card.name, id: poolCard.printing?.id, setCode: poolCard.printing?.set },
        commander: isCommanderCard(card.name, commanderName),
        quantity: deckCardQuantity(card),
        foil: poolCard.foil,
        // The printing the player owns, even when a skin shows another one.
        set: poolCard.printing?.set,
        // Looked up apart for its rarity when a skin shows another printing.
        owned: card.skin ? { name: card.name, id: poolCard.printing?.id, setCode: poolCard.printing?.set } : undefined,
      }
    })
    if (!entries.some(entry => entry.commander) || !entries.some(entry => !entry.commander)) {
      throw new Error(`${pick.name} needs a commander and main-deck cards in the cardpool.`)
    }
    // A faulty deck never reaches a table, even when it was picked before it became faulty.
    const fault = deckFault(deck, player, rules)
    if (fault) throw new Error(`${pick.name} can't play the faulty ${pick.commander} deck: ${fault}.`)
    if (entries.reduce((total, entry) => total + entry.quantity, 0) > 250) {
      throw new Error(`${pick.name}'s saved deck exceeds the table's 250-card limit.`)
    }
    return { key, name: pick.name, commanderName: deck.commanderName, entries }
  })

  const identifiers = decks.flatMap(deck => deck.entries.map(entry => entry.identifier))
  // The card's mana cost, or its faces' (' // ' between them): double-faced cards have none of their own.
  const manaCostOf = (card: ScryfallCard | null) => card?.mana_cost
    || (card?.card_faces?.some(face => face.mana_cost) ? card.card_faces.map(face => face.mana_cost ?? '').join(' // ') : undefined)
  const catalog = await resolveCatalogCards([...identifiers, ...identifiers.map(({ name }) => ({ name }))])
  // Planeswalkers cached before loyalty was kept: their starting loyalty, asked of Scryfall once.
  const walkers = new Set(identifiers.flatMap(({ name }, at) => {
    const card = (catalog.cards[at] ?? catalog.cards[at + identifiers.length]) as ScryfallCard | null
    return card && card.loyalty === undefined && /\bPlaneswalker\b/.test(card.type_line ?? '') ? [name] : []
  }))
  const loyalties = new Map<string, string>()
  if (walkers.size) {
    const db = await cardCatalogDatabase()
    await Promise.all([...walkers].map(name => findCardLoyalty(db, name)
      .then((loyalty: string) => { loyalties.set(name, loyalty) })
      .catch(() => undefined)))
  }
  // The rarity of the printing the player owns, for skinned cards (NO SECRET INGREDIENT).
  const owned = decks.flatMap(deck => deck.entries.flatMap(entry => entry.owned ? [entry.owned] : []))
  const ownedCards = owned.length ? (await resolveCatalogCards(owned)).cards : []
  const ownedRarity = new Map(owned.map((identifier, at) => [identifier, (ownedCards[at] as ScryfallCard | null)?.rarity]))
  let index = 0
  return decks.map(deck => {
    const cards: ImportedCard[] = deck.entries.flatMap(entry => {
      const card = (catalog.cards[index] ?? catalog.cards[index + identifiers.length]) as ScryfallCard | null
      index++
      const rarity = (entry.owned ? ownedRarity.get(entry.owned) : undefined) ?? card?.rarity
      return Array.from({ length: entry.commander ? 1 : entry.quantity }, (_, copy) => ({
        name: entry.identifier.name,
        commander: entry.commander,
        // The first copies are the owner's foil ones.
        ...(copy < entry.foil ? { foil: true } : {}),
        ...(entry.set ? { set: entry.set.toLowerCase() } : {}),
        image: card?.image_uris?.normal ?? card?.card_faces?.[0]?.image_uris?.normal,
        backImage: card?.card_faces?.[1]?.image_uris?.normal,
        text: card?.oracle_text,
        typeLine: card?.type_line,
        ...(card?.color_identity?.length ? { colorIdentity: card.color_identity } : {}),
        ...(manaCostOf(card) ? { manaCost: manaCostOf(card) } : {}),
        // Catalog entries saved before power was kept have none until the daily bulk refresh.
        ...(card?.power ? { power: card.power } : {}),
        ...(card?.toughness ? { toughness: card.toughness } : {}),
        ...(rarity ? { rarity } : {}),
        ...((card?.loyalty || loyalties.get(entry.identifier.name)) ? { loyalty: card?.loyalty || loyalties.get(entry.identifier.name) } : {}),
        // Older catalog entries have no token list; the table looks those up when a card is hovered.
        ...(card?.all_parts ? { tokens: card.all_parts.slice(0, 12) } : {}),
      }))
    })
    return { key: deck.key, name: deck.name, commanderName: deck.commanderName, cards }
  })
}
