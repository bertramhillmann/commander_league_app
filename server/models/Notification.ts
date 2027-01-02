import mongoose, { Schema, type Model } from 'mongoose'
import type { AppNotification } from '~/utils/realtime'

export interface INotification {
  recipientKey: string
  sourceEventId: string
  type: AppNotification['type']
  title: string
  message: string
  tradeId?: string
  link?: string
  /** unlock.gained: which unlock (utils/unlocks), to show its icon. */
  unlock?: string
  /** Internal names the title and message mention (shown as display names). */
  players?: string[]
  createdAt: Date
  readAt?: Date
  /** When it was sent to the player's phones (see server/utils/push). */
  pushedAt?: Date
}

const NotificationSchema = new Schema<INotification>({
  recipientKey: { type: String, required: true },
  sourceEventId: { type: String, required: true },
  type: { type: String, enum: ['trade.created', 'trade.updated', 'announcement', 'admin.log', 'cardpool.reviewed', 'date.reminder', 'season.started', 'prize-pool.reminder', 'shop.return-requested', 'shop.return-reviewed', 'looster.witness-requested', 'looster.witness-reviewed', 'foil.proof-requested', 'placement.changed', 'discord.invited', 'game.submitted', 'game.reviewed', 'game-night.reminder', 'game-night.registered', 'wantlist.gained', 'cross-trade.created', 'cross-trade.updated', 'play.open-lobby', 'unlock.gained', 'unlock.riddle'], required: true },
  title: { type: String, required: true },
  message: { type: String, required: true },
  tradeId: String,
  link: String,
  unlock: String,
  players: { type: [String], default: undefined },
  createdAt: { type: Date, required: true, default: Date.now },
  readAt: Date,
  pushedAt: Date,
}, { collection: 'notifications', versionKey: false })

NotificationSchema.index({ sourceEventId: 1, recipientKey: 1 }, { unique: true })
NotificationSchema.index({ recipientKey: 1, readAt: 1, createdAt: -1 })

export const Notification: Model<INotification> =
  mongoose.models.Notification ?? mongoose.model<INotification>('Notification', NotificationSchema)

