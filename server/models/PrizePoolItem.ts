import mongoose, { Schema, type Document, type Model } from 'mongoose'

export interface IPrizePoolItem extends Document {
  playerName: string
  description: string
  priceEuro: number
  /** 'en' or 'de': German and English copies are different products. */
  language: 'en' | 'de'
  date: Date
  /** Items several players contributed together: who paid how much of priceEuro. */
  shares?: Array<{ playerName: string, amountEuro: number }>
  sourceKey?: string
  createdAt: Date
  updatedAt: Date
}

const PrizePoolItemSchema = new Schema<IPrizePoolItem>(
  {
    playerName: { type: String, required: true, index: true },
    description: { type: String, required: true, trim: true },
    priceEuro: { type: Number, required: true, min: 0, max: 199.99 },
    language: { type: String, enum: ['en', 'de'], default: 'en' },
    date: { type: Date, required: true, default: Date.now, index: true },
    shares: {
      type: [{ _id: false, playerName: { type: String, required: true }, amountEuro: { type: Number, required: true, min: 0 } }],
      default: undefined,
    },
    sourceKey: { type: String, sparse: true, unique: true },
  },
  { timestamps: true },
)

export const PrizePoolItem: Model<IPrizePoolItem> =
  mongoose.models.PrizePoolItem ?? mongoose.model<IPrizePoolItem>('PrizePoolItem', PrizePoolItemSchema)
