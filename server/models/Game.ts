import mongoose, { Schema, Document, Model } from 'mongoose'
import { GAME_COMMENT_MAX } from '~/utils/gameComments'
import { leagueYearForDate } from '~/utils/leagueSettings'
import { MAX_RECORDED_PLAYERS, MIN_RECORDED_PLAYERS, PLAY_ZONES, type PlayZone } from '~/utils/play'

// Statistics recorded by the online table (/play/table); games entered by hand have none.
export interface IGameCommanderStats {
  name: string
  /** Play time (see IGamePlayStats.durationMs) the commander spent in each zone; null when tracking began mid-game. */
  zoneMs: Record<PlayZone, number> | null
  /** Commander damage it had dealt by the end, per player hit. */
  damageTo: { player: string, amount: number }[]
  damageDealt: number
  /** Times it was cast (its commander tax counter at the end); games recorded before it have none. */
  casts?: number | null
}

export interface IGamePlayerPlayStats {
  /** Cards drawn during the game, opening hands and mulligans not counted; null when tracking began mid-game. */
  cardsDrawn: number | null
  graveyardSize: number
  /**
   * Where the player sat in the turn order: 1 took the game's first turn, 2 the next and so on.
   * Saved for checking whether going first wins more often. Games recorded before it have none.
   */
  turnOrder?: number | null
  commanders: IGameCommanderStats[]
  // Counted by the table while the game ran (server/utils/playTally). Games recorded before it,
  // and games whose counting began mid-game, have none.
  mulligans?: number | null
  /** Turns taken, and the play time spent on them in total and on the longest one. */
  turnsTaken?: number | null
  turnMs?: number | null
  longestTurnMs?: number | null
  /** Life lost and gained, commander damage included; biggestHit: most life lost in one change. */
  lifeLost?: number | null
  lifeGained?: number | null
  biggestHit?: number | null
  lowestLife?: number | null
  /** Cards put from hand or command zone onto the stack or battlefield, lands apart. */
  spellsCast?: number | null
  landsPlayed?: number | null
  tokensCreated?: number | null
  /** Cards looked at by scry and surveil. */
  cardsLooked?: number | null
  /** Library searches, fetching a basic land included. */
  searches?: number | null
  /** Times one of the player's commanders left the battlefield. */
  commanderRemovals?: number | null
  /** The player's own turn in which one of their commanders first came onto the battlefield; null if none did. */
  commanderTurn?: number | null
  /** Lands the player tapped. */
  landsTapped?: number | null
  /** Basic Swamps the player tapped (DARK RITUAL). */
  swampsTapped?: number | null
  /** Creature tokens the player removed from the battlefield (SKULLCLAMP). */
  tokensDeleted?: number | null
  /** 1: the player locked their life before any other player changed it (THE UNTOUCHABLE). */
  lifeLockedFirst?: number | null
  /** Rare and mythic cards the player had on the stack or battlefield (NO SECRET INGREDIENT); null before it was kept. */
  raresPlayed?: number | null
  /** 1: attacked three different players in three turns in a row, one each turn (NOW WE SHALL HAVE PEACE). */
  peaceMarch?: number | null
  /** 1: attacked all three others in the turn the game ended in (PEACE WAS NEVER AN OPTION). */
  warMarch?: number | null
  /** Times one of the player's commanders went back to the command zone. */
  commanderReturns?: number | null
  /** The player's own cards (no tokens) put into their graveyard. */
  graveyardCards?: number | null
  /** Pixels the player dragged cards across their own battlefield. */
  fieldDragPx?: number | null
}

export interface IGamePlayStats {
  startedAt: Date
  /** When one player was left in the game, or else the last action anyone took. */
  endedAt: Date
  /**
   * Play time: real time with every pause taken out. A gap between two interactions (actions or
   * cursor movement) counts for at most a minute. Null when tracking began mid-game.
   */
  durationMs: number | null
  turns: number
}

