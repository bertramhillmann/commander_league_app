// Measures the scanner's picture recognition (utils/scanner/cardIndex.ts) on made-up camera
// views (scripts/cardCameraViews.mjs) of a booster set's cards: how often the right card
// comes first, how often the scanner would be sure of it, how often it would be sure of a
// wrong card or of a card that is not in the set at all, and how long one look takes.
//
//   node scripts/benchCardIndex.mjs                      set tmt, 300 views a mode, level normal
//   node scripts/benchCardIndex.mjs sos --views 600 --level hard --mode guide
//   node scripts/benchCardIndex.mjs tmt --dump out/      also writes the views that went wrong (JPEG)
//
// Options: --views N, --strangers N (cards of another set, default a third of the views),
// --level easy|normal|hard, --mode guide|outline|both, --seed N, --json (one line of numbers
// at the end), --dump DIR.
//
// The index is made from the pictures on each run (not read from public/scanner/sets), so a
// change to how pictures are described shows at once. The views are made up: they say how
// one way of matching compares with another, not how well a real phone does.
import { mkdir, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import path from 'node:path'
import jpeg from 'jpeg-js'
import {
  INSTANT_MARGIN, INSTANT_SCORE, SURE_MARGIN, SURE_SCORE, createCardIndex, guidePoses, judgeMatches, outlinePoses, rasterFrom, searchCards,
} from '../utils/scanner/cardIndex.ts'
import { IMAGES_DIR, describePictures, readBoosterSets, readPicture, readSetPictures } from './cardIndexData.mjs'
import { createRandom, guideView, outlineView } from './cardCameraViews.mjs'

const args = process.argv.slice(2)
const option = (name, fallback) => {
  const at = args.indexOf(`--${name}`)
  return at >= 0 ? args[at + 1] : fallback
}
const flag = (name) => args.includes(`--${name}`)
const valued = new Set(['views', 'strangers', 'level', 'mode', 'seed', 'dump'])
const code = (args.find((arg, index) => !arg.startsWith('--') && !valued.has(args[index - 1]?.slice(2))) ?? 'tmt').toLowerCase()
const views = Number(option('views', 300))
const strangers = Number(option('strangers', Math.round(views / 3)))
const level = option('level', 'normal')
const mode = option('mode', 'both')
const seed = Number(option('seed', 1))
const dump = option('dump', '')

const boosterSets = await readBoosterSets()
if (!boosterSets[code]) throw new Error(`Not a downloaded booster set: ${code}`)
const { cards, pictures } = await readSetPictures(boosterSets[code])
const index = createCardIndex(await describePictures(pictures))
// Pictures of the same card by name (other printings, the other face) do not count against each other.
const groupIds = new Map()
const groupOf = (entry) => {
  const name = cards[pictures[entry].card].name
  if (!groupIds.has(name)) groupIds.set(name, groupIds.size)
  return groupIds.get(name)
}

// Cards the index does not know: those of another set that has pictures.
const otherCode = Object.keys(boosterSets).find((other) => other !== code && existsSync(path.join(IMAGES_DIR, other, 'images.json')))
const strange = otherCode ? (await readSetPictures(boosterSets[otherCode])).pictures : []

const percentile = (values, share) => {
  if (!values.length) return NaN
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.min(sorted.length - 1, Math.floor(share * sorted.length))]
}
const share = (count, of) => (of ? `${((100 * count) / of).toFixed(1)} %` : '–')

async function saveView(view, name) {
  await mkdir(dump, { recursive: true })
  await writeFile(path.join(dump, `${name}.jpg`), jpeg.encode({ data: view.data, width: view.width, height: view.height }, 85).data)
}

