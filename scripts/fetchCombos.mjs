// Snapshots the 2-card combos of bracket 4 and up into server/data/combos.json.
// That file is the league's combo list for the whole season, like gameChangers.json:
// new combos and changed votes only count once this script is run again.
//
//   node scripts/fetchCombos.mjs [season]
//
// Which 2-card combos exist comes from Commander Spellbook (https://commanderspellbook.com).
// Their bracket is EDHREC's community vote (https://edhrec.com/combos); a combo nobody
// voted on yet counts by Commander Spellbook's own estimate. The league's exceptions
// are kept by hand in server/data/comboOverrides.json, which this script never touches.
import { writeFile } from 'node:fs/promises'
import { setTimeout as delay } from 'node:timers/promises'
import { compose, Readable } from 'node:stream'
import { createGunzip } from 'node:zlib'

const season = Number(process.argv[2] ?? new Date().getFullYear() + 1)
const HEADERS = { 'User-Agent': 'CommanderLeague/2027 (+https://github.com/bertramhillmann/commander_league_app)', Accept: 'application/json' }
const VARIANTS_URL = 'https://json.commanderspellbook.com/variants.json.gz'
const EDHREC_URL = 'https://json.edhrec.com/pages/'
const target = new URL('../server/data/combos.json', import.meta.url)

/** EDHREC's name for each colour identity, by its colours in alphabetical order. */
const COLOR_PAGES = {
  C: 'colorless', W: 'mono-white', U: 'mono-blue', B: 'mono-black', R: 'mono-red', G: 'mono-green',
  UW: 'azorius', BU: 'dimir', BR: 'rakdos', GR: 'gruul', GW: 'selesnya',
  BW: 'orzhov', RU: 'izzet', BG: 'golgari', RW: 'boros', GU: 'simic',
  BUW: 'esper', BRU: 'grixis', BGR: 'jund', GRW: 'naya', GUW: 'bant',
  BGW: 'abzan', RUW: 'jeskai', BGU: 'sultai', BRW: 'mardu', GRU: 'temur',
  BRUW: 'yore-tiller', BGRU: 'glint-eye', BGRW: 'dune-brood', GRUW: 'ink-treader', BGUW: 'witch-maw',
  BGRUW: 'five-color',
}

async function request(url) {
  for (let attempt = 1; ; attempt++) {
    let problem
    try {
      const response = await fetch(url, { headers: HEADERS })
      if (response.ok) return response
      problem = new Error(`${url} returned HTTP ${response.status}`)
      if (response.status < 500 && response.status !== 429) throw Object.assign(problem, { final: true })
    } catch (error) {
      problem = error
    }
    if (problem.final || attempt === 4) throw problem
    await delay(2000 * attempt)
  }
}

/**
 * The objects in the bulk file's top-level arrays, one by one: unpacked it is
 * larger than the longest string Node can hold, so it cannot be parsed at once.
 */
async function* bulkObjects(response) {
  const QUOTE = 34, BACKSLASH = 92, OPEN = 123, CLOSE = 125
  let depth = 0
  let inString = false
  let escaped = false
  let parts = []
  // fetch unpacks the file itself when the server declares it as gzip-encoded.
  const packed = !response.headers.get('content-encoding')
  const body = Readable.fromWeb(response.body)
  for await (const chunk of packed ? compose(body, createGunzip()) : body) {
    let start = depth >= 2 ? 0 : -1
    for (let index = 0; index < chunk.length; index++) {
      const byte = chunk[index]
      if (inString) {
        if (escaped) escaped = false
        else if (byte === BACKSLASH) escaped = true
        else if (byte === QUOTE) inString = false
      } else if (byte === QUOTE) {
        inString = true
      } else if (byte === OPEN) {
        if (++depth === 2) start = index
      } else if (byte === CLOSE && --depth === 1) {
        parts.push(chunk.subarray(start, index + 1))
        yield JSON.parse(Buffer.concat(parts).toString('utf8'))
        parts = []
        start = -1
      }
    }
    if (start >= 0) parts.push(chunk.subarray(start))
  }
  if (depth !== 0) throw new Error('The Commander Spellbook file ended early')
}

