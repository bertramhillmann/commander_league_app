import { connectToDatabase } from '../utils/mongoose'
import { Player } from '../models/Player'
import { Cardpool } from '../models/Cardpool'
import { getPlayerSession } from '../utils/playerAuth'
import { normalizeStoredCards } from '../utils/cardpoolCards'
import { chosenDisplay } from '../utils/starterDisplay'
import type { InitialSetSummary } from '~/utils/cardSourceOptions'

/** Every active player with the starting set they scanned (if any), for the dashboard before the first games. */
export default defineEventHandler(async (event): Promise<{ players: InitialSetSummary[] }> => {
  if (!getPlayerSession(event)) throw createError({ statusCode: 401, statusMessage: 'Authentication required' })

  await connectToDatabase()
  const [players, pools] = await Promise.all([
    Player.find({ dormant: { $ne: true } }).select('name nameKey initialSet').lean(),
    Cardpool.find({ 'cards.source': 'initial' }).select('playerNameKey cards').lean(),
  ])
  const initialCopies = new Map(pools.map((pool) => [
    pool.playerNameKey,
    normalizeStoredCards(pool.cards).filter((card) => card.source === 'initial').length,
  ]))

  return {
    players: players.map((player) => {
      const display = chosenDisplay(player)
      return {
        playerName: player.name,
        set: player.initialSet?.set ?? '',
        setName: player.initialSet?.setName ?? '',
        cards: initialCopies.get(player.nameKey) ?? 0,
        finalized: Boolean(player.initialSet?.finalizedAt),
        ...(display ? { boosters: display.boosters, boostersAdded: display.boostersAdded, expectedCards: display.expectedCards } : {}),
      }
    }),
  }
})
