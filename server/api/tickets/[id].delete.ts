import { connectToDatabase } from '../../utils/mongoose'
import { Ticket } from '../../models/Ticket'
import { requireAdminSession } from '../../utils/playerAuth'
import { ticketIdParam } from '../../utils/tickets'

// An admin removes a ticket for good.
export default defineEventHandler(async (event) => {
  requireAdminSession(event)
  const id = ticketIdParam(event)
  await connectToDatabase()
  const result = await Ticket.deleteOne({ _id: id })
  if (!result.deletedCount) throw createError({ statusCode: 404, statusMessage: 'Ticket not found' })
  return { ok: true }
})
