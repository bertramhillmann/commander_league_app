import { connectToDatabase } from '../../../utils/mongoose'
import { Player } from '../../../models/Player'
import { Settings } from '../../../models/Settings'
import { buildPlayerLookup } from '../../../utils/playerData'
import { getPlayerSession } from '../../../utils/playerAuth'
import { pinCardpoolPrintings } from '../../../utils/cardpoolCards'
import { loadCardpoolWithDecks, publicCardpoolCards } from '../../../utils/decklists'
import type { CardpoolResponse } from '~/utils/cardpool'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import { deckSlotCapacity } from '~/utils/shopOptions'

// A player's cardpool. The owner sees every copy and their decks; everyone else
// sees every card too, flagged when a deck plays it, but never the decks.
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
  const player = await Player.findOne(query).select('name nameKey purchases.type').lean()
  const playerName = player?.name ?? formattedName
  const playerNameKey = player?.nameKey ?? nameKey
  const isOwner = normalizeDeckIdentityKey(session.user) === playerNameKey

  // Every copy shows a real set's printing: copies without one (older pools,
  // Archidekt cards) get the default printing as soon as the catalog knows it.
  if (player?.nameKey) {
    await pinCardpoolPrintings({ name: player.name, nameKey: player.nameKey })
      .catch((error) => console.warn('[Cardpool] Could not pin printings', error?.message))
  }

  const { copies, decks } = await loadCardpoolWithDecks(playerNameKey)
  if (isOwner) {
    const settingsDoc = await Settings.findOne({ key: 'league' }).select('standings').lean()
    return { playerName, isOwner, cards: copies, decks, deckSlots: deckSlotCapacity(player?.purchases, settingsDoc) }
  }
  return { playerName, isOwner, cards: publicCardpoolCards(copies, decks) }
})
