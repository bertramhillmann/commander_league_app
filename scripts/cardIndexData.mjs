// Shared by buildCardIndex.mjs and benchCardIndex.mjs: the card pictures downloaded by
// fetchCardImages.mjs (assets/img/cards/<set>/), and the picture index made of them.
import { readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import jpeg from 'jpeg-js'
import { ENTRY_SIZE, describe, rasterFrom, storeDescription, wholePose } from '../utils/scanner/cardIndex.ts'

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
export const IMAGES_DIR = path.join(ROOT, 'assets', 'img', 'cards')
export const INDEX_DIR = path.join(ROOT, 'public', 'scanner', 'sets')
// A set's files are named after its code, except codes Windows keeps for devices (Conflux is
// "con"): no file can have such a name there, and git could not check it out. They get an
// underscore. utils/scanner/setRecognizer.ts reads them the same way.
export function indexFileStem(code) {
  return /^(?:con|prn|aux|nul|com\d|lpt\d)$/i.test(code) ? `${code}_` : code
}

/**
 * Booster set → the Scryfall sets whose cards come out of its boosters (assets/img/cards/sets.json),
 * newest first. Only those whose pictures are all downloaded.
 */
export async function readBoosterSets() {
  const file = path.join(IMAGES_DIR, 'sets.json')
  if (!existsSync(file)) throw new Error('No card pictures yet: run "node scripts/fetchCardImages.mjs" first.')
  const { boosterSets, starterSets, sets } = JSON.parse(await readFile(file, 'utf8'))
  return Object.fromEntries(Object.entries(boosterSets ?? starterSets)
    .filter(([, members]) => members.every((member) => sets[member]?.images > 0)))
}

/** A JPEG file as RGBA pixels. */
export async function readPicture(file) {
  const { width, height, data } = jpeg.decode(await readFile(file), { useTArray: true, formatAsRGBA: true, maxResolutionInMP: 8 })
  return { width, height, data }
}

/**
 * The cards and pictures of a booster set, in the order they are indexed: its Scryfall
 * sets one after another, each by collector number.
 *   cards:    what the scanner tells of a card once it is recognised
 *   pictures: one per image file: which card, which face, and the file
 */
export async function readSetPictures(codes) {
  const cards = []
  const pictures = []
  for (const code of codes) {
    const dir = path.join(IMAGES_DIR, code)
    const list = JSON.parse(await readFile(path.join(dir, 'cards.json'), 'utf8'))
    const images = JSON.parse(await readFile(path.join(dir, 'images.json'), 'utf8'))
    const cardAt = new Map()
    for (const card of list) {
      const image = card.image_uris?.normal ?? card.card_faces?.[0]?.image_uris?.normal
      cardAt.set(card.id, cards.length)
      cards.push({
        id: card.id,
        name: card.name,
        set: card.set,
        setName: card.set_name,
        cn: card.collector_number,
        ...(image ? { image } : {}),
      })
    }
    for (const image of images) {
      const card = cardAt.get(image.id)
      if (card === undefined) throw new Error(`${code}/images.json names a card that cards.json does not have: ${image.id}`)
      pictures.push({ card, face: image.face, file: path.join(dir, image.file) })
    }
  }
  return { cards, pictures }
}

/** The stored descriptions (see utils/scanner/cardIndex.ts) of these pictures, one after another. */
export async function describePictures(pictures, onProgress = () => {}) {
  const bytes = new Int8Array(pictures.length * ENTRY_SIZE)
  for (let index = 0; index < pictures.length; index++) {
    const picture = await readPicture(pictures[index].file)
    const raster = rasterFrom(picture.data, picture.width, picture.height)
    storeDescription(describe(raster, wholePose(raster)), bytes, index * ENTRY_SIZE)
    onProgress(index + 1, pictures.length)
  }
  return bytes
}
