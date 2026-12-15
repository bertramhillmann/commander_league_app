import mongoose, { Schema, type Model } from 'mongoose'

/** An uploaded picture of a draft event. In the database, so it survives deployments. */
export interface IEventArtwork {
  type: string
  data: Buffer
  createdAt: Date
}

const EventArtworkSchema = new Schema<IEventArtwork>({
  type: { type: String, required: true },
  data: { type: Buffer, required: true },
  createdAt: { type: Date, required: true, default: Date.now },
}, { collection: 'eventartworks', versionKey: false })

export const EventArtwork: Model<IEventArtwork> =
  mongoose.models.EventArtwork ?? mongoose.model<IEventArtwork>('EventArtwork', EventArtworkSchema)
