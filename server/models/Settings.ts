import mongoose, { Document, Model, Schema } from 'mongoose'
import type { LeagueEvents } from '~/utils/leagueEvents'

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
    /** The price follows the number of players (server/utils/loosterCost.ts). */
    autoLoosterCost?: boolean
    /** Percent (0–100) of a Looster's euro price that goes to the prize pool. */
    loosterPrizePoolShare?: number
    commanderSlot2Cost?: number
    commanderSlot3Cost?: number
    /** On sale from the start of `season`, or from `date` (YYYY-MM-DD) when one is set. */
    commanderSlot2Release?: { season?: number, date?: string }
    commanderSlot3Release?: { season?: number, date?: string }
    standardSetsOnly?: boolean
  }
  /**
   * The shop's single cards (server/utils/shopCards.ts). Outside of `shop`: pages
   * get them from /api/shop/cards, which needs a signed-in player.
   */
  shopCards?: Array<{ name: string, cost: number, season: number }>
  /** Starting booster displays: see utils/starterSets.ts. */
  starter?: {
    sets?: Array<{ set: string, name: string, boosters: number, playBoosters: boolean, cover?: string }>
    leagueStart?: boolean
  }
  /** Draft / sealed events and free dates: see utils/leagueEvents.ts. */
  dates?: Partial<LeagueEvents>
  /**
   * The league's Discord server (utils/discord.ts). Not part of the public
   * /api/settings: signed-in players get it from /api/discord.
   */
  discord?: { url?: string }
  /** Demonstration mode: show the games of league `year` instead of the league window. */
  demo?: {
    enabled?: boolean
    year?: number | null
  }
  /**
   * Rating exceptions per player name key (utils/leagueSettings: PlayerRatingExceptions).
   * Set from the admin page "Players"; the settings page never touches them.
   */
  ratingExceptions?: Record<string, { seasons?: number[], commanders?: string[], colors?: string[] }>
  /** Set codes (lower case) whose cards never go into a cardpool. */
  bannedSets?: string[]
  /** Last day for a new player's first counting game (utils/leagueSettings: DEFAULT_FIRST_GAME_UNTIL). */
  joining?: { firstGameUntil?: string }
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
    shopCards: { type: Schema.Types.Mixed, default: undefined },
    starter: { type: Schema.Types.Mixed, default: undefined },
    dates: { type: Schema.Types.Mixed, default: undefined },
    discord: { type: Schema.Types.Mixed, default: undefined },
    demo: { type: Schema.Types.Mixed, default: undefined },
    ratingExceptions: { type: Schema.Types.Mixed, default: undefined },
    bannedSets: { type: [String], default: undefined },
    joining: { type: Schema.Types.Mixed, default: undefined },
  },
  { timestamps: true },
)

export const Settings: Model<ISettings> =
  mongoose.models.Settings ?? mongoose.model<ISettings>('Settings', SettingsSchema)
