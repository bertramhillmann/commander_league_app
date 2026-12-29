import mongoose, { Schema, type Model } from 'mongoose'
import { GameCommentSchema, type IGameComment } from './Game'

export interface IPendingGamePlayer {
  name: string
  commander: string
  placement: number
  eliminations: number | null
  eliminatedBy: string | null
  commanderCasts: number | null
}

/**
 * A paper game a player entered, waiting for an admin. It is kept apart from the
 * games on purpose: nothing that counts games (ratings, L-Points, deadlines,
 * reminders) can see it. Approving it makes it a Game and removes it here.
 */
export interface IPendingGame {
  submittedBy: string
  submittedByKey: string
  date: Date
  players: IPendingGamePlayer[]
  comments?: IGameComment[]
  createdAt: Date
}

const PendingGamePlayerSchema = new Schema<IPendingGamePlayer>(
  {
    name: { type: String, required: true },
    commander: { type: String, required: true },
    placement: { type: Number, required: true, min: 1 },
    eliminations: { type: Number, default: null },
    eliminatedBy: { type: String, default: null },
    commanderCasts: { type: Number, default: null },
  },
  { _id: false },
)

const PendingGameSchema = new Schema<IPendingGame>({
  submittedBy: { type: String, required: true },
  submittedByKey: { type: String, required: true, index: true },
  date: { type: Date, required: true },
  players: { type: [PendingGamePlayerSchema], required: true },
  comments: { type: [GameCommentSchema], default: undefined },
  createdAt: { type: Date, required: true, default: Date.now },
}, { collection: 'pendingGames', versionKey: false })

export const PendingGame: Model<IPendingGame> =
  mongoose.models.PendingGame ?? mongoose.model<IPendingGame>('PendingGame', PendingGameSchema)
