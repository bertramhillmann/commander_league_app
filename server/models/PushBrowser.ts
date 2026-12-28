import mongoose, { Schema, type Model } from 'mongoose'

/** A browser that receives game invitations as notifications (Web Push), also while the site is closed. */
export interface IPushBrowser {
  /** Address at the browser maker's push service; it identifies the browser. */
  endpoint: string
  keys: { p256dh: string, auth: string }
  /** The site it was allowed on; push services want to know who is sending. */
  origin: string
  /** Player.nameKey */
  playerKey: string
  /** The session that registered it: once that ends (logout, password reset, expiry), nothing more is sent. */
  sessionHash: string
  updatedAt: Date
}

const PushBrowserSchema = new Schema<IPushBrowser>({
  endpoint: { type: String, required: true, unique: true },
  keys: {
    p256dh: { type: String, required: true },
    auth: { type: String, required: true },
  },
  origin: { type: String, required: true },
  playerKey: { type: String, required: true, index: true },
  sessionHash: { type: String, required: true },
  updatedAt: { type: Date, required: true, default: Date.now },
}, { collection: 'pushbrowsers', versionKey: false })

export const PushBrowser: Model<IPushBrowser> =
  mongoose.models.PushBrowser ?? mongoose.model<IPushBrowser>('PushBrowser', PushBrowserSchema)
