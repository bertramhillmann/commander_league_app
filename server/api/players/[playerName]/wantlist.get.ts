import { connectToDatabase } from '../../../utils/mongoose'
import { Player } from '../../../models/Player'
import { buildPlayerLookup } from '../../../utils/playerData'
import { getPlayerSession } from '../../../utils/playerAuth'
import { loadPublicCardpools } from '../../../utils/decklists'
import { loadWantlistCards } from '../../../utils/wantlist'
import { cardNameKey, isTradableCard } from '~/utils/cardpool'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import type { WantlistEntry, WantlistOwner, WantlistResponse } from '~/utils/wantlist'

/**
 * A player's wantlist. Their own shows every card on it and which players own
 * it. Anyone else sees only the cards on it they own themselves, to offer them.
 */
export default defineEventHandler(async (event): Promise<WantlistResponse> => {
  const session = getPlayerSession(event)
  if (!session) throw createError({ statusCode: 401, statusMessage: 'Authentication required' })

  const rawName = getRouterParam(event, 'playerName') ?? ''
  if (!rawName.trim()) throw createError({ statusCode: 400, statusMessage: 'playerName is required' })

  await connectToDatabase()
  const { formattedName, nameKey, query } = buildPlayerLookup(decodeURIComponent(rawName))
  const player = await Player.findOne(query).select('name nameKey').lean()
  const playerName = player?.name ?? formattedName
  const playerNameKey = player?.nameKey ?? nameKey
  const viewerKey = normalizeDeckIdentityKey(session.user)
  const isOwner = viewerKey === playerNameKey

  const wanted = await loadWantlistCards(playerNameKey)

  if (!isOwner) {
    const mine = (await loadPublicCardpools([viewerKey])).get(viewerKey) ?? []
    // Only cards the viewer could offer: no basic lands, nothing that stays with its player.
    const owned = new Map(mine.filter((card) => !card.unlimited && card.quantity > 0 && isTradableCard(card.name)).map((card) => [cardNameKey(card.name), card]))
    const cards: WantlistEntry[] = wanted.flatMap((want) => {
      const card = owned.get(want.nameKey)
      if (!card) return []
      return [{
        name: card.name,
        quantity: card.quantity,
        ...(card.printing ? { printing: card.printing } : {}),
        ...(card.inDeck ? { inDeck: true } : {}),
        ...(card.reserved ? { reserved: true } : {}),
      }]
    })
    return { playerName, isOwner, cards }
  }

  const players = await Player.find({ dormant: { $ne: true } }).select('name nameKey').lean()
  const keys = [...new Set([...players.map((entry) => entry.nameKey), playerNameKey])]
  const pools = await loadPublicCardpools(keys)
  const names = new Map(players.map((entry) => [entry.nameKey, entry.name]))

  /** Card key → each player's copies of it. */
  const holders = new Map<string, Array<{ key: string, card: NonNullable<ReturnType<typeof pools.get>>[number] }>>()
  for (const [key, cards] of pools) {
    for (const card of cards) {
      if (card.unlimited || card.quantity <= 0) continue
      const list = holders.get(cardNameKey(card.name)) ?? []
      list.push({ key, card })
      holders.set(cardNameKey(card.name), list)
    }
  }

  const cards: WantlistEntry[] = wanted.map((want) => {
    const all = holders.get(want.nameKey) ?? []
    const own = all.find((holder) => holder.key === playerNameKey)
    // Players to ask for it: nobody, for a card that stays with its player.
    const others = isTradableCard(want.name) ? all.filter((holder) => holder.key !== playerNameKey && names.has(holder.key)) : []
    const owners: WantlistOwner[] = others.map(({ key, card }) => ({
      playerName: names.get(key)!,
      quantity: card.quantity,
      ...(card.inDeck ? { inDeck: true } : {}),
      ...(card.reserved ? { reserved: true } : {}),
    }))
    const printing = others[0]?.card.printing ?? own?.card.printing
    return {
      name: others[0]?.card.name ?? want.name,
      addedAt: want.addedAt ? new Date(want.addedAt).toISOString() : undefined,
      owners,
      ...(printing ? { printing } : {}),
      ...(own ? { quantity: own.card.quantity } : {}),
    }
  })
  return { playerName, isOwner, cards, players: players.map((entry) => entry.name) }
})