/** Every Commander-legal combo of exactly two cards, without "any sacrifice outlet" and the like. */
async function fetchTwoCardCombos() {
  const combos = new Map()
  for await (const variant of bulkObjects(await request(VARIANTS_URL))) {
    if (!Array.isArray(variant.uses) || variant.status !== 'OK' || variant.spoiler) continue
    if (variant.uses.length !== 2 || variant.requires.length || !variant.legalities.commander) continue
    if (variant.uses.some((use) => use.quantity > 1)) continue
    combos.set(variant.id, {
      cards: variant.uses.map((use) => use.card.name).sort((a, b) => a.localeCompare(b, 'en')),
      // Only a combo when this card leads the deck.
      commander: variant.uses.find((use) => use.mustBeCommander)?.card.name,
      identity: [...variant.identity].sort().join(''),
      bracketTag: variant.bracketTag,
    })
  }
  return combos
}

/** Votes on EDHREC's list of 2-card combos, by combo id (the same ids as Commander Spellbook's). */
async function fetchVotes(list) {
  const votes = new Map()
  let page = `combos/${list}.json`
  while (page) {
    const result = await (await request(EDHREC_URL + page)).json()
    // The first page wraps its list, the following ones do not.
    const { cardlists, more } = result.container?.json_dict ?? result
    for (const { combo } of cardlists) votes.set(combo.comboId, combo.comboVote?.bracket ?? null)
    page = more
    await delay(200)
  }
  return votes
}

/** The vote on a single combo; null when there is none. */
async function fetchVote(id, identity) {
  const page = COLOR_PAGES[identity]
  if (!page) throw new Error(`No EDHREC page for the colours ${identity}`)
  try {
    const result = await (await request(`${EDHREC_URL}combos/${page}/${id}.json`)).json()
    return result.combo?.comboVote?.bracket ?? null
  } catch (error) {
    // EDHREC answers 403 for a combo it does not list.
    if (/HTTP 40[34]$/.test(error.message)) return null
    throw error
  }
}

const twoCard = await fetchTwoCardCombos()
if (twoCard.size < 2000) throw new Error('Commander Spellbook sent too few combos: ' + twoCard.size)
console.log(`${twoCard.size} 2-card combos on Commander Spellbook`)

const votes = new Map([...await fetchVotes('early-game-2-card-combos'), ...await fetchVotes('late-game-2-card-combos')])
if (votes.size < 1000) throw new Error('EDHREC sent too few votes: ' + votes.size)
console.log(`${votes.size} of them voted on EDHREC`)

// The lists leave out combos voted fine for any bracket: before Commander
// Spellbook's estimate counts for a combo, its own page tells whether that is so.
const open = [...twoCard].filter(([id, combo]) => !votes.has(id) && combo.bracketTag === 'R')
let missing = 0
const queue = [...open]
await Promise.all(Array.from({ length: 4 }, async () => {
  for (let next = queue.shift(); next; next = queue.shift()) {
    const vote = await fetchVote(next[0], next[1].identity)
    votes.set(next[0], vote)
    if (vote === null) missing++
    await delay(100)
  }
}))
console.log(`${open.length} looked up one by one, ${missing} without a vote`)

const combos = []
for (const [id, { cards, commander, bracketTag }] of twoCard) {
  const vote = votes.get(id) ?? null
  // 'R' (ruthless) is Commander Spellbook's tag for bracket 4.
  const source = vote === '4-5' ? 'edhrec' : vote === null && bracketTag === 'R' ? 'spellbook' : null
  if (source) combos.push({ id, cards, ...(commander ? { commander } : {}), source })
}
combos.sort((a, b) => a.cards.join('|').localeCompare(b.cards.join('|'), 'en'))
if (combos.length < 500) throw new Error('Too few combos of bracket 4 and up: ' + combos.length)

const head = {
  season,
  sources: ['https://commanderspellbook.com', 'https://edhrec.com/combos'],
  fetchedAt: new Date().toISOString(),
  count: combos.length,
}
// One combo per line keeps next season's diff readable.
const lines = combos.map((combo) => '    ' + JSON.stringify(combo)).join(',\n')
await writeFile(target, `${JSON.stringify(head, null, 2).slice(0, -2)},\n  "combos": [\n${lines}\n  ]\n}\n`)
console.log(`Saved ${combos.length} combos for season ${season} to ${target.pathname}`)