export interface IGamePlayer {
  name: string
  commander: string
  placement: number
  points: number | null
  eliminations: number | null
  // Name of the player who eliminated this one, when it was recorded.
  eliminatedBy?: string | null
  commanderCasts: number | null
  playStats?: IGamePlayerPlayStats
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

/** Commentary a player wrote before the game was saved; see ~/utils/gameComments. */
export interface IGameComment {
  author: string
  text: string
  createdAt: Date
}

export interface IGame extends Document {
  gameId: string
  sourceTableId?: string
  date: Date
  /** League year the game belongs to; set from the game's date when it is added. */
  league?: number
  hidden: boolean
  players: IGamePlayer[]
  playStats?: IGamePlayStats
  comments?: IGameComment[]
}

const ZoneTimeSchema = new Schema<Record<PlayZone, number>>(
  Object.fromEntries(Object.keys(PLAY_ZONES).map(zone => [zone, { type: Number, default: 0 }])),
  { _id: false }
)

const CommanderStatsSchema = new Schema<IGameCommanderStats>(
  {
    name: { type: String, required: true },
    zoneMs: { type: ZoneTimeSchema, default: null },
    damageTo: {
      type: [{ _id: false, player: { type: String, required: true }, amount: { type: Number, required: true } }],
      default: [],
    },
    damageDealt: { type: Number, default: 0 },
    casts: { type: Number, default: null },
  },
  { _id: false }
)

// The table's per-player counts (see IGamePlayerPlayStats); null for games without them.
const TALLY_FIELDS = [
  'mulligans', 'turnsTaken', 'turnMs', 'longestTurnMs', 'lifeLost', 'lifeGained', 'biggestHit', 'lowestLife',
  'spellsCast', 'landsPlayed', 'tokensCreated', 'cardsLooked', 'searches', 'commanderRemovals',
  'commanderTurn', 'landsTapped', 'commanderReturns', 'graveyardCards', 'fieldDragPx', 'swampsTapped', 'tokensDeleted', 'lifeLockedFirst', 'raresPlayed', 'peaceMarch', 'warMarch',
] as const

const PlayerPlayStatsSchema = new Schema<IGamePlayerPlayStats>(
  {
    cardsDrawn: { type: Number, default: null },
    graveyardSize: { type: Number, default: 0 },
    turnOrder: { type: Number, default: null },
    commanders: { type: [CommanderStatsSchema], default: [] },
    ...Object.fromEntries(TALLY_FIELDS.map(field => [field, { type: Number, default: null }])),
  },
  { _id: false }
)

const GamePlayStatsSchema = new Schema<IGamePlayStats>(
  {
    startedAt: { type: Date, required: true },
    endedAt: { type: Date, required: true },
    durationMs: { type: Number, default: null },
    turns: { type: Number, required: true },
  },
  { _id: false }
)

const GamePlayerSchema = new Schema<IGamePlayer>(
  {
    name: { type: String, required: true },
    commander: { type: String, required: true },
    placement: { type: Number, required: true, min: 1 },
    points: { type: Number, default: null },
    eliminations: { type: Number, default: null },
    eliminatedBy: { type: String, default: null },
    commanderCasts: { type: Number, default: null },
    playStats: { type: PlayerPlayStatsSchema, default: undefined },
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

export const GameCommentSchema = new Schema<IGameComment>(
  {
    author: { type: String, required: true },
    text: { type: String, required: true, maxlength: GAME_COMMENT_MAX },
    createdAt: { type: Date, required: true, default: Date.now },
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
    // A league game has 3 to 5 players; no other game is ever saved.
    players: {
      type: [GamePlayerSchema],
      required: true,
      validate: {
        validator: (players: unknown[]) => Array.isArray(players)
          && players.length >= MIN_RECORDED_PLAYERS && players.length <= MAX_RECORDED_PLAYERS,
        message: `A game needs ${MIN_RECORDED_PLAYERS} to ${MAX_RECORDED_PLAYERS} players.`,
      },
    },
    playStats: { type: GamePlayStatsSchema, default: undefined },
    comments: { type: [GameCommentSchema], default: undefined },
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
