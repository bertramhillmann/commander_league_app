import type { CardToken, TableCard } from '~/utils/play'

// The tokens each card makes, by card name, for the token buttons on hovered cards.
// Cards imported with their token list use it; the rest are looked up once and remembered.
const byName = reactive(new Map<string, CardToken[]>())
const asked = new Set<string>()

export function useCardTokens() {
  function tokensOf(card: TableCard | undefined): CardToken[] {
    if (!card?.name) return []
    return card.tokens ?? byName.get(card.name.toLowerCase()) ?? []
  }

  function lookUp(card: TableCard | undefined) {
    if (!card?.name || card.tokens || card.token) return
    const key = card.name.toLowerCase()
    if (asked.has(key)) return
    asked.add(key)
    $fetch<CardToken[]>('/api/card-catalog/tokens', { query: { name: card.name } })
      .then((tokens) => { byName.set(key, Array.isArray(tokens) ? tokens : []) })
      // Ask again on a later hover.
      .catch(() => asked.delete(key))
  }

  return { tokensOf, lookUp }
}
