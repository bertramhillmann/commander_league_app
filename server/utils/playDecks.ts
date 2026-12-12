import { Decklist } from '../models/Decklist'
import { decklistIdentity, loadCardpoolWithDecks } from './decklists'
import { connectToDatabase } from './mongoose'
import { resolveCatalogCards } from './cardCatalog'
import { cardNameKey, deckCardQuantity, deckCommanderName, isCommanderCard, MAYBEBOARD_GROUP, type DeckCard } from '../../utils/cardpool'
import { normalizeDeckIdentityKey } from '../../utils/deckLinks'
import type { ScryfallCard } from '../../services/scryfallService'
import type { PodPick } from '../../utils/play'
import type { ImportedCard } from './playTable'

export async function listPlayDecks() {
  await connectToDatabase()
  const decks = await Decklist.find({ retired: { $ne: true }, 'cards.0': { $exists: true } })
    .select('playerName commanderName commander cards')
    .lean()
  return decks.flatMap(deck => {
    const commander = deckCommanderName(deck)
    const main: DeckCard[] = deck.cards?.filter((card: DeckCard) => card.group !== MAYBEBOARD_GROUP) ?? []
    if (!main.some(card => isCommanderCard(card.name, commander)) ||
        !main.some(card => !isCommanderCard(card.name, commander))) return []
    return [{ name: deck.playerName, commander: deck.commanderName }]
  })
}

export async function importPlayDecks(picks: PodPick[]) {
  await connectToDatabase()
  const decks = await Promise.all(picks.map(async pick => {
    const key = normalizeDeckIdentityKey(pick.name)
    const pool = await loadCardpoolWithDecks(key)
    const deck = pool.decks.find(entry => entry.commanderNameKey === decklistIdentity({ nameKey: key }, pick.commander).commanderNameKey)
    if (!deck || deck.retired) throw new Error(`${pick.name} needs an active cardpool deck for ${pick.commander}.`)
    const poolCards = new Map(pool.copies.map(card => [cardNameKey(card.name), card]))
    const commanderName = deckCommanderName(deck)
    const main = deck.cards.filter(card => card.group !== MAYBEBOARD_GROUP)
    const configuredNames = commanderName.split(/\s*(?:\/\/|\/|&|\+)\s*/).map(cardNameKey)
    const hasFullName = main.some(card => cardNameKey(card.name) === cardNameKey(commanderName))
    if (!hasFullName && !configuredNames.every(name => main.some(card => cardNameKey(card.name) === name))) {
      throw new Error(`${pick.name} needs all selected commanders in the main deck.`)
    }
    const entries = main.map(card => {
      const poolCard = poolCards.get(cardNameKey(card.name))
      if (!poolCard) throw new Error(`${pick.name} needs to update the saved deck after changes to their cardpool.`)
      return {
        identifier: { name: card.name, id: poolCard.printing?.id, setCode: poolCard.printing?.set },
        commander: isCommanderCard(card.name, commanderName),
        quantity: deckCardQuantity(card),
      }
    })
    if (!entries.some(entry => entry.commander) || !entries.some(entry => !entry.commander)) {
      throw new Error(`${pick.name} needs a commander and main-deck cards in the cardpool.`)
    }
    if (entries.reduce((total, entry) => total + entry.quantity, 0) > 250) {
      throw new Error(`${pick.name}'s saved deck exceeds the table's 250-card limit.`)
    }
    return { key, name: pick.name, commanderName: deck.commanderName, entries }
  }))

  const identifiers = decks.flatMap(deck => deck.entries.map(entry => entry.identifier))
  const catalog = await resolveCatalogCards([...identifiers, ...identifiers.map(({ name }) => ({ name }))])
  let index = 0
  return decks.map(deck => {
    const cards: ImportedCard[] = deck.entries.flatMap(entry => {
      const card = (catalog.cards[index] ?? catalog.cards[index + identifiers.length]) as ScryfallCard | null
      index++
      return Array.from({ length: entry.commander ? 1 : entry.quantity }, () => ({
        name: entry.identifier.name,
        commander: entry.commander,
        image: card?.image_uris?.normal ?? card?.card_faces?.[0]?.image_uris?.normal,
        backImage: card?.card_faces?.[1]?.image_uris?.normal,
        text: card?.oracle_text,
        typeLine: card?.type_line,
        // Older catalog entries have no token list; the table looks those up when a card is hovered.
        ...(card?.all_parts ? { tokens: card.all_parts.slice(0, 12) } : {}),
      }))
    })
    return { key: deck.key, name: deck.name, commanderName: deck.commanderName, cards }
  })
}
