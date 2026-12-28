import mongoose, { Schema, type Model } from 'mongoose'
import { TICKET_CATEGORIES, type TicketCategory, type TicketStatus } from '~/utils/tickets'

/** A feature request, bug report, rule question … filed by a player (see pages/tickets.vue). */
export interface ITicket {
  category: TicketCategory
  title: string
  description: string
  /** Internal name of the player who filed it. */
  author: string
  authorKey: string
  status: TicketStatus
  /** The admin's note on what was done, how and where. */
  resolution?: string
  resolvedBy?: string
  resolvedAt?: Date
  /** Seeded test data (scripts/seedDemoTickets.mjs); removable in one go. */
  demo?: boolean
  createdAt?: Date
  updatedAt?: Date
}

const TicketSchema = new Schema<ITicket>(
  {
    category: { type: String, enum: TICKET_CATEGORIES, required: true },
    title: { type: String, required: true },
    description: { type: String, default: '' },
    author: { type: String, required: true },
    authorKey: { type: String, required: true },
    status: { type: String, enum: ['open', 'done'], default: 'open' },
    resolution: { type: String },
    resolvedBy: { type: String },
    resolvedAt: { type: Date },
    demo: { type: Boolean },
  },
  { collection: 'tickets', timestamps: true },
)

TicketSchema.index({ createdAt: -1 })
TicketSchema.index({ status: 1, createdAt: -1 })

export const Ticket: Model<ITicket> =
  mongoose.models.Ticket ?? mongoose.model<ITicket>('Ticket', TicketSchema)
