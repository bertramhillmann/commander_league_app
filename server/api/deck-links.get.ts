import { connectToDatabase } from '../utils/mongoose'
import { Cardpool } from '../models/Cardpool'
import { Decklist } from '../models/Decklist'
import { gameChangers } from '../utils/cardCatalog'
import { countCardpoolCopies, deckSlotCards, formatDeckLink } from '../utils/decklists'
import { ensurePlayerExists } from '../utils/playerData'
import { cardNameKey, type CardPrinting } from '~/utils/cardpool'

export default defineEventHandler(async (event) => {
  const query = getQuery(event)
  const playerName = typeof query.playerName === 'string' ? query.playerName : ''

  if (!playerName) {
    throw createError({ statusCode: 400, statusMessage: 'playerName is required' })
  }

  await connectToDatabase()
  const player = await ensurePlayerExists(playerName)
  const [decks, changers, pool] = await Promise.all([
    Decklist.find({ playerNameKey: player.nameKey }).lean(),
    gameChangers(),
    Cardpool.findOne({ playerNameKey: player.nameKey }).select('cards').lean(),
  ])
  const copies = countCardpoolCopies(pool?.cards)

  return decks.map((deck) => {
    const slotCards = deckSlotCards(deck, changers)
    // The slot cards show the printing the cardpool shows, not the newest one.
    const slotPrintings: Record<string, CardPrinting> = {}
    for (const name of slotCards.flat()) {
      const printing = copies.get(cardNameKey(name))?.printing
      if (printing) slotPrintings[name] = printing
    }
    return { ...formatDeckLink(deck), slotCards, slotPrintings }
  })
    .sort((a, b) => a.commanderName.localeCompare(b.commanderName))
})
