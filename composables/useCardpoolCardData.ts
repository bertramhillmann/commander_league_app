import {
  cardIdentifierKey,
  fetchCardsByIdentifiers,
  getCardImageUrl,
  type ScryfallCard,
  type ScryfallCardIdentifier,
} from '~/services/scryfallService'
import {
  cardNameKey,
  deckRuleData,
  toCardpoolColors,
  type CardpoolEntry,
  type CardpoolRarity,
  type CardPrinting,
} from '~/utils/cardpool'

const RARITIES: CardpoolRarity[] = ['common', 'uncommon', 'rare', 'mythic', 'special']

/** Exact printing when its Scryfall id is known, else its set, else the catalog's default. */
function cardIdentifier(name: string, printing?: CardPrinting): ScryfallCardIdentifier {
  if (printing?.id) return { name, id: printing.id }
  if (printing?.set) return { name, setCode: printing.set }
  return { name }
}

/**
 * Card data (image, type, colours …) for cards shown outside a player's own
 * cardpool panel: the Cardpool page and the wantlist. Only cards not looked up
 * yet are fetched, so a reload after someone's import stays quick.
 */
export function useCardpoolCardData(cards: () => Array<{ name: string, printing?: CardPrinting }>) {
  /** By cardNameKey; null: looked up and not found. */
  const cardData = shallowRef(new Map<string, ScryfallCard | null>())
  const progress = ref<{ loaded: number, total: number } | null>(null)
  let request = 0

  watch(cards, async (list) => {
    if (!import.meta.client) return
    const seen = new Set<string>()
    const todo = list.filter((card) => {
      const key = cardNameKey(card.name)
      if (seen.has(key) || cardData.value.has(key)) return false
      seen.add(key)
      return true
    })
    if (todo.length === 0) return
    const current = ++request
    progress.value = { loaded: 0, total: todo.length }
    try {
      const identifiers = todo.map((card) => cardIdentifier(card.name, card.printing))
      const result = await fetchCardsByIdentifiers(identifiers, {
        onProgress: (loaded, total) => {
          if (current === request && loaded < total) progress.value = { loaded, total }
        },
      })
      // A printing the catalog does not know yet falls back to the card's default printing.
      const missing = todo.filter((card, index) => card.printing && !result.get(cardIdentifierKey(identifiers[index]!)))
      const fallback = missing.length ? await fetchCardsByIdentifiers(missing.map((card) => ({ name: card.name }))) : new Map()
      if (current !== request) return

      const byKey = new Map(cardData.value)
      todo.forEach((card, index) => {
        const found = result.get(cardIdentifierKey(identifiers[index]!))
        byKey.set(cardNameKey(card.name), found ?? fallback.get(cardIdentifierKey({ name: card.name })) ?? null)
      })
      cardData.value = byKey
    } finally {
      if (current === request) progress.value = null
    }
  }, { immediate: true })

  /** A tile's entry: what the caller knows about the card, completed by its card data. */
  function toEntry(base: Pick<CardpoolEntry, 'name' | 'quantity'> & Partial<CardpoolEntry>): CardpoolEntry {
    const key = cardNameKey(base.name)
    const scryfall = cardData.value.get(key)
    const rules = scryfall ? deckRuleData(scryfall) : undefined
    return {
      id: key,
      missing: cardData.value.has(key) && scryfall === null,
      scryfallUri: scryfall?.scryfall_uri,
      typeLine: scryfall?.type_line,
      manaValue: scryfall?.cmc,
      colors: toCardpoolColors(scryfall?.colors ?? scryfall?.color_identity),
      colorIdentity: rules?.colorIdentity,
      canBeCommander: rules?.canBeCommander,
      manaCost: scryfall?.mana_cost,
      oracleText: scryfall?.oracle_text,
      pairing: rules?.pairing,
      rarity: RARITIES.includes(scryfall?.rarity as CardpoolRarity) ? scryfall?.rarity as CardpoolRarity : undefined,
      setCode: scryfall?.set,
      setName: scryfall?.set_name,
      imageUrl: scryfall ? getCardImageUrl(scryfall) ?? undefined : undefined,
      ...base,
    }
  }

  return { cardData, progress, toEntry }
}
