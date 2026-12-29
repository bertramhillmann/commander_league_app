// The season's frozen Commander ban list and game changer list, as the rules and
// /rules/banlist show them. The server reads the same files (server/utils/cardCatalog.ts);
// scripts/fetchBannedCards.mjs and scripts/fetchGameChangers.mjs renew them for a new season.
import bannedCardList from '~/server/data/bannedCards.json'
import gameChangerList from '~/server/data/gameChangers.json'

/** commander: named on the Commander ban list. The others no format allows. */
export type BanCategory = 'commander' | 'ante' | 'conspiracy' | 'offensive'

export interface SeasonListCard {
  name: string
  faces?: string[]
  oracleId: string
  category?: BanCategory
  scryfallUri?: string
  imageUrl?: string
}

export interface SeasonCardList {
  season: number
  /** The day of the official list the snapshot stands for (YYYY-MM-DD). */
  asOf: string
  /** Where the snapshot was taken from (a Scryfall search). */
  source: string
  /** The official list itself, where there is one page for it. */
  official?: string
  fetchedAt: string
  count: number
  cards: SeasonListCard[]
}

export const BANNED_LIST = bannedCardList as SeasonCardList
export const GAME_CHANGER_LIST = gameChangerList as SeasonCardList

/** The cards named on the Commander ban list itself (without those no format allows). */
export const COMMANDER_BANNED_CARDS = BANNED_LIST.cards.filter((card) => (card.category ?? 'commander') === 'commander')

export const BAN_CATEGORY_LABELS: Record<Exclude<BanCategory, 'commander'>, { title: string, text: string }> = {
  ante: { title: 'Ante-Karten', text: 'Spielen um Besitz: in keinem Format erlaubt.' },
  conspiracy: { title: 'Conspiracy-Karten', text: 'Nur für Conspiracy-Drafts gedacht: in keinem Format erlaubt.' },
  offensive: { title: 'Rassistische Darstellungen', text: 'Wizards hat diese Karten 2020 aus allen Formaten genommen.' },
}

/** "2026-12-14" → "14.12.2026" */
export function germanDate(day: string) {
  return day.slice(0, 10).split('-').reverse().join('.')
}

/** The Scryfall page of a listed card (its own, or a search for its oracle id). */
export function scryfallCardUrl(card: SeasonListCard) {
  return card.scryfallUri ?? `https://scryfall.com/search?q=${encodeURIComponent(`oracleid:${card.oracleId}`)}`
}
