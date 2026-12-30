import { connectToDatabase } from '../utils/mongoose'
import { Player } from '../models/Player'
import { getPlayerSession } from '../utils/playerAuth'
import { loadPublicCardpools } from '../utils/decklists'
import { Cardpool } from '../models/Cardpool'
import { cardpoolValueInCents } from '../utils/cardPrices'
import type { CardpoolOverviewResponse } from '~/utils/cardpool'

/**
 * Every active player's cardpool, as other players see it: each card flagged
 * when a deck plays it, never which deck. Your own cards come the same way.
 */
export default defineEventHandler(async (event): Promise<CardpoolOverviewResponse> => {
  if (!getPlayerSession(event)) throw createError({ statusCode: 401, statusMessage: 'Authentication required' })

  await connectToDatabase()
  const players = await Player.find({ dormant: { $ne: true } }).select('name nameKey').sort({ name: 1 }).lean()
  const keys = players.map((player) => player.nameKey)
  const [cardsByKey, valueCents] = await Promise.all([
    loadPublicCardpools(keys),
    // All pools together only: no single other player's value is ever shown.
    Cardpool.find({ playerNameKey: { $in: keys } }).select('cards').lean()
      .then((pools) => cardpoolValueInCents(...pools.map((pool) => pool.cards)))
      .catch(() => undefined),
  ])

  return {
    valueCents,
    players: players.map((player) => ({
      playerName: player.name,
      cards: cardsByKey.get(player.nameKey) ?? [],
    })),
  }
})
