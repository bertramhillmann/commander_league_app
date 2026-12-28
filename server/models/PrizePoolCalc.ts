import mongoose, { Schema, type Document, type Model } from 'mongoose'
import type { PrizePoolAdminState } from '~/utils/prizePoolAdmin'

/** One document: rules, player settings, market prices and the prize-giving (admin page "Prize Pool"). */
export interface IPrizePoolCalc extends Document, PrizePoolAdminState {
  key: string
  /** Counts the changes, so two admins never overwrite each other (server/utils/prizePoolCalc). */
  revision: number
}

const PrizePoolCalcSchema = new Schema<IPrizePoolCalc>(
  {
    key: { type: String, required: true, unique: true, default: 'league' },
    revision: { type: Number, required: true, default: 0 },
    rules: { type: Schema.Types.Mixed, default: undefined },
    valuationDate: { type: String, default: '' },
    players: { type: [Schema.Types.Mixed], default: [] } as any,
    prices: { type: [Schema.Types.Mixed], default: [] } as any,
    ceremony: { type: Schema.Types.Mixed, default: null },
  },
  { timestamps: true, minimize: false },
)

export const PrizePoolCalc: Model<IPrizePoolCalc> =
  mongoose.models.PrizePoolCalc ?? mongoose.model<IPrizePoolCalc>('PrizePoolCalc', PrizePoolCalcSchema)
