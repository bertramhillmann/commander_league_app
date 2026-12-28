import { createError } from 'h3'
import { Settings } from '../models/Settings'
import { Cardpool } from '../models/Cardpool'
import { normalizeStoredCards } from './cardpoolCards'
import { cardCatalogDatabase } from './cardCatalog'
import { setCoverArt } from './scryfallCatalog.mjs'
import {
  cardsPerBooster,
  expectedStarterCards,
  normalizeStarterSets,
  type StarterSet,
  type StarterSetView,
  type StarterStatus,
} from '~/utils/starterSets'

// Starting booster displays: the admins' "Allowed Starter Sets" and "Start the
// league" (utils/starterSets.ts), and where a player is with theirs.

export async function loadStarterSettings() {
  const doc = await Settings.findOne({ key: 'league' }).select('starter').lean()
  return {
    sets: normalizeStarterSets(doc?.starter?.sets),
    leagueStart: doc?.starter?.leagueStart === true,
  }
}

/**
 * Starter sets as the admin typed them (a set code or a set name) as Scryfall
 * names them: code and name. A name matches a set's name, else the one set whose
 * name contains it. Throws for a name that matches no set or several.
 */
export async function resolveStarterSets(entries: Array<Partial<StarterSet> & { set?: string }>): Promise<StarterSet[]> {
  const db = await cardCatalogDatabase()
  const known = await db.collection('scryfallsets')
    .find({}, { projection: { _id: 0, code: 1, name: 1, set_type: 1 } })
    .toArray() as unknown as Array<{ code: string, name?: string, set_type?: string }>
  const byCode = new Map(known.map((set) => [set.code.toLowerCase(), set]))

  const resolved = entries.map((entry) => {
    const typed = String(entry.set ?? '').trim()
    if (!typed) return null
    const code = typed.toLowerCase()
    const exact = byCode.get(code)
    if (exact) return { ...entry, set: exact.code.toLowerCase(), name: exact.name ?? entry.name ?? '' }
    // Without the set list (the catalog has not synced yet) a code is taken as it is.
    if (!known.length && /^[a-z0-9]{2,6}$/.test(code)) return { ...entry, set: code, name: entry.name ?? '' }

    const byName = known.filter((set) => set.name?.toLowerCase() === code)
    const partial = byName.length ? byName : known.filter((set) => set.name?.toLowerCase().includes(code))
    // Several matches: the main set, not its promos, tokens or commander decks.
    const main = partial.filter((set) => set.set_type === 'expansion' || set.set_type === 'core')
    const match = partial.length === 1 ? partial[0] : main.length === 1 ? main[0] : null
    if (!match) {
      throw createError({
        statusCode: 400,
        statusMessage: partial.length
          ? `"${typed}" names several sets (${partial.slice(0, 4).map((set) => set.code.toUpperCase()).join(', ')}…): use the set code.`
          : `No set is called "${typed}". Use the set's name or code as Scryfall has it.`,
      })
    }
    return { ...entry, set: match.code.toLowerCase(), name: match.name ?? '' }
  })
  return normalizeStarterSets(resolved.filter(Boolean))
}

/** The allowed starter sets with their covers, for the carousel. */
export async function starterSetViews(sets: StarterSet[]): Promise<StarterSetView[]> {
  const db = await cardCatalogDatabase()
  const views: StarterSetView[] = []
  // One after another: Scryfall asks for few requests at a time, and covers are remembered.
  for (const set of sets) {
    const art = set.cover ? null : await setCoverArt(db, set.set).catch(() => null) as null | { url: string, card: string, artist: string }
    views.push({
      ...set,
      cardsPerBooster: cardsPerBooster(set.playBoosters),
      expectedCards: expectedStarterCards(set.boosters, set.playBoosters),
      coverUrl: set.cover || art?.url || '',
      ...(art ? { coverCredit: { card: art.card, artist: art.artist } } : {}),
    })
  }
  return views
}

type PlayerStarter = {
  initialSet?: {
    set?: string
    setName?: string
    finalizedAt?: Date | null
    boosters?: number
    playBoosters?: boolean
    boostersAdded?: number
  } | null
}

/** The display a player chose, with its numbers; null before they chose one. */
export function chosenDisplay(player: PlayerStarter): StarterStatus['display'] {
  const initial = player.initialSet
  if (!initial?.set || !initial.boosters) return null
  const playBoosters = initial.playBoosters !== false
  return {
    set: initial.set,
    setName: initial.setName ?? '',
    boosters: initial.boosters,
    playBoosters,
    cardsPerBooster: cardsPerBooster(playBoosters),
    expectedCards: expectedStarterCards(initial.boosters, playBoosters),
    boostersAdded: initial.boostersAdded ?? 0,
  }
}

export function starterStatus(
  player: PlayerStarter,
  settings: { sets: StarterSet[], leagueStart: boolean },
  cards: number,
): StarterStatus {
  return {
    leagueStart: settings.leagueStart,
    required: settings.sets.length > 0,
    display: chosenDisplay(player),
    cards,
    finalized: Boolean(player.initialSet?.finalizedAt),
  }
}

/** Copies in a player's cardpool added as their starting set. */
export async function countInitialCopies(playerNameKey: string) {
  const pool = await Cardpool.findOne({ playerNameKey }).select('cards').lean()
  return normalizeStoredCards(pool?.cards).filter((card) => card.source === 'initial').length
}
