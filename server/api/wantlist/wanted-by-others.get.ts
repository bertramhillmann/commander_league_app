import { connectToDatabase } from '../../utils/mongoose'
import { getPlayerSession } from '../../utils/playerAuth'
import { Cardpool } from '../../models/Cardpool'
import { Player } from '../../models/Player'
import { Wantlist } from '../../models/Wantlist'
import { cardNameKey, isTradableCard } from '~/utils/cardpool'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import type { WantedByOthers } from '~/utils/wantlist'

/**
 * The signed-in player's cards that other (active) players have on their
 * wantlist, and who wants each. Only cards the player owns: the rest of the
 * other wantlists stays hidden, as on /api/players/[name]/wantlist.
 */
export default defineEventHandler(async (event): Promise<WantedByOthers> => {
  const session = getPlayerSession(event)
  if (!session) throw createError({ statusCode: 401, statusMessage: 'Authentication required' })

  await connectToDatabase()
  const playerNameKey = normalizeDeckIdentityKey(session.user)

  // The raw collection, since older pools still hold plain names the schema would not cast.
  const pool = await Cardpool.collection.findOne({ playerNameKey }, { projection: { cards: 1 } })
  const owned = new Set<string>()
  for (const card of Array.isArray(pool?.cards) ? pool.cards : []) {
    const name = typeof card === 'string' ? card : card?.name
    if (typeof name === 'string' && name && isTradableCard(name)) owned.add(cardNameKey(name))
  }
  if (!owned.size) return { cards: {} }

  const lists = await Wantlist.find({
    playerNameKey: { $ne: playerNameKey },
    'cards.nameKey': { $in: [...owned] },
  }).select('playerNameKey cards.nameKey').lean()
  if (!lists.length) return { cards: {} }

  const players = await Player.find({ nameKey: { $in: lists.map((list) => list.playerNameKey) }, dormant: { $ne: true } })
    .select('name nameKey').lean()
  const names = new Map(players.map((player) => [player.nameKey, player.name]))

  const cards: Record<string, string[]> = {}
  for (const list of lists) {
    const name = names.get(list.playerNameKey)
    if (!name) continue
    for (const card of list.cards) {
      if (!owned.has(card.nameKey)) continue
      const wanters = (cards[card.nameKey] ??= [])
      if (!wanters.includes(name)) wanters.push(name)
    }
  }
  for (const wanters of Object.values(cards)) wanters.sort((left, right) => left.localeCompare(right))
  return { cards }
})
