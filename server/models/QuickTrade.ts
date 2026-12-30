import mongoose, { Schema, type Model } from 'mongoose'
import { CardPrintingSchema } from './Cardpool'
import type { TradeCard } from '~/utils/cardpool'
import type { QuickTradeStatus } from '~/utils/quickTrade'

/**
 * A quick trade offered in the chat (see server/utils/quickTrades). Kept, unlike the chat's
 * messages, so that only what its writer really offered can be accepted, and only once.
 */
export interface IQuickTrade {
  from: string
  fromKey: string
  to: string
  toKey: string
  /** What `from` gives. */
  offeredCards: TradeCard[]
  offeredPoints: number
  /** What `to` gives. */
  requestedCards: TradeCard[]
  requestedPoints: number
  status: Exclude<QuickTradeStatus, 'expired'>
  /** The completed trade, once accepted. */
  tradeId?: string
  createdAt: Date
}

/** An offer nobody answered is gone after this long. */
export const QUICK_TRADE_LIFETIME_S = 7 * 24 * 60 * 60

const QuickTradeCardSchema = new Schema(
  {
    name: { type: String, required: true },
    printing: { type: CardPrintingSchema, default: undefined },
    foil: { type: Boolean },
  },
  { _id: false },
)

const QuickTradeSchema = new Schema<IQuickTrade>({
  from: { type: String, required: true },
  fromKey: { type: String, required: true },
  to: { type: String, required: true },
  toKey: { type: String, required: true },
  offeredCards: { type: [QuickTradeCardSchema], default: [] },
  offeredPoints: { type: Number, default: 0, min: 0 },
  requestedCards: { type: [QuickTradeCardSchema], default: [] },
  requestedPoints: { type: Number, default: 0, min: 0 },
  status: { type: String, enum: ['open', 'accepted', 'declined', 'withdrawn'], default: 'open' },
  tradeId: { type: String },
  createdAt: { type: Date, required: true, default: Date.now },
}, { collection: 'quicktrades', versionKey: false })

QuickTradeSchema.index({ createdAt: 1 }, { expireAfterSeconds: QUICK_TRADE_LIFETIME_S })

export const QuickTrade: Model<IQuickTrade> =
  mongoose.models.QuickTrade ?? mongoose.model<IQuickTrade>('QuickTrade', QuickTradeSchema)
