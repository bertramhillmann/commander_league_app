import mongoose, { Schema, type Model } from 'mongoose'

/** A card a player would like to have, from another player's cardpool. */
export interface IWantlistCard {
  name: string
  /** cardNameKey(name): cards are matched by it. */
  nameKey: string
  addedAt: Date
}

interface IWantlist {
  playerName: string
  playerNameKey: string
  cards: IWantlistCard[]
}

const WantlistCardSchema = new Schema(
  {
    name: { type: String, required: true },
    nameKey: { type: String, required: true },
    addedAt: { type: Date, default: Date.now },
  },
  { _id: false },
)

const WantlistSchema = new Schema<IWantlist>(
  {
    playerName: { type: String, required: true },
    playerNameKey: { type: String, required: true, unique: true },
    cards: { type: [WantlistCardSchema], default: [] },
  },
  { collection: 'wantlists', timestamps: true },
)

export const Wantlist: Model<IWantlist> =
  mongoose.models.Wantlist ?? mongoose.model<IWantlist>('Wantlist', WantlistSchema)
