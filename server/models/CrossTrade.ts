import mongoose, { Schema, type Model, type Types } from 'mongoose'
import { CardPrintingSchema } from './Cardpool'
import type { CardPrinting } from '~/utils/cardpool'

// A cross trade (@resolve-wants, see utils/crossTrades): several players, one confirmation each.
// Its cards and L-Points never change once proposed; when everyone confirmed it splits into
// ordinary completed trades (tradeIds), which is where cards and L-Points are counted from then on.

export type CrossTradeEventKind = 'created' | 'confirmed' | 'unconfirmed' | 'completed' | 'cancelled'

export interface ICrossTradeCard {
  name: string
  printing?: CardPrinting
  /** Value in cents when it was proposed; null when unknown. */
  valueCents: number | null
}

export interface ICrossTrade {
  _id: Types.ObjectId
  /** The player who asked (@resolve-wants). */
  createdBy: string
  createdByKey: string
  /** In the order they show; the one asking first. */
  participants: Array<{ name: string, nameKey: string, confirmed: boolean }>
  transfers: Array<{ fromKey: string, toKey: string, card: ICrossTradeCard }>
  /** The two-player trades it splits into, with their L-Points. */
  pairs: Array<{ aKey: string, bKey: string, aGives: ICrossTradeCard[], bGives: ICrossTradeCard[], aPays: number, bPays: number }>
  /** The player paid in L-Points only, if any. */
  sellerKey?: string
  status: 'open' | 'closed'
  outcome?: 'completed' | 'cancelled'
  closedBy?: string
  closedAt?: Date
  /** The completed two-player trades, once it completed. */
  tradeIds?: string[]
  lastEvent?: { kind: CrossTradeEventKind, actor: string, actorKey: string, detail?: string }
  createdAt?: Date
  updatedAt?: Date
}

const CardSchema = new Schema(
  {
    name: { type: String, required: true },
    printing: { type: CardPrintingSchema, default: undefined },
    valueCents: { type: Number, default: null },
  },
  { _id: false },
)

const CrossTradeSchema = new Schema<ICrossTrade>(
  {
    createdBy: { type: String, required: true },
    createdByKey: { type: String, required: true },
    participants: {
      type: [new Schema({
        name: { type: String, required: true },
        nameKey: { type: String, required: true },
        confirmed: { type: Boolean, default: false },
      }, { _id: false })],
      default: [],
    },
    transfers: {
      type: [new Schema({
        fromKey: { type: String, required: true },
        toKey: { type: String, required: true },
        card: { type: CardSchema, required: true },
      }, { _id: false })],
      default: [],
    },
    pairs: {
      type: [new Schema({
        aKey: { type: String, required: true },
        bKey: { type: String, required: true },
        aGives: { type: [CardSchema], default: [] },
        bGives: { type: [CardSchema], default: [] },
        aPays: { type: Number, default: 0, min: 0 },
        bPays: { type: Number, default: 0, min: 0 },
      }, { _id: false })],
      default: [],
    },
    sellerKey: { type: String },
    status: { type: String, enum: ['open', 'closed'], default: 'open' },
    outcome: { type: String, enum: ['completed', 'cancelled'] },
    closedBy: { type: String },
    closedAt: { type: Date },
    tradeIds: { type: [String], default: undefined },
    lastEvent: {
      type: new Schema({
        kind: { type: String, required: true },
        actor: { type: String, required: true },
        actorKey: { type: String, required: true },
        detail: { type: String },
      }, { _id: false }),
      default: undefined,
    },
  },
  { collection: 'crosstrades', timestamps: true },
)

CrossTradeSchema.index({ 'participants.nameKey': 1, status: 1 })

export const CrossTrade: Model<ICrossTrade> =
  mongoose.models.CrossTrade ?? mongoose.model<ICrossTrade>('CrossTrade', CrossTradeSchema)
