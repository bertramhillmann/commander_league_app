import { connectToDatabase } from '../../utils/mongoose'
import { Ticket } from '../../models/Ticket'
import { requireAdminSession } from '../../utils/playerAuth'
import { assertTicketTextLength, formatTicket, readTicketText, ticketIdParam } from '../../utils/tickets'
import { TICKET_RESOLUTION_MAX_LENGTH } from '~/utils/tickets'

/**
 * An admin updates a ticket: { status?: 'open' | 'done', resolution?: string }.
 * Marking it done records who and when; reopening clears that but keeps the note.
 */
export default defineEventHandler(async (event) => {
  const session = requireAdminSession(event)
  const id = ticketIdParam(event)
  const body = await readBody<{ status?: unknown, resolution?: unknown }>(event).catch(() => null)

  const $set: Record<string, unknown> = {}
  const $unset: Record<string, ''> = {}

  if (body?.resolution !== undefined) {
    const resolution = readTicketText(body.resolution)
    assertTicketTextLength(resolution, TICKET_RESOLUTION_MAX_LENGTH, 'note')
    if (resolution) $set.resolution = resolution
    else $unset.resolution = ''
  }

  if (body?.status !== undefined) {
    if (body.status !== 'open' && body.status !== 'done') {
      throw createError({ statusCode: 400, statusMessage: 'Unknown status' })
    }
    $set.status = body.status
    if (body.status === 'done') {
      $set.resolvedBy = session.user
      $set.resolvedAt = new Date()
    } else {
      $unset.resolvedBy = ''
      $unset.resolvedAt = ''
    }
  }

  if (!Object.keys($set).length && !Object.keys($unset).length) {
    throw createError({ statusCode: 400, statusMessage: 'Nothing to change' })
  }

  await connectToDatabase()
  const ticket = await Ticket.findByIdAndUpdate(
    id,
    { ...(Object.keys($set).length ? { $set } : {}), ...(Object.keys($unset).length ? { $unset } : {}) },
    { new: true },
  ).lean()
  if (!ticket) throw createError({ statusCode: 404, statusMessage: 'Ticket not found' })

  return { ticket: formatTicket(ticket) }
})
