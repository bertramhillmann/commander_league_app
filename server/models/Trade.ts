import mongoose, { Schema, type Model, type Types } from 'mongoose'
import { CardPrintingSchema } from './Cardpool'
import type { TradeCard, TradeOutcome, TradeStatus } from '~/utils/cardpool'

/** What happened last; the notification plugin turns it into a message for the other player. */
export type TradeEventKind =
  | 'created'
  | 'card-added'
  /**
   * Own cards put into the trade for the other player (see api/trades/offer), or own
   * L-Points as the first thing in a trade opened empty (see api/trades/empty).
   */
  | 'offered'
  | 'card-offered'
  | 'card-removed'
  /** L-Points put into the trade (or their amount changed), and taken out again. */
  | 'points-offered'
  | 'points-removed'
  | 'comment'
  | 'confirmed'
  | 'unconfirmed'
  | 'completed'
  | 'cancelled'
  /** Cards handed over in person (see sendPaperTrade); paper-matched when they answer the other player's. */
  | 'paper'
  | 'paper-matched'
  /** A player marked their half of a completed trade as handed over or sent (see api/trades/[id]/exchanged). */
  | 'exchanged'

export interface TradeEvent {
  kind: TradeEventKind
  actor: string
  actorKey: string
  /** Card name, comment excerpt, … depending on kind. */
  detail?: string
}

export interface ITradeComment {
  _id: Types.ObjectId
  author: string
  authorKey: string
  text: string
  createdAt: Date
}

export interface ITrade {
  /** The player who opened the trade (asked first). */
  requester: string
  requesterKey: string
  /** The player first asked. */
  owner: string
  ownerKey: string
  /** Cards the owner gives the requester. */
  requestedCards: TradeCard[]
  /** Cards the requester gives the owner. */
  offeredCards: TradeCard[]
  /** L-Points the owner gives the requester. */
  requestedPoints?: number
  /** L-Points the requester gives the owner. */
  offeredPoints?: number
  status: TradeStatus
  outcome?: TradeOutcome
  closedBy?: string
  closedAt?: Date
  requesterConfirmed?: boolean
  ownerConfirmed?: boolean
  /** Goes up when the cards or L-Points change, so a confirmation is for what the player saw. */
  revision?: number
  comments?: ITradeComment[]
  lastEvent?: TradeEvent
  /** Cards changed hands in person: at least one side was scanned and moved at once (see server/utils/paperTrades). */
  paper?: boolean
  /**
   * Whether each player physically handed over or sent the cards they give in a completed
   * online trade. Set false when the trade settles, for each side that gives cards; unset
   * where there is nothing to hand over (no cards, a Paper Trade Cards half, older trades).
   */
  requesterExchanged?: boolean
  ownerExchanged?: boolean
  /**
   * Opened empty (api/trades/empty), without a lastEvent: until something happens in it, only
   * its requester sees it, and the other player gets no missive. Cancelled then, it is deleted.
   */
  silent?: boolean
  /** Seeded test data (scripts/seedDemoTrades.mjs); removable in one go. */
  demo?: boolean
  /** One of the trades a completed cross trade split into (see models/CrossTrade). */
  crossTradeId?: string
  createdAt?: Date
  updatedAt?: Date
}

const TradeCardSchema = new Schema(
  {
    name: { type: String, required: true },
    printing: { type: CardPrintingSchema, default: undefined },
    foil: { type: Boolean },
  },
  { _id: false },
)

const TradeCommentSchema = new Schema(
  {
    author: { type: String, required: true },
    authorKey: { type: String, required: true },
    text: { type: String, required: true },
    createdAt: { type: Date, default: Date.now },
  },
)

const TradeEventSchema = new Schema(
  {
    kind: { type: String, required: true },
    actor: { type: String, required: true },
    actorKey: { type: String, required: true },
    detail: { type: String },
  },
  { _id: false },
)

const TradeSchema = new Schema<ITrade>(
  {
    requester: { type: String, required: true },
    requesterKey: { type: String, required: true },
    owner: { type: String, required: true },
    ownerKey: { type: String, required: true },
    requestedCards: { type: [TradeCardSchema], default: [] },
    offeredCards: { type: [TradeCardSchema], default: [] },
    requestedPoints: { type: Number, default: 0, min: 0 },
    offeredPoints: { type: Number, default: 0, min: 0 },
    status: { type: String, enum: ['open', 'closed'], default: 'open' },
    outcome: { type: String, enum: ['completed', 'cancelled'] },
    closedBy: { type: String },
    closedAt: { type: Date },
    requesterConfirmed: { type: Boolean, default: false },
    ownerConfirmed: { type: Boolean, default: false },
    revision: { type: Number, default: 0 },
    comments: { type: [TradeCommentSchema], default: [] },
    lastEvent: { type: TradeEventSchema, default: undefined },
    paper: { type: Boolean },
    requesterExchanged: { type: Boolean },
    ownerExchanged: { type: Boolean },
    silent: { type: Boolean },
    demo: { type: Boolean },
    crossTradeId: { type: String },
  },
  { collection: 'trades', timestamps: true },
)

TradeSchema.index({ requesterKey: 1, status: 1 })
TradeSchema.index({ ownerKey: 1, status: 1 })

export const Trade: Model<ITrade> =
  mongoose.models.Trade ?? mongoose.model<ITrade>('Trade', TradeSchema)
