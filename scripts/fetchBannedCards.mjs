// Snapshots Scryfall's current Commander ban list into server/data/bannedCards.json.
// That file is the league's ban list for the whole season: cards Wizards bans or
// unbans during the year only count once this script is run again for the next season.
//
//   node scripts/fetchBannedCards.mjs [season] [asOf]
//
// asOf: the day of Wizards' announcement the list stands for, e.g. 2026-12-14 (see the rules).
import { writeFile } from 'node:fs/promises'
import { fetchCardList, snapshotArguments } from './scryfallCardList.mjs'

const { season, asOf } = snapshotArguments()
const target = new URL('../server/data/bannedCards.json', import.meta.url)

// Wizards took these out of every format in 2020; nothing on Scryfall tells them apart.
const OFFENSIVE = new Set(['Cleanse', 'Crusade', 'Imprison', 'Invoke Prejudice', 'Jihad', 'Pradesh Gypsies', 'Stone-Throwing Devils'])

/**
 * Why a card is banned, for the list page: commander (named on the Commander ban list),
 * or a kind of card no format allows: ante, conspiracy (Conspiracy drafts), offensive.
 */
function category(card) {
  if (/\bConspiracy\b/.test(card.type_line ?? '')) return 'conspiracy'
  if (/\bante\b/i.test(card.oracle_text ?? '')) return 'ante'
  if (OFFENSIVE.has(card.name)) return 'offensive'
  return 'commander'
}

const cards = await fetchCardList('banned:commander', card => ({ category: category(card) }))
if (cards.length < 10) throw new Error('Scryfall sent too few banned cards: ' + cards.length)

const snapshot = {
  season,
  asOf,
  source: 'https://scryfall.com/search?q=banned%3Acommander',
  official: 'https://magic.wizards.com/en/banned-restricted-list',
  fetchedAt: new Date().toISOString(),
  count: cards.length,
  cards,
}
await writeFile(target, JSON.stringify(snapshot, null, 2) + '\n')
console.log(`Saved ${cards.length} banned cards for season ${season} (as of ${asOf}) to ${target.pathname}`)
