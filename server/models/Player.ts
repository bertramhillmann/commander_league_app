import mongoose, { Schema, Document, Model } from 'mongoose'

export interface IPlayerPurchase {
  name: string
  type: string
  cost: number
  set: string
  set_name: string
  cards: string[]
  cardPrintings?: {
    name: string
    scryfallUrl: string
    setCode: string
  }[]
  date: Date
  priceEuro: number
  createdAt?: Date
  updatedAt?: Date
}

export interface IPlayer extends Document {
  name: string
  nameKey: string
  purchases: IPlayerPurchase[]
  // Image URL shown behind the player's battlefield at the Commander table.
  playmat?: string
  // Taps their cards at the Commander table to the left (-90°) instead of the right.
  tapLeft?: boolean
  createdAt: Date
  updatedAt: Date
}

const PlayerPurchaseSchema = new Schema<IPlayerPurchase>(
  {
    name: { type: String, required: true },
    type: { type: String, required: true },
    cost: { type: Number, required: true, default: 0 },
    // Upgrades such as Commander slots do not belong to a card set.
    set: { type: String, default: '' },
    set_name: { type: String, default: '' },
    cards: { type: [String], default: [] },
    cardPrintings: {
      type: [{
        name: { type: String, required: true },
        scryfallUrl: { type: String, required: true },
        setCode: { type: String, default: '' },
      }],
      default: [],
    },
    date: { type: Date, required: true, default: Date.now },
    priceEuro: { type: Number, required: true, default: 0 },
  },
  { _id: true, timestamps: true }
)

const PlayerSchema = new Schema<IPlayer>(
  {
    name: { type: String, required: true, unique: true, index: true },
    nameKey: { type: String, required: true, unique: true, index: true },
    purchases: { type: [PlayerPurchaseSchema], default: [] },
    playmat: { type: String, default: '' },
    tapLeft: { type: Boolean, default: false },
  },
  { timestamps: true }
)

export const Player: Model<IPlayer> =
  mongoose.models.Player ?? mongoose.model<IPlayer>('Player', PlayerSchema)
