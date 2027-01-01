// Downloads card data and card pictures from Scryfall for every allowed set (utils/standardSets.ts,
// the list on /rules/sets) that is out, and for the bonus sheets that come in its boosters. The
// pictures are the reference data for a camera-based card recogniser, so every printing of every
// set is fetched and each file is named after the card it shows.
//
// A booster set's bonus sheets are its child sets of type "masterpiece" on Scryfall (Mystical
// Archive, Retro Artifacts, Multiverse Legends, ...) plus the few in EXTRA_SHEETS that Scryfall
// files as another type.
//
// Result, all under assets/img/cards/:
//   sets.json            booster set -> Scryfall sets, plus name / card count / image count per set
//   <code>/cards.json    the full Scryfall card objects of the set (every printing, order=set)
//   <code>/images.json   one entry per picture: card id, name, collector number, face, file
//   <code>/<file>.jpg    the pictures (normal size, 488x680); the back face is <number>_back.jpg
//
// Run from the repo root:
//   node scripts/fetchCardImages.mjs              all sets, newest first
//   node scripts/fetchCardImages.mjs otj tmt      only these booster sets (with their bonus sheets)
//   node scripts/fetchCardImages.mjs --missing    only booster sets not downloaded yet, newest first
//   node scripts/fetchCardImages.mjs --list       print the booster sets not downloaded yet, newest first
//   node scripts/fetchCardImages.mjs --refresh    fetch the card lists again
// Safe to run again: finished pictures and card lists are kept, so an interrupted run just
// carries on. sets.json is written after every set. Exit code 1 when a picture is still missing.
import { setTimeout as delay } from 'node:timers/promises'
import { mkdir, readFile, writeFile, rename, rm, stat, readdir } from 'node:fs/promises'
import { open } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { STANDARD_SETS } from '../utils/standardSets.ts'

// Sheets in a set's boosters that Scryfall does not file as "masterpiece" children of the set.
const EXTRA_SHEETS = {
  tsp: ['tsb'], // Timeshifted: one card in every Time Spiral booster
  otj: ['big'], // The Big Score: one card in every Thunder Junction play booster
}

const HEADERS = { 'User-Agent': 'CardScannerIndexBuilder/1.0', Accept: 'application/json' }
const OUT_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'img', 'cards')
const API_GAP_MS = 150
const RETRY_WAITS_MS = [2000, 5000, 15000, 15000, 15000]
const IMAGE_PARALLEL = 6
const IMAGE_TRIES = 4
const MIN_BYTES = 1024

let lastApiCall = 0

/** One API request: at least 150 ms after the previous one, retried on 429 / 5xx / network errors. */
async function apiGet(url) {
  for (let attempt = 0; ; attempt++) {
    const wait = lastApiCall + API_GAP_MS - Date.now()
    if (wait > 0) await delay(wait)
    let response = null
    let problem = ''
    try {
      response = await fetch(url, { headers: HEADERS })
    } catch (error) {
      problem = String(error?.cause?.code ?? error?.message ?? error)
    }
    lastApiCall = Date.now()
    if (response?.ok) return response.json()
    const retryable = !response || response.status === 429 || response.status >= 500
    if (!retryable || attempt >= 5) {
      throw new Error(`Scryfall request failed (${response ? 'HTTP ' + response.status : problem}): ${url}`)
    }
    let pause = RETRY_WAITS_MS[attempt]
    const retryAfter = Number(response?.headers.get('retry-after'))
    if (retryAfter > 0) pause = retryAfter * 1000
    console.log(`  retry ${attempt + 1}/5 in ${pause} ms (${response ? 'HTTP ' + response.status : problem})`)
    await delay(pause)
  }
}

/** Every printing of a set, in the API's order=set order; checks the count against total_cards. */
async function fetchSetCards(code) {
  let url = 'https://api.scryfall.com/cards/search?q=' + encodeURIComponent('e:' + code)
    + '&unique=prints&include_extras=true&include_variations=true&order=set'
  const cards = []
  let total = null
  while (url) {
    const page = await apiGet(url)
    if (total === null) total = page.total_cards
    cards.push(...page.data)
    url = page.has_more ? page.next_page : null
  }
  if (cards.length !== total) throw new Error(`${code}: collected ${cards.length} cards, Scryfall says ${total}`)
  return cards
}

