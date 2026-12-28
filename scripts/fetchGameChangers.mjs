// Snapshots Scryfall's current game changer list into server/data/gameChangers.json.
// That file is the league's game changer list for the whole season: changes Wizards
// makes during the year only apply once this script is run again for the next season.
//
//   node scripts/fetchGameChangers.mjs [season]
import { writeFile } from 'node:fs/promises'
import { setTimeout as delay } from 'node:timers/promises'

const season = Number(process.argv[2] ?? new Date().getFullYear() + 1)
const HEADERS = { 'User-Agent': 'CommanderLeague/2027 (+https://github.com/bertramhillmann/commander_league_app)', Accept: 'application/json' }
const target = new URL('../server/data/gameChangers.json', import.meta.url)

const cards = []
let url = 'https://api.scryfall.com/cards/search?' + new URLSearchParams({ q: 'is:gamechanger', unique: 'cards', order: 'name' })
while (url) {
  const response = await fetch(url, { headers: HEADERS })
  if (!response.ok) throw new Error('Scryfall returned HTTP ' + response.status)
  const result = await response.json()
  for (const card of result.data ?? []) {
    const faces = (card.card_faces ?? []).map(face => face.name).filter(name => name && name !== card.name)
    cards.push({ name: card.name, ...(faces.length ? { faces } : {}), oracleId: card.oracle_id })
  }
  url = result.has_more ? result.next_page : null
  if (url) await delay(150)
}
if (cards.length < 10) throw new Error('Scryfall sent too few game changers: ' + cards.length)

const snapshot = {
  season,
  source: 'https://scryfall.com/search?q=is%3Agamechanger',
  fetchedAt: new Date().toISOString(),
  count: cards.length,
  cards,
}
await writeFile(target, JSON.stringify(snapshot, null, 2) + '\n')
console.log(`Saved ${cards.length} game changers for season ${season} to ${target.pathname}`)
