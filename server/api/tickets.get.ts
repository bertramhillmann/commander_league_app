import { connectToDatabase } from '../utils/mongoose'
import { Ticket } from '../models/Ticket'
import { requirePlayerSession } from '../utils/playerAuth'
import { formatTicket } from '../utils/tickets'

// Every ticket, newest first: they are public to all players.
export default defineEventHandler(async (event) => {
  requirePlayerSession(event)
  await connectToDatabase()
  const tickets = await Ticket.find({}).sort({ createdAt: -1 }).lean()
  return { tickets: tickets.map(formatTicket) }
})