async function loadOrFetchCards(code, refresh) {
  const file = path.join(OUT_DIR, code, 'cards.json')
  if (!refresh) {
    try {
      const cards = JSON.parse(await readFile(file, 'utf8'))
      if (Array.isArray(cards) && cards.length) return cards
    } catch { /* fetch it */ }
  }
  const cards = await fetchSetCards(code)
  await writeFile(file, JSON.stringify(cards, null, 1))
  return cards
}

/** Collector number as a file name part: everything outside [A-Za-z0-9-] becomes x + hex code point. */
function fileBase(collectorNumber) {
  return [...String(collectorNumber)]
    .map(char => /[A-Za-z0-9-]/.test(char) ? char : 'x' + char.codePointAt(0).toString(16))
    .join('')
}

/** The pictures a card needs: [{ url, face, name }]. Empty when the card has none. */
function cardImages(card) {
  if (card.image_uris?.normal) return [{ url: card.image_uris.normal, face: 0, name: card.name }]
  const result = []
  ;(card.card_faces ?? []).forEach((face, index) => {
    if (index <= 1 && face.image_uris?.normal) result.push({ url: face.image_uris.normal, face: index, name: face.name })
  })
  return result
}

async function hasJpegHead(file) {
  let handle
  try {
    handle = await open(file, 'r')
    const { size } = await handle.stat()
    if (size <= MIN_BYTES) return false
    const head = Buffer.alloc(2)
    await handle.read(head, 0, 2, 0)
    return head[0] === 0xff && head[1] === 0xd8
  } catch {
    return false
  } finally {
    await handle?.close()
  }
}

async function downloadImage(url, file) {
  if (await hasJpegHead(file)) return
  let lastError
  for (let attempt = 0; attempt < IMAGE_TRIES; attempt++) {
    if (attempt) await delay(1000 * attempt * attempt + 500)
    try {
      const response = await fetch(url, { headers: { 'User-Agent': HEADERS['User-Agent'] } })
      if (!response.ok) throw new Error('HTTP ' + response.status)
      const body = Buffer.from(await response.arrayBuffer())
      if (body.length <= MIN_BYTES || body[0] !== 0xff || body[1] !== 0xd8) throw new Error('not a JPEG (' + body.length + ' bytes)')
      await writeFile(file + '.tmp', body)
      await rename(file + '.tmp', file)
      return
    } catch (error) {
      lastError = error
    }
  }
  throw new Error(String(lastError?.message ?? lastError))
}

/** Runs the jobs with at most `limit` in parallel. */
async function runPool(jobs, limit, run) {
  let next = 0
  await Promise.all(Array.from({ length: limit }, async () => {
    while (next < jobs.length) await run(jobs[next++])
  }))
}

async function dirSize(dir) {
  let total = 0
  for (const name of await readdir(dir)) total += (await stat(path.join(dir, name))).size
  return total
}

/**
 * Booster set -> the Scryfall sets whose cards come out of its boosters, newest set first:
 * every allowed set that Scryfall has and that is out today, with its bonus sheets.
 */
async function readBoosterSets() {
  const { data } = await apiGet('https://api.scryfall.com/sets')
  const known = new Map(data.map(set => [set.code, set]))
  const today = new Date().toISOString().slice(0, 10)
  const result = {}
  for (const { code } of STANDARD_SETS) {
    const set = known.get(code)
    if (!set || !set.released_at || set.released_at > today) continue
    const sheets = data
      .filter(child => child.parent_set_code === code && child.set_type === 'masterpiece' && child.card_count > 0 && child.released_at <= today)
      .map(child => child.code)
    result[code] = [code, ...new Set([...sheets, ...(EXTRA_SHEETS[code] ?? [])].filter(sheet => known.has(sheet)))]
  }
  return result
}

async function writeSetsFile(boosterSets, sets) {
  const ordered = {}
  for (const code of new Set(Object.values(boosterSets).flat())) if (sets[code]) ordered[code] = sets[code]
  await writeFile(path.join(OUT_DIR, 'sets.json'), JSON.stringify({ boosterSets, sets: ordered }, null, 1))
}

