import { getCardImageUrl } from '~/services/scryfallService'
import { resolveCatalogCards } from '../utils/cardCatalog'

type CommanderSlotPreviewBody = {
  cardNames?: string
}

function normalizeSlotNames(input: string) {
  return input
    .split(',')
    .map((name) => name.trim().replace(/\s+/g, ' '))
    .filter(Boolean)
    .slice(0, 2)
}

export default defineEventHandler(async (event) => {
  const body = await readBody<CommanderSlotPreviewBody>(event)
  const names = normalizeSlotNames(typeof body.cardNames === 'string' ? body.cardNames : '')

  if (names.length === 0) {
    return {
      ok: true,
      names: [],
      missingNames: [],
      cards: [],
    }
  }

  const lookup = await resolveCatalogCards(names.map(name => ({ name })), true)
  if (lookup.pending.some(Boolean)) {
    throw createError({ statusCode: 503, statusMessage: 'Card lookup is still pending. Please try again shortly.' })
  }
  const missingNames = names.filter((_, index) => !lookup.cards[index])

  return {
    ok: missingNames.length === 0,
    names,
    missingNames,
    cards: names.flatMap((name, index) => {
      const card = lookup.cards[index]
      if (!card) return []

      return [{
        name,
        imageUrl: getCardImageUrl(card, 'small') ?? getCardImageUrl(card, 'normal') ?? '',
        previewUrl: getCardImageUrl(card, 'normal') ?? getCardImageUrl(card, 'large') ?? '',
        scryfallUrl: card.scryfall_uri ?? '',
      }]
    }),
  }
})
