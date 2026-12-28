import { connectToDatabase } from '../utils/mongoose'
import { Ticket } from '../models/Ticket'
import { requirePlayerSession } from '../utils/playerAuth'
import { assertTicketTextLength, formatTicket, readTicketText } from '../utils/tickets'
import {
  isTicketCategory,
  TICKET_DESCRIPTION_MAX_LENGTH,
  TICKET_TITLE_MAX_LENGTH,
} from '~/utils/tickets'

// A player files a ticket: { category, title, description }.
export default defineEventHandler(async (event) => {
  const session = requirePlayerSession(event)
  const body = await readBody<{ category?: unknown, title?: unknown, description?: unknown }>(event).catch(() => null)

  const category = body?.category
  if (!isTicketCategory(category)) {
    throw createError({ statusCode: 400, statusMessage: 'Pick a category' })
  }
  const title = readTicketText(body?.title).replace(/\s+/g, ' ')
  const description = readTicketText(body?.description)
  if (!title) {
    throw createError({ statusCode: 400, statusMessage: 'The title is empty' })
  }
  assertTicketTextLength(title, TICKET_TITLE_MAX_LENGTH, 'title')
  assertTicketTextLength(description, TICKET_DESCRIPTION_MAX_LENGTH, 'description')

  await connectToDatabase()
  const ticket = await Ticket.create({
    category,
    title,
    description,
    author: session.user,
    authorKey: session.userKey,
    status: 'open',
  })

  return { ticket: formatTicket(ticket.toObject()) }
})
