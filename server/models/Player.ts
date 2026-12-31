import mongoose, { Schema, Document, Model } from 'mongoose'

export interface IPlayerPurchase {
  name: string
  type: string
  cost: number
  set: string
  set_name: string
  cards: string[]
  cardPrintings?: {
    name: string
    scryfallUrl: string
    setCode: string
  }[]
  date: Date
  priceEuro: number
  /** Looster: its cards' market value in cents, saved whenever they change (see server/utils/loosterValues.ts). */
  pullValueCents?: number
  /** The player asked to return it (see utils/shopReturns.ts). A confirmed return removes the purchase. */
  returnRequest?: IPurchaseReturnRequest | null
  /** A Looster another player has to confirm before its cards join the cardpool (see server/utils/loosterWitness.ts). */
  witness?: IPurchaseWitness | null
  createdAt?: Date
  updatedAt?: Date
}

export interface IPurchaseReturnRequest {
  status: 'pending' | 'denied'
  requestedAt: Date
  decidedAt?: Date
  decidedBy?: string
  note?: string
}

/**
 * The player who saw a Looster being opened. Until they (or an admin) confirm it, the
 * Looster is pending: its L-Points are spent, but its cards stay out of the cardpool.
 * declined: the witness said no; the Looster still waits for an admin.
 */
export interface IPurchaseWitness {
  player: string
  /** The witness's nameKey. */
  key: string
  status: 'pending' | 'declined' | 'confirmed'
  requestedAt: Date
  decidedAt?: Date
  decidedBy?: string
}

/** The booster display a player started the league with (see server/utils/cardSources.ts). */
export interface IPlayerInitialSet {
  /** Set code, read off the scanned cards (the set most of them belong to). */
  set?: string
  setName?: string
  startedAt?: Date
  /** Once finalized, no more cards can be added as the starting set. */
  finalizedAt?: Date | null
  /** The starting display the player chose (an allowed starter set): its size, kept as it was then. */
  boosters?: number
  playBoosters?: boolean
  chosenAt?: Date
  /** Boosters added so far: every addition as the starting set is one booster. */
  boostersAdded?: number
}

export interface IPlayer extends Document {
  name: string
  nameKey: string
  // Shown to people instead of name. name / nameKey never change: they stay the key everywhere.
  displayName?: string
  // impersonationKey(displayName), unique among players, see utils/displayNames.ts
  displayNameKey?: string
  purchases: IPlayerPurchase[]
  // Image URL shown behind the player's battlefield at the Commander table.
  playmat?: string
  // Taps their cards at the Commander table to the left (-90°) instead of the right.
  tapLeft?: boolean
  // Places their lands by hand at the Commander table instead of in a row along the near edge.
  manualLands?: boolean
  // Card sleeves at the Commander table, one per commander: commander is the deck's
  // normalizeDeckIdentityKey, image the art on the card backs, border 'black' or 'white'.
  sleeves?: Array<{ commander: string, image: string, border: string }>
  initialSet?: IPlayerInitialSet
  // Event-Sets: boosters added per league draft / sealed event (eventId: the event's id in
  // the league dates), at most EVENT_SET_BOOSTERS each. See server/utils/cardSources.ts.
  eventSets?: Array<{ eventId: string, boostersAdded: number }>
  // Not in the current league: kept with all their games and cards, but left out of
  // standings, tables and player pickers. Set by an admin (see /admin/players).
  dormant?: boolean
  dormantSince?: Date | null
  // Missives allowed as push notifications, by category; ones not chosen yet are missing (see utils/missives).
  pushPreferences?: Record<string, boolean>
  // An unlock they own (utils/unlocks), shown instead of their portrait; missing: their portrait.
  playerIcon?: string
  // Until then the icon cannot be changed (NAZGUL, server/utils/oneRing).
  iconLockedUntil?: Date | null
  createdAt: Date
  updatedAt: Date
}

const PlayerPurchaseSchema = new Schema<IPlayerPurchase>(
  {
    name: { type: String, required: true },
    type: { type: String, required: true },
    cost: { type: Number, required: true, default: 0 },
    // Upgrades such as Commander slots do not belong to a card set.
    set: { type: String, default: '' },
    set_name: { type: String, default: '' },
    cards: { type: [String], default: [] },
    cardPrintings: {
      type: [{
        name: { type: String, required: true },
        scryfallUrl: { type: String, required: true },
        setCode: { type: String, default: '' },
      }],
      default: [],
    },
    date: { type: Date, required: true, default: Date.now },
    priceEuro: { type: Number, required: true, default: 0 },
    pullValueCents: { type: Number },
    returnRequest: {
      type: new Schema<IPurchaseReturnRequest>({
        status: { type: String, enum: ['pending', 'denied'], required: true },
        requestedAt: { type: Date, required: true },
        decidedAt: { type: Date },
        decidedBy: { type: String },
        note: { type: String },
      }, { _id: false }),
      default: undefined,
    },
    witness: {
      type: new Schema<IPurchaseWitness>({
        player: { type: String, required: true },
        key: { type: String, required: true },
        status: { type: String, enum: ['pending', 'declined', 'confirmed'], required: true },
        requestedAt: { type: Date, required: true },
        decidedAt: { type: Date },
        decidedBy: { type: String },
      }, { _id: false }),
      default: undefined,
    },
  },
  { _id: true, timestamps: true }
)

const PlayerSchema = new Schema<IPlayer>(
  {
    name: { type: String, required: true, unique: true, index: true },
    nameKey: { type: String, required: true, unique: true, index: true },
    displayName: { type: String },
    displayNameKey: { type: String },
    purchases: { type: [PlayerPurchaseSchema], default: [] },
    playmat: { type: String, default: '' },
    tapLeft: { type: Boolean, default: false },
    manualLands: { type: Boolean, default: false },
    sleeves: {
      type: [new Schema({
        commander: { type: String, required: true },
        image: { type: String, required: true },
        border: { type: String, enum: ['black', 'white'], default: 'black' },
      }, { _id: false })],
      default: undefined,
    },
    dormant: { type: Boolean, default: false },
    dormantSince: { type: Date, default: null },
    pushPreferences: { type: Schema.Types.Mixed, default: undefined },
    playerIcon: { type: String },
    iconLockedUntil: { type: Date, default: undefined },
    initialSet: {
      type: new Schema<IPlayerInitialSet>({
        set: { type: String, default: '' },
        setName: { type: String, default: '' },
        startedAt: { type: Date },
        finalizedAt: { type: Date, default: null },
        boosters: { type: Number },
        playBoosters: { type: Boolean },
        chosenAt: { type: Date },
        boostersAdded: { type: Number, default: 0 },
      }, { _id: false }),
      default: undefined,
    },
    eventSets: {
      type: [new Schema({
        eventId: { type: String, required: true },
        boostersAdded: { type: Number, default: 0 },
      }, { _id: false })],
      default: undefined,
    },
  },
  { timestamps: true }
)

// Two players can never pick the same display name, even in a race.
PlayerSchema.index(
  { displayNameKey: 1 },
  { unique: true, partialFilterExpression: { displayNameKey: { $type: 'string' } } },
)

export const Player: Model<IPlayer> =
  mongoose.models.Player ?? mongoose.model<IPlayer>('Player', PlayerSchema)
