import mongoose, { Schema, type Model } from 'mongoose'

/** The key pair (VAPID) that signs notifications to browsers. Made once; a new pair would cut off every browser. */
export interface IPushKey {
  _id: string
  publicKey: string
  privateKey: string
}

const PushKeySchema = new Schema<IPushKey>({
  _id: { type: String, required: true },
  publicKey: { type: String, required: true },
  privateKey: { type: String, required: true },
}, { collection: 'pushkeys', versionKey: false })

export const PushKey: Model<IPushKey> =
  mongoose.models.PushKey ?? mongoose.model<IPushKey>('PushKey', PushKeySchema)
