import type { H3Event } from 'h3'
import { createError, getRouterParam } from 'h3'
import mongoose, { type Types } from 'mongoose'
import type { ITicket } from '../models/Ticket'
import type { TicketRecord } from '~/utils/tickets'

type TicketDocument = ITicket & { _id: Types.ObjectId }

export function formatTicket(ticket: TicketDocument): TicketRecord {
  return {
    id: String(ticket._id),
    category: ticket.category,
    title: ticket.title,
    description: ticket.description ?? '',
    author: ticket.author,
    status: ticket.status,
    resolution: ticket.resolution || undefined,
    resolvedBy: ticket.resolvedBy || undefined,
    resolvedAt: ticket.resolvedAt?.toISOString(),
    demo: ticket.demo || undefined,
    createdAt: (ticket.createdAt ?? new Date()).toISOString(),
    updatedAt: (ticket.updatedAt ?? ticket.createdAt ?? new Date()).toISOString(),
  }
}

/** The :id route param, as an ObjectId (404 when it cannot be one). */
export function ticketIdParam(event: H3Event) {
  const id = (getRouterParam(event, 'id') ?? '').trim()
  if (!mongoose.isValidObjectId(id)) {
    throw createError({ statusCode: 404, statusMessage: 'Ticket not found' })
  }
  return id
}

/** Trimmed text with Windows line ends folded, or '' when not a string. */
export function readTicketText(value: unknown) {
  return typeof value === 'string' ? value.replace(/\r\n/g, '\n').trim() : ''
}

export function assertTicketTextLength(text: string, max: number, what: string) {
  if (text.length > max) {
    throw createError({ statusCode: 400, statusMessage: `The ${what} can have up to ${max} characters` })
  }
}
