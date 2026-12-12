import { connectToDatabase } from '../../../utils/mongoose'
import { Player } from '../../../models/Player'
import { buildPlayerLookup } from '../../../utils/playerData'
import { getPlayerSession } from '../../../utils/playerAuth'
import { loadCardpoolWithDecks, publicCardpoolCards } from '../../../utils/decklists'
import type { CardpoolResponse } from '~/utils/cardpool'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'

// A player's cardpool. The owner sees every copy and their decks; everyone else
// only sees copies no deck plays, with Maybeboard cards marked as reserved.
export default defineEventHandler(async (event): Promise<CardpoolResponse> => {
  const session = getPlayerSession(event)
  if (!session) {
    throw createError({ statusCode: 401, statusMessage: 'Authentication required' })
  }

  const rawName = getRouterParam(event, 'playerName') ?? ''
  if (!rawName.trim()) {
    throw createError({ statusCode: 400, statusMessage: 'playerName is required' })
  }

  await connectToDatabase()

  const { formattedName, nameKey, query } = buildPlayerLookup(decodeURIComponent(rawName))
  const player = await Player.findOne(query).select('name nameKey').lean()
  const playerName = player?.name ?? formattedName
  const playerNameKey = player?.nameKey ?? nameKey
  const isOwner = normalizeDeckIdentityKey(session.user) === playerNameKey

  const { copies, decks } = await loadCardpoolWithDecks(playerNameKey)
  if (isOwner) {
    return { playerName, isOwner, cards: copies, decks }
  }
  return { playerName, isOwner, cards: publicCardpoolCards(copies, decks) }
})
