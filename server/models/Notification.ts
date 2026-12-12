import mongoose, { Schema, type Model } from 'mongoose'
import type { AppNotification } from '~/utils/realtime'

export interface INotification {
  recipientKey: string
  sourceEventId: string
  type: AppNotification['type']
  title: string
  message: string
  tradeId?: string
  createdAt: Date
  readAt?: Date
}

const NotificationSchema = new Schema<INotification>({
  recipientKey: { type: String, required: true },
  sourceEventId: { type: String, required: true },
  type: { type: String, enum: ['trade.created', 'trade.updated', 'announcement'], required: true },
  title: { type: String, required: true },
  message: { type: String, required: true },
  tradeId: String,
  createdAt: { type: Date, required: true, default: Date.now },
  readAt: Date,
}, { collection: 'notifications', versionKey: false })

NotificationSchema.index({ sourceEventId: 1, recipientKey: 1 }, { unique: true })
NotificationSchema.index({ recipientKey: 1, readAt: 1, createdAt: -1 })

export const Notification: Model<INotification> =
  mongoose.models.Notification ?? mongoose.model<INotification>('Notification', NotificationSchema)