async function main() {
  const args = process.argv.slice(2)
  const refresh = args.includes('--refresh')
  const boosterSets = await readBoosterSets()

  await mkdir(OUT_DIR, { recursive: true })
  let sets = {}
  try { sets = JSON.parse(await readFile(path.join(OUT_DIR, 'sets.json'), 'utf8')).sets ?? {} } catch { /* first run */ }

  const wanted = args.filter(arg => !arg.startsWith('--')).map(arg => arg.toLowerCase())
  for (const code of wanted) if (!boosterSets[code]) throw new Error('Not an allowed set that is out: ' + code)
  let boosters = wanted.length ? Object.keys(boosterSets).filter(code => wanted.includes(code)) : Object.keys(boosterSets)
  // Downloaded: every Scryfall set of the booster has its pictures.
  const downloaded = code => boosterSets[code].every(member => sets[member] && sets[member].images > 0)
  if (args.includes('--missing') || args.includes('--list')) boosters = boosters.filter(code => !downloaded(code))
  if (args.includes('--list')) {
    console.log(boosters.map(code => boosterSets[code].join('+')).join('\n'))
    return
  }
  const codes = [...new Set(boosters.flatMap(code => boosterSets[code]))]

  const failures = []
  const missing = []
  const summary = []

  for (const code of codes) {
    const dir = path.join(OUT_DIR, code)
    await mkdir(dir, { recursive: true })
    const cards = await loadOrFetchCards(code, refresh)

    // Plan every picture and its file name.
    const images = []
    const jobs = []
    const seen = new Map()
    let twoFaced = 0
    for (const card of cards) {
      const pictures = cardImages(card)
      if (!pictures.length) {
        missing.push(`${code} ${card.collector_number} ${card.name} (${card.id})`)
        continue
      }
      if (pictures.length > 1) twoFaced++
      for (const picture of pictures) {
        const file = fileBase(card.collector_number) + (picture.face === 1 ? '_back' : '') + '.jpg'
        const key = file.toLowerCase()
        if (seen.has(key)) throw new Error(`${code}: duplicate file name ${file} (${card.id} and ${seen.get(key)})`)
        seen.set(key, card.id)
        images.push({ id: card.id, name: picture.name, collector_number: card.collector_number, face: picture.face, file })
        jobs.push({ url: picture.url, file, label: `${code}/${file}` })
      }
    }
    await writeFile(path.join(dir, 'images.json'), JSON.stringify(images, null, 1))

    let done = 0
    await runPool(jobs, IMAGE_PARALLEL, async job => {
      try {
        await downloadImage(job.url, path.join(dir, job.file))
      } catch (error) {
        failures.push(`${job.label}: ${error.message}`)
      }
      done++
      if (done % 100 === 0) console.log(`  ${code}: ${done}/${jobs.length}`)
    })

    let present = 0
    for (const image of images) if (await hasJpegHead(path.join(dir, image.file))) present++
    sets[code] = { name: cards[0].set_name, cards: cards.length, images: present }
    const mb = (await dirSize(dir)) / 1048576
    summary.push({ code, cards: cards.length, images: present, planned: images.length, twoFaced, mb })
    console.log(`${code}: ${cards.length} cards, ${present}/${images.length} images, ${mb.toFixed(1)} MB`)
    await writeSetsFile(boosterSets, sets)
  }

  // Leftover temp files of an interrupted run are useless; remove them.
  for (const code of codes) {
    for (const name of await readdir(path.join(OUT_DIR, code))) {
      if (name.endsWith('.tmp')) await rm(path.join(OUT_DIR, code, name))
    }
  }

  await writeSetsFile(boosterSets, sets)

  console.log('\nSummary')
  for (const row of summary) {
    console.log(`${row.code.padEnd(4)} cards ${String(row.cards).padStart(4)}  images ${String(row.images).padStart(4)}/${String(row.planned).padStart(4)}  two-faced ${String(row.twoFaced).padStart(3)}  ${row.mb.toFixed(1)} MB`)
  }
  const sum = key => summary.reduce((total, row) => total + row[key], 0)
  console.log(`Total: ${sum('cards')} cards, ${sum('images')} images, ${sum('mb').toFixed(1)} MB`)
  if (missing.length) console.log('\nCards without a picture:\n  ' + missing.join('\n  '))
  if (failures.length) console.log('\nFailed downloads:\n  ' + failures.join('\n  '))
  if (failures.length || summary.some(row => row.images < row.planned)) process.exitCode = 1
}

main().catch(error => {
  console.error(error)
  process.exit(1)
})
