import mongoose, { Schema, type Model } from 'mongoose'
import type { ShopReturnStatus } from '~/utils/shopReturns'

/**
 * A player's request to return a shop purchase, and the admin's decision. The
 * purchase itself carries the request too (returnRequest) while it exists; a
 * confirmed return removes the purchase, so this keeps what was returned.
 */
export interface IShopReturn {
  /** Internal name of the player. */
  player: string
  playerKey: string
  purchaseId: string
  /** The purchase as it was when the return was asked for. */
  purchase: {
    name: string
    type: string
    cost: number
    set: string
    setName: string
    date: Date
    priceEuro: number
  }
  status: ShopReturnStatus
  requestedAt: Date
  decidedAt?: Date
  decidedBy?: string
  note?: string
  /** Decks a returned card left (its last copy went). */
  decks?: string[]
}

const ShopReturnSchema = new Schema<IShopReturn>({
  player: { type: String, required: true },
  playerKey: { type: String, required: true },
  purchaseId: { type: String, required: true },
  purchase: {
    type: new Schema({
      name: { type: String, required: true },
      type: { type: String, required: true },
      cost: { type: Number, default: 0 },
      set: { type: String, default: '' },
      setName: { type: String, default: '' },
      date: { type: Date },
      priceEuro: { type: Number, default: 0 },
    }, { _id: false }),
    required: true,
  },
  status: { type: String, enum: ['pending', 'processing', 'confirmed', 'denied'], required: true },
  requestedAt: { type: Date, required: true },
  decidedAt: { type: Date },
  decidedBy: { type: String },
  note: { type: String },
  decks: { type: [String], default: undefined },
}, { collection: 'shopreturns', versionKey: false })

ShopReturnSchema.index({ status: 1, requestedAt: -1 })
ShopReturnSchema.index({ purchaseId: 1, status: 1 })

export const ShopReturn: Model<IShopReturn> =
  mongoose.models.ShopReturn ?? mongoose.model<IShopReturn>('ShopReturn', ShopReturnSchema)
