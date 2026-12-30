import { connectToDatabase } from '../../utils/mongoose'
import { getPlayerSession } from '../../utils/playerAuth'
import { loadCrossTradePlayers, planRecord } from '../../utils/crossTrades'
import { planCrossTrade } from '~/utils/crossTrades'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'

// @resolve-wants: the cross trade that gets the signed-in player the most cards of their
// wantlist (see utils/crossTrades). Only a plan: nothing is stored until it is proposed.
export default defineEventHandler(async (event) => {
  const session = getPlayerSession(event)
  if (!session) throw createError({ statusCode: 401, statusMessage: 'Authentication required' })
  await connectToDatabase()

  const key = normalizeDeckIdentityKey(session.user)
  const players = await loadCrossTradePlayers()
  const me = players.find((player) => player.key === key)
  const wanted = me?.wants.length ?? 0
  const offered = me?.wants.filter((card) => players.some((player) => player.key !== key && player.free.some((free) => free.key === card))).length ?? 0
  const transfers = me ? planCrossTrade(players, key) : null
  return {
    plan: transfers ? planRecord(players, key, transfers) : null,
    /** Cards on the wantlist, and how many of them someone could give. */
    wanted,
    offered,
  }
})
