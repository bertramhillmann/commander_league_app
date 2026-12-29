// Snapshots Scryfall's current game changer list into server/data/gameChangers.json.
// That file is the league's game changer list for the whole season: changes Wizards
// makes during the year only apply once this script is run again for the next season.
//
//   node scripts/fetchGameChangers.mjs [season] [asOf]
//
// asOf: the day of Wizards' announcement the list stands for, e.g. 2026-12-14 (see the rules).
import { writeFile } from 'node:fs/promises'
import { fetchCardList, snapshotArguments } from './scryfallCardList.mjs'

const { season, asOf } = snapshotArguments()
const target = new URL('../server/data/gameChangers.json', import.meta.url)

const cards = await fetchCardList('is:gamechanger')
if (cards.length < 10) throw new Error('Scryfall sent too few game changers: ' + cards.length)

const snapshot = {
  season,
  asOf,
  source: 'https://scryfall.com/search?q=is%3Agamechanger',
  fetchedAt: new Date().toISOString(),
  count: cards.length,
  cards,
}
await writeFile(target, JSON.stringify(snapshot, null, 2) + '\n')
console.log(`Saved ${cards.length} game changers for season ${season} (as of ${asOf}) to ${target.pathname}`)
