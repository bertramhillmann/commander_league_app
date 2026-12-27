import mongoose, { Schema, type Model } from 'mongoose'
import { ADMIN_LOG_KINDS, type AdminLogDisplay, type AdminLogEventSet, type AdminLogKind, type AdminLogReview, type AdminLogVia } from '~/utils/adminLog'

/**
 * Cardpool changes admins keep an eye on: irregular cards a player added and
 * cards a player took out of their cardpool by hand. Each entry also goes to
 * every admin as a notification (see server/utils/adminLog).
 */
export interface IAdminLogEntry {
  kind: AdminLogKind
  /** Internal name of the player whose cardpool changed. */
  player: string
  playerKey: string
  cards: Array<{
    name: string
    /** cardNameKey(name): how confirm and decline find the card again. */
    key?: string
    quantity: number
    /** An admin's decision on an irregular card. */
    review?: { status: AdminLogReview, by: string, at: Date }
  }>
  /** How the cards came in (irregular cards). */
  via?: AdminLogVia
  /** Decks a removed card left (its last copy went). */
  decks?: string[]
  /** The starting display a player overshot (cards.initial-overshoot). */
  display?: AdminLogDisplay
  /** The event and booster of an Event-Set (cards.event-set-added). */
  eventSet?: AdminLogEventSet
  createdAt: Date
}

const AdminLogSchema = new Schema<IAdminLogEntry>({
  kind: { type: String, enum: ADMIN_LOG_KINDS, required: true },
  player: { type: String, required: true },
  playerKey: { type: String, required: true },
  cards: {
    type: [new Schema({
      name: { type: String, required: true },
      key: { type: String },
      quantity: { type: Number, required: true },
      review: {
        type: new Schema({
          status: { type: String, enum: ['confirmed', 'declined'], required: true },
          by: { type: String, required: true },
          at: { type: Date, required: true },
        }, { _id: false }),
        default: undefined,
      },
    }, { _id: false })],
    default: [],
  },
  via: { type: String },
  decks: { type: [String], default: undefined },
  display: {
    type: new Schema({
      set: { type: String },
      setName: { type: String },
      boosters: { type: Number },
      expectedCards: { type: Number },
    }, { _id: false }),
    default: undefined,
  },
  eventSet: {
    type: new Schema({
      eventId: { type: String },
      label: { type: String },
      booster: { type: Number },
      boosters: { type: Number },
    }, { _id: false }),
    default: undefined,
  },
  createdAt: { type: Date, required: true, default: Date.now },
}, { collection: 'adminlog', versionKey: false })

AdminLogSchema.index({ createdAt: -1, _id: -1 })
AdminLogSchema.index({ kind: 1, createdAt: -1, _id: -1 })
AdminLogSchema.index({ playerKey: 1, kind: 1, 'cards.key': 1 })

export const AdminLog: Model<IAdminLogEntry> =
  mongoose.models.AdminLog ?? mongoose.model<IAdminLogEntry>('AdminLog', AdminLogSchema)
