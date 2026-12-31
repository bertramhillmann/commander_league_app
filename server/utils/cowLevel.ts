import { addBattlefieldCard, createPlayTable, type ImportedCard, type PlayTable } from './playTable'
import { COW_COUNT, COW_KING } from '~/utils/cowLevel'

/**
 * THERE IS NO COW LEVEL (unlock 'cowking'): someone who is not at a table writes the words in a
 * chat (composables/useChat → useReadyPod `enterCowLevel` → play socket 'cow-level'). They are
 * taken to a table of their own against the Cow King, whose battlefield holds 100 Holy Cows. The
 * table lives in memory only (never saved, never listed, no unlocks at it: `noUnlocks`); when it
 * closes, they get the unlock (server/api/play-socket.ts).
 */

const HOLY_COW: ImportedCard = {
  name: 'Holy Cow',
  image: 'https://cards.scryfall.io/normal/front/9/0/90de84c9-941b-4056-8501-ce8a948b9643.jpg',
  typeLine: 'Creature — Ox Angel',
  manaCost: '{2}{W}',
  colorIdentity: ['W'],
  set: 'otj',
  text: 'Flash\nFlying\nWhen this creature enters, you gain 2 life and scry 1.',
}

/** The actions the player may take at the cow level: nothing that touches cards. */
export const COW_LEVEL_ACTIONS: ReadonlySet<string> = new Set(['pass', 'life', 'damage', 'roll', 'lockLife'])

/** The Cow King gives the turn back this long after he got it. */
export const COW_KING_TURN_MS = 2500

/** Left the table for this long (closed the tab, no reload): the cow level is over. */
export const COW_LEAVE_MS = 10_000

export function createCowLevel(player: { key: string, name: string }): PlayTable {
  const table = createPlayTable([
    { key: player.key, name: player.name, commanderName: '', cards: [] },
    { key: COW_KING.key, name: COW_KING.name, commanderName: 'Holy Cow', cards: [] },
  ])
  table.noUnlocks = true
  // The visitor goes first; nobody has a hand to keep.
  table.turnIndex = table.startIndex = 0
  for (const seat of table.players) seat.kept = true
  // Ten rows of ten, filling the Cow King's battlefield.
  for (let i = 0; i < COW_COUNT; i++) {
    addBattlefieldCard(table, COW_KING.key, HOLY_COW, 1 + (i % 10) * 9.6, 1 + Math.floor(i / 10) * 9.5)
  }
  return table
}