async function run(kind) {
  const random = createRandom(seed * 7919 + (kind === 'guide' ? 1 : 2))
  const look = (view) => {
    const started = performance.now()
    const raster = rasterFrom(view.data, view.width, view.height)
    const matches = searchCards(index, raster, kind === 'guide' ? guidePoses(view.guide) : outlinePoses(raster))
    const verdict = judgeMatches(matches, groupOf)
    return { verdict, ms: performance.now() - started }
  }
  const view = async (file, others) => {
    const picture = await readPicture(file)
    return kind === 'guide' ? guideView(random, picture, { level, others }) : outlineView(random, picture, { level })
  }

  // A few pictures to lie underneath the card in the guide.
  const below = []
  for (let count = 0; count < 6; count++) below.push(await readPicture(random.pick(pictures).file))

  const known = []
  for (let count = 0; count < views; count++) {
    const entry = Math.floor(random() * pictures.length)
    const shown = await view(pictures[entry].file, below)
    const { verdict, ms } = look(shown)
    const best = verdict.best
    const rightName = groupOf(best.entry) === groupOf(entry)
    // The same card and face; a printing that looks the same counts when the scanner says so.
    const rightPicture = pictures[best.entry].card === pictures[entry].card
    known.push({ entry, rightName, rightPicture, score: best.score, lead: best.score - verdict.runnerUp, sure: verdict.sure, instant: verdict.instant, ms })
    if (dump && (!rightName || !verdict.sure)) {
      const tag = rightName ? 'unsure' : 'wrong'
      await saveView(shown, `${kind}-${tag}-${count}-${cards[pictures[entry].card].name.replace(/[^a-z0-9]+/gi, '_')}`)
    }
  }

  const unknown = []
  for (let count = 0; count < strangers && strange.length; count++) {
    const { verdict, ms } = look(await view(random.pick(strange).file, below))
    unknown.push({ score: verdict.best.score, lead: verdict.best.score - verdict.runnerUp, sure: verdict.sure, instant: verdict.instant, ms })
  }
  // Nothing in the guide at all: the table, or cards the index does not know lying on it.
  const strangeBelow = []
  for (let count = 0; count < 6 && strange.length; count++) strangeBelow.push(await readPicture(random.pick(strange).file))
  const empty = []
  for (let count = 0; kind === 'guide' && count < Math.round(strangers / 2); count++) {
    const { verdict } = look(guideView(random, null, { level, others: strangeBelow }))
    empty.push({ score: verdict.best.score, lead: verdict.best.score - verdict.runnerUp, sure: verdict.sure, instant: verdict.instant })
  }

  const right = known.filter((item) => item.rightName)
  const times = [...known, ...unknown].map((item) => item.ms)
  const result = {
    kind,
    views: known.length,
    first: right.length,
    printing: known.filter((item) => item.rightPicture).length,
    sure: right.filter((item) => item.sure).length,
    wrongSure: known.filter((item) => item.sure && !item.rightName).length,
    instant: right.filter((item) => item.instant).length,
    wrongInstant: [...known.filter((item) => !item.rightName), ...unknown, ...empty].filter((item) => item.instant).length,
    strangers: unknown.length,
    strangerSure: unknown.filter((item) => item.sure).length,
    empty: empty.length,
    emptySure: empty.filter((item) => item.sure).length,
    msMean: times.reduce((sum, value) => sum + value, 0) / times.length,
    msP95: percentile(times, 0.95),
  }

  console.log(`\n${kind} views of ${code.toUpperCase()} (${pictures.length} pictures), level ${level}, seed ${seed}`)
  console.log(`  right card first        ${share(result.first, result.views)}   (${result.first} of ${result.views})`)
  console.log(`  right printing first    ${share(result.printing, result.views)}`)
  console.log(`  right and sure          ${share(result.sure, result.views)}   (score ≥ ${SURE_SCORE}, lead ≥ ${SURE_MARGIN})`)
  console.log(`  WRONG and sure          ${share(result.wrongSure, result.views)}   (${result.wrongSure})`)
  console.log(`  right, at one look      ${share(result.instant, result.views)}   (score ≥ ${INSTANT_SCORE}, lead ≥ ${INSTANT_MARGIN}: counts without a second look, in sweep mode)`)
  console.log(`  NOT the card, at one look ${result.wrongInstant}   (wrong cards, cards of another set and empty guides together)`)
  if (unknown.length) console.log(`  card of ${otherCode.toUpperCase()} taken as sure ${share(result.strangerSure, result.strangers)}   (${result.strangerSure} of ${result.strangers})`)
  if (empty.length) console.log(`  empty guide taken as sure ${share(result.emptySure, result.empty)}   (${result.emptySure} of ${result.empty})`)
  console.log(`  one look                ${result.msMean.toFixed(1)} ms on average, ${result.msP95.toFixed(1)} ms at worst (95 %)`)
  const row = (label, items, field) => `  ${label.padEnd(24)}${[0.05, 0.25, 0.5, 0.75, 0.95].map((at) => percentile(items.map((item) => item[field]), at).toFixed(2)).join('  ')}`
  console.log('                          5 %   25 %  50 %  75 %  95 %')
  console.log(row('score, right card', right, 'score'))
  console.log(row('lead, right card', right, 'lead'))
  const wrong = [...known.filter((item) => !item.rightName), ...unknown, ...empty]
  if (wrong.length) {
    console.log(row('score, not the card', wrong, 'score'))
    console.log(row('lead, not the card', wrong, 'lead'))
  }

  // Which thresholds would keep every wrong answer out, and how many right ones they let through.
  console.log('  sure at score / lead → right cards kept, wrong ones let in')
  for (const score of [0.35, 0.4, 0.45, 0.5, 0.55, 0.6]) {
    const cells = [0.04, 0.07, 0.1, 0.14].map((lead) => {
      const kept = right.filter((item) => item.score >= score && item.lead >= lead).length
      const let_ = wrong.filter((item) => item.score >= score && item.lead >= lead).length
      return `${lead.toFixed(2)}: ${share(kept, result.views).padStart(7)} / ${String(let_).padStart(2)}`
    })
    console.log(`    ${score.toFixed(2)}   ${cells.join('   ')}`)
  }
  return result
}

const results = []
for (const kind of mode === 'both' ? ['guide', 'outline'] : [mode]) results.push(await run(kind))
if (flag('json')) console.log(JSON.stringify({ set: code, level, seed, results }))
