import { Cardpool } from '../../models/Cardpool'
import { Notification } from '../../models/Notification'
import { normalizeStoredCards } from '../../utils/cardpoolCards'
import { foilProofCardKey } from '../../utils/foilProofs'
import { connectToDatabase } from '../../utils/mongoose'
import { requireAdminSession } from '../../utils/playerAuth'
import { cardNameKey } from '~/utils/cardpool'
import type { FoilRecord } from '~/utils/adminTasks'

/**
 * Every card a player marked foil, one row per player and card, newest mark first
 * (copies marked before the date was kept come last). For "@foils" in the admin popup.
 */
export default defineEventHandler(async (event) => {
  requireAdminSession(event)
  await connectToDatabase()

  const [pools, requests] = await Promise.all([
    Cardpool.find({ 'cards.foil': true }).select('playerName playerNameKey cards').lean(),
    Notification.find({ type: 'foil.proof-requested' }).select('recipientKey sourceEventId createdAt').lean(),
  ])

  // The last request per player and card.
  const requested = new Map<string, Date>()
  for (const request of requests) {
    const key = `${request.recipientKey}\n${foilProofCardKey(request.sourceEventId)}`
    const at = new Date(request.createdAt)
    if (!requested.has(key) || requested.get(key)! < at) requested.set(key, at)
  }

  const rows = new Map<string, { player: string, playerKey: string, card: string, copies: number, foilAt: Date | null }>()
  for (const pool of pools) {
    for (const card of normalizeStoredCards(pool.cards)) {
      if (!card.foil) continue
      const key = `${pool.playerNameKey}\n${cardNameKey(card.name)}`
      const row = rows.get(key) ?? { player: pool.playerName, playerKey: pool.playerNameKey, card: card.name, copies: 0, foilAt: null }
      row.copies++
      if (card.foilAt && (!row.foilAt || card.foilAt > row.foilAt)) row.foilAt = card.foilAt
      rows.set(key, row)
    }
  }

  const foils: FoilRecord[] = [...rows].map(([key, row]) => ({
    player: row.player,
    card: row.card,
    copies: row.copies,
    foilAt: row.foilAt?.toISOString() ?? null,
    requestedAt: requested.get(key)?.toISOString() ?? null,
  }))
  foils.sort((a, b) => (b.foilAt ?? '').localeCompare(a.foilAt ?? '')
    || a.player.localeCompare(b.player)
    || a.card.localeCompare(b.card))
  return { foils }
})
