import mongoose, { Schema, type Model } from 'mongoose'

/** A game night a player proposed on the Events page (utils/gameNights). Not an official league event. */
export interface IGameNight {
  title: string
  /** YYYY-MM-DD, German day. */
  date: string
  /** Internal name of the player who proposed it. */
  author: string
  authorKey: string
  /** In the order they signed up; the proposer first. `from`: HH:MM German time. */
  attendees: { name: string, nameKey: string, from: string, joinedAt: Date }[]
  createdAt?: Date
  updatedAt?: Date
}

const GameNightSchema = new Schema<IGameNight>(
  {
    title: { type: String, required: true },
    date: { type: String, required: true },
    author: { type: String, required: true },
    authorKey: { type: String, required: true },
    attendees: {
      type: [{
        _id: false,
        name: { type: String, required: true },
        nameKey: { type: String, required: true },
        from: { type: String, required: true },
        joinedAt: { type: Date, required: true },
      }],
      default: [],
    },
  },
  { collection: 'gameNights', timestamps: true },
)

GameNightSchema.index({ date: 1 })

export const GameNight: Model<IGameNight> =
  mongoose.models.GameNight ?? mongoose.model<IGameNight>('GameNight', GameNightSchema)
