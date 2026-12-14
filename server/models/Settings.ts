import mongoose, { Document, Model, Schema } from 'mongoose'

export interface ISettings extends Document {
  key: string
  points?: Record<string, Array<{ points: number; lPoints: number }>>
  playerRating?: {
    provisionalGames?: number
    activityGamesForMax?: number
    topCommandersForAverageMmr?: number
    minimumGamesForAverageCommanderMmr?: number
    missingCommanderMmr?: number
    usePeakCommanderMmrForAverage?: boolean
    lPointMmrModifier?: {
      enabled?: boolean
    }
    commanderMMRPointModifier?: {
      enabled?: boolean
      maxModifierPercent?: number
    }
    weights?: Record<string, number>
  }
  /** Only `seasonalRanking` is still read; the name is kept for existing documents. */
  standings?: {
    seasonalRanking?: {
      enabled?: boolean
      leagueStartDate?: string
      leagueEndDate?: string
      seasonCount?: number
      seasonStartDates?: string[]
    }
  }
  shop?: {
    loosterCost?: number
    commanderSlot2Cost?: number
    commanderSlot3Cost?: number
    standardSetsOnly?: boolean
  }
  /** Starting booster displays: see utils/starterSets.ts. */
  starter?: {
    sets?: Array<{ set: string, name: string, boosters: number, playBoosters: boolean, cover?: string }>
    leagueStart?: boolean
  }
  /** Demonstration mode: show the games of league `year` instead of the league window. */
  demo?: {
    enabled?: boolean
    year?: number | null
  }
  createdAt: Date
  updatedAt: Date
}

const SettingsSchema = new Schema<ISettings>(
  {
    key: { type: String, required: true, unique: true, index: true, default: 'league' },
    points: { type: Schema.Types.Mixed, default: undefined },
    playerRating: { type: Schema.Types.Mixed, default: undefined },
    standings: { type: Schema.Types.Mixed, default: undefined },
    shop: { type: Schema.Types.Mixed, default: undefined },
    starter: { type: Schema.Types.Mixed, default: undefined },
    demo: { type: Schema.Types.Mixed, default: undefined },
  },
  { timestamps: true },
)

export const Settings: Model<ISettings> =
  mongoose.models.Settings ?? mongoose.model<ISettings>('Settings', SettingsSchema)
