import mongoose, { Schema, Document, Model } from 'mongoose'
import { leagueYearForDate } from '~/utils/leagueSettings'

export interface IGamePlayer {
  name: string
  commander: string
  placement: number
  points: number | null
  eliminations: number | null
  // Name of the player who eliminated this one, when it was recorded.
  eliminatedBy?: string | null
  commanderCasts: number | null
  decklist: {
    deckId: string
    name: string
    owner: string
    url: string
    cards: {
      name: string
      quantity: number
      categories: string[]
    }[]
  } | null
}

export interface IGame extends Document {
  gameId: string
  sourceTableId?: string
  date: Date
  /** League year the game belongs to; set from the game's date when it is added. */
  league?: number
  hidden: boolean
  players: IGamePlayer[]
}

const GamePlayerSchema = new Schema<IGamePlayer>(
  {
    name: { type: String, required: true },
    commander: { type: String, required: true },
    placement: { type: Number, required: true, min: 1 },
    points: { type: Number, default: null },
    eliminations: { type: Number, default: null },
    eliminatedBy: { type: String, default: null },
    commanderCasts: { type: Number, default: null },
    decklist: {
      type: {
        deckId: { type: String, required: true },
        name: { type: String, required: true },
        owner: { type: String, default: '' },
        url: { type: String, required: true },
        cards: {
          type: [{
            name: { type: String, required: true },
            quantity: { type: Number, required: true },
            categories: { type: [String], default: [] },
          }],
          default: [],
        },
      },
      default: null,
    },
  },
  { _id: false }
)

const GameSchema = new Schema<IGame>(
  {
    gameId: { type: String, required: true, unique: true },
    sourceTableId: { type: String, unique: true, sparse: true },
    date: { type: Date, required: true, default: Date.now },
    league: { type: Number, index: true },
    hidden: { type: Boolean, required: true, default: false, index: true },
    players: { type: [GamePlayerSchema], required: true },
  },
  { timestamps: true }
)

// Every new game is flagged with the league (year) of its date.
GameSchema.pre('validate', function () {
  if (this.league == null && this.date) {
    this.league = leagueYearForDate(this.date) ?? undefined
  }
})

export const Game: Model<IGame> =
  mongoose.models.Game ?? mongoose.model<IGame>('Game', GameSchema)
