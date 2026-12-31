import mongoose, { Schema, type Model } from 'mongoose'
import type { CardpoolCardRecord } from '~/utils/cardpool'

interface ICardpool {
  playerName: string
  playerNameKey: string
  /**
   * One entry per physical copy. Older pools still hold plain names; they are
   * read through normalizeStoredCards and rewritten as objects on the next change.
   */
  cards: CardpoolCardRecord[]
  /** Bumped on every write; guards read-modify-write updates (see mutateCardpool). */
  revision?: number
}

export const CardPrintingSchema = new Schema(
  {
    id: { type: String },
    set: { type: String, required: true },
    collectorNumber: { type: String },
  },
  { _id: false },
)

const CardpoolCardSchema = new Schema(
  {
    name: { type: String, required: true },
    printing: { type: CardPrintingSchema, default: undefined },
    // looster | draft | initial | irregular | shop, see CardSource
    source: { type: String },
    // Irregular copy waiting for an admin's confirmation: kept out of decks.
    irregular: { type: Boolean },
    // Foil copy, chosen by the owner.
    foil: { type: Boolean },
    // When the owner marked it foil; admins can ask for proof (GET /api/admin/foils).
    foilAt: { type: Date },
    purchaseId: { type: String },
    claimed: { type: Boolean },
  },
  { _id: false },
)

const CardpoolSchema = new Schema<ICardpool>(
  {
    playerName: { type: String, required: true },
    playerNameKey: { type: String, required: true, unique: true },
    cards: { type: [CardpoolCardSchema], default: [] },
    revision: { type: Number, default: 0 },
  },
  { collection: 'cardpools', timestamps: true },
)

export const Cardpool: Model<ICardpool> =
  mongoose.models.Cardpool ?? mongoose.model<ICardpool>('Cardpool', CardpoolSchema)
