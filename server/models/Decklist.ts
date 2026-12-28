import mongoose, { Schema, type Model } from 'mongoose'
import type { CommanderTitleId } from '~/utils/titles'
import type { DeckSortKey } from '~/utils/cardpool'

interface IDecklist {
  playerName: string
  playerNameKey: string
  commanderName: string
  commanderNameKey: string
  archidektUrl?: string
  archidektDeckId?: string
  selectedTitle?: CommanderTitleId
  gameChangerSlots?: string[]
  retired?: boolean
  /** Cardpool cards in this deck. group '' = automatic (by card type). */
  cards?: Array<{ name: string, group: string, quantity?: number, combos?: number[], combo?: number, skin?: string }>
  /** Group order for this deck; see normalizeDeckGroups. */
  groups?: string[]
  sortKey?: DeckSortKey
  /** Deck colour (#rrggbb); empty = automatic. */
  color?: string
  /** Card set as commander; empty = the card named like the deck's commander. */
  commander?: string
  /** The player's own name for the deck; empty = the commander's name. */
  name?: string
  createdAt?: Date
  updatedAt?: Date
}

const DeckCardSchema = new Schema(
  {
    name: { type: String, required: true },
    group: { type: String, default: '' },
    quantity: { type: Number, default: 1 },
    // The 2-card combos the card is part of: two cards sharing a number belong together.
    combos: { type: [Number], default: undefined },
    // Older decks: a single combo number (read as combos, no longer written).
    combo: { type: Number },
    // Scryfall id of the printing the deck shows the card in (a skin); see DeckCard.
    skin: { type: String },
  },
  { _id: false },
)

const DecklistSchema = new Schema<IDecklist>(
  {
    playerName: { type: String, required: true, index: true },
    playerNameKey: { type: String, required: true },
    commanderName: { type: String, required: true },
    commanderNameKey: { type: String, required: true },
    archidektUrl: { type: String, default: '' },
    archidektDeckId: { type: String, default: '' },
    selectedTitle: { type: String, default: '' },
    gameChangerSlots: { type: [String], default: [] },
    retired: { type: Boolean, default: false },
    cards: { type: [DeckCardSchema], default: [] },
    groups: { type: [String], default: [] },
    sortKey: { type: String, default: 'name' },
    color: { type: String, default: '' },
    commander: { type: String, default: '' },
    name: { type: String, default: '' },
  },
  { collection: 'decklists', timestamps: true },
)

DecklistSchema.index({ playerNameKey: 1, commanderNameKey: 1 }, { unique: true })

export const Decklist: Model<IDecklist> =
  mongoose.models.Decklist ?? mongoose.model<IDecklist>('Decklist', DecklistSchema)
