// Shared by the season snapshots (fetchGameChangers.mjs, fetchBannedCards.mjs): every card
// a Scryfall search finds, with what the league's list page (/rules/banlist) shows of it.
import { setTimeout as delay } from 'node:timers/promises'

const HEADERS = { 'User-Agent': 'CommanderLeague/2027 (+https://github.com/bertramhillmann/commander_league_app)', Accept: 'application/json' }

/** One card per name: its face names, oracle id, Scryfall page and picture (front face). */
export async function fetchCardList(query, describe = () => ({})) {
  const cards = []
  let url = 'https://api.scryfall.com/cards/search?' + new URLSearchParams({ q: query, unique: 'cards', order: 'name' })
  while (url) {
    const response = await fetch(url, { headers: HEADERS })
    if (!response.ok) throw new Error('Scryfall returned HTTP ' + response.status)
    const result = await response.json()
    for (const card of result.data ?? []) {
      const faces = (card.card_faces ?? []).map(face => face.name).filter(name => name && name !== card.name)
      const imageUrl = card.image_uris?.normal ?? card.card_faces?.[0]?.image_uris?.normal
      cards.push({
        name: card.name,
        ...(faces.length ? { faces } : {}),
        oracleId: card.oracle_id,
        ...describe(card),
        scryfallUri: card.scryfall_uri?.replace(/\?.*$/, ''),
        ...(imageUrl ? { imageUrl } : {}),
      })
    }
    url = result.has_more ? result.next_page : null
    if (url) await delay(150)
  }
  return cards
}

/**
 * The season's arguments: [season] [asOf]. asOf is the day of the official list the
 * snapshot stands for (Wizards' announcement), shown in the rules; today when left out.
 */
export function snapshotArguments() {
  const season = Number(process.argv[2] ?? new Date().getFullYear() + 1)
  const asOf = process.argv[3] ?? new Date().toISOString().slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(asOf)) throw new Error('asOf must be a date like 2026-12-14')
  return { season, asOf }
}
