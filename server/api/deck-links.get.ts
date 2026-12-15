import { connectToDatabase } from '../utils/mongoose'
import { Decklist } from '../models/Decklist'
import { gameChangers } from '../utils/cardCatalog'
import { deckSlotCards, formatDeckLink } from '../utils/decklists'
import { ensurePlayerExists } from '../utils/playerData'

export default defineEventHandler(async (event) => {
  const query = getQuery(event)
  const playerName = typeof query.playerName === 'string' ? query.playerName : ''

  if (!playerName) {
    throw createError({ statusCode: 400, statusMessage: 'playerName is required' })
  }

  await connectToDatabase()
  const player = await ensurePlayerExists(playerName)
  const [decks, changers] = await Promise.all([
    Decklist.find({ playerNameKey: player.nameKey }).lean(),
    gameChangers(),
  ])

  return decks.map((deck) => ({ ...formatDeckLink(deck), slotCards: deckSlotCards(deck, changers) }))
    .sort((a, b) => a.commanderName.localeCompare(b.commanderName))
})
