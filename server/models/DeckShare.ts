import mongoose, { Schema, type Model } from 'mongoose'

/**
 * A deck a player lets another one look at once, from the chat (see server/utils/deckShares).
 * It names the deck; its cards are read when it is opened.
 */
export interface IDeckShare {
  from: string
  fromKey: string
  toKey: string
  commanderNameKey: string
  /** Set by the one look there is. */
  openedAt?: Date
  createdAt: Date
}

/** A deck nobody looked at can no longer be opened after this long. */
export const DECK_SHARE_LIFETIME_S = 7 * 24 * 60 * 60

const DeckShareSchema = new Schema<IDeckShare>({
  from: { type: String, required: true },
  fromKey: { type: String, required: true },
  toKey: { type: String, required: true },
  commanderNameKey: { type: String, required: true },
  openedAt: { type: Date },
  createdAt: { type: Date, required: true, default: Date.now },
}, { collection: 'deckshares', versionKey: false })

DeckShareSchema.index({ createdAt: 1 }, { expireAfterSeconds: DECK_SHARE_LIFETIME_S })

export const DeckShare: Model<IDeckShare> =
  mongoose.models.DeckShare ?? mongoose.model<IDeckShare>('DeckShare', DeckShareSchema)
