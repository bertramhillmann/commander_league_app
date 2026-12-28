import mongoose, { Schema, type Model } from 'mongoose'

/** A phone that receives a player's missives as push notifications. */
export interface IPushDevice {
  /** Firebase Cloud Messaging registration token of the app on that phone. */
  token: string
  /** Player.nameKey */
  playerKey: string
  /** The session that registered it: once that ends (logout, password reset, expiry), nothing more is sent. */
  sessionHash: string
  updatedAt: Date
}

const PushDeviceSchema = new Schema<IPushDevice>({
  token: { type: String, required: true, unique: true },
  playerKey: { type: String, required: true, index: true },
  sessionHash: { type: String, required: true },
  updatedAt: { type: Date, required: true, default: Date.now },
}, { collection: 'pushdevices', versionKey: false })

export const PushDevice: Model<IPushDevice> =
  mongoose.models.PushDevice ?? mongoose.model<IPushDevice>('PushDevice', PushDeviceSchema)
