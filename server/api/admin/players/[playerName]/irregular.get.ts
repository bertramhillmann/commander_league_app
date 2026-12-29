import { Cardpool } from '../../../../models/Cardpool'
import { normalizeStoredCards } from '../../../../utils/cardpoolCards'
import { connectToDatabase } from '../../../../utils/mongoose'
import { noStore, requireAdminSession } from '../../../../utils/playerAuth'
import type { IrregularCard } from '~/utils/adminTasks'
import { CARD_SOURCE_LABELS, cardNameKey } from '~/utils/cardpool'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'

/** A player's irregular cards still waiting for an admin, by name (the admin popup). */
export default defineEventHandler(async (event) => {
  noStore(event)
  requireAdminSession(event)
  const playerNameKey = normalizeDeckIdentityKey(decodeURIComponent(getRouterParam(event, 'playerName') ?? ''))
  if (!playerNameKey) throw createError({ statusCode: 400, statusMessage: 'playerName is required' })

  await connectToDatabase()
  const pool = await Cardpool.findOne({ playerNameKey }).select('cards').lean()
  const cards = new Map<string, IrregularCard>()
  for (const card of normalizeStoredCards(pool?.cards)) {
    if (!card.irregular) continue
    const key = cardNameKey(card.name)
    const entry = cards.get(key) ?? { name: card.name, copies: 0, sources: [] }
    entry.copies++
    const source = card.source && CARD_SOURCE_LABELS[card.source]
    if (source && !entry.sources.includes(source)) entry.sources.push(source)
    cards.set(key, entry)
  }
  return { cards: [...cards.values()].sort((left, right) => left.name.localeCompare(right.name)) }
})
