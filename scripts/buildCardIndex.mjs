// Builds the picture index the card scanner recognises cards with (utils/scanner/cardIndex.ts),
// one per booster set, from the card pictures in assets/img/cards (scripts/fetchCardImages.mjs):
//
//   public/scanner/sets/index.json   which sets have an index, with a hash of each
//   public/scanner/sets/<set>.json   the set's cards (id, name, set, collector number, image) and
//                                    which card and face each picture shows
//   public/scanner/sets/<set>.bin    the pictures' descriptions, ENTRY_SIZE signed bytes each
//
// Run it again after fetching pictures or after changing how pictures are described
// (then bump INDEX_VERSION in utils/scanner/cardIndex.ts):
//
//   node scripts/buildCardIndex.mjs            every downloaded booster set
//   node scripts/buildCardIndex.mjs --missing  only those without an index yet
//   node scripts/buildCardIndex.mjs tmt sos    only these
// The manifest is written after every set, so an interrupted run keeps what it built.
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import path from 'node:path'
import { ENTRY_SIZE, INDEX_VERSION } from '../utils/scanner/cardIndex.ts'
import { INDEX_DIR, describePictures, indexFileStem, readBoosterSets, readSetPictures } from './cardIndexData.mjs'

const boosterSets = await readBoosterSets()
const args = process.argv.slice(2)
const asked = args.filter((arg) => !arg.startsWith('--')).map((code) => code.toLowerCase())
const unknown = asked.filter((code) => !boosterSets[code])
if (unknown.length) throw new Error(`Not a downloaded booster set: ${unknown.join(', ')}`)
let codes = asked.length ? asked : Object.keys(boosterSets)

await mkdir(INDEX_DIR, { recursive: true })
const manifestFile = path.join(INDEX_DIR, 'index.json')
const previous = existsSync(manifestFile) ? JSON.parse(await readFile(manifestFile, 'utf8')) : null
// Sets built before with another way of describing pictures are dropped: they would not compare.
const manifest = { version: INDEX_VERSION, entrySize: ENTRY_SIZE, sets: previous?.version === INDEX_VERSION ? previous.sets : {} }
if (args.includes('--missing')) codes = codes.filter((code) => !manifest.sets[code])

for (const code of codes) {
  const started = Date.now()
  const { cards, pictures } = await readSetPictures(boosterSets[code])
  const bytes = await describePictures(pictures, (done, of) => {
    if (done % 100 === 0 || done === of) process.stdout.write(`\r${code}: ${done} / ${of} pictures`)
  })
  const name = cards[0]?.setName ?? code.toUpperCase()
  const hash = createHash('sha256').update(bytes).update(JSON.stringify(cards)).digest('hex').slice(0, 12)
  await writeFile(path.join(INDEX_DIR, `${indexFileStem(code)}.bin`), bytes)
  await writeFile(path.join(INDEX_DIR, `${indexFileStem(code)}.json`), JSON.stringify({
    version: INDEX_VERSION,
    set: code,
    name,
    cards,
    pictures: pictures.map((picture) => [picture.card, picture.face]),
  }))
  manifest.sets[code] = { name, cards: cards.length, pictures: pictures.length, hash }
  await writeFile(manifestFile, JSON.stringify(manifest, null, 1))
  process.stdout.write(`\r${code}: ${pictures.length} pictures of ${cards.length} cards, ${(bytes.length / 1048576).toFixed(1)} MB, ${((Date.now() - started) / 1000).toFixed(0)} s\n`)
}

await writeFile(manifestFile, JSON.stringify(manifest, null, 1))
console.log(`Index of ${Object.keys(manifest.sets).length} sets in ${path.relative(process.cwd(), INDEX_DIR)}`)
