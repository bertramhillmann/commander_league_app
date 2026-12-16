import type { CardPrinting } from '~/utils/cardpool'
import type { CollectorInfo } from './collector'
import { compareCards, FEATURE_H, FEATURE_W, printingFeature, type CardFeature } from './imageMatch'

// Finding the printing of a scanned card:
// 1. The set code and collector number from the card's bottom line (cards since
//    2014), read for a short while after the name, and checked against the
//    card's real printings, so a misread never picks a printing that does not exist.
// 2. Otherwise the camera's picture is compared with every printing's image (or
//    those of the read set, when only the number could not be read). The server
//    sends each printing's picture as a tiny grid along with the printings; only a
//    printing it has no grid for yet is downloaded by the phone itself.
// 3. If that is not clear either, the closest printing stays, marked as guessed.
// When the player named the set the cards come from (a Looster, the starting set, a
// draft), the card's printing in that set is taken without looking at pictures, or
// the pictures of only that set's printings are compared when it has several.
// Likewise for a card from the player's own cardpool: only the printings owned count.

/** How long after the name is recognised the bottom line may still be read. */
export const COLLECTOR_WINDOW_MS = 1500
/** Most printings compared by picture (newest first); a few cards have hundreds. */
const MAX_COMPARED = 80
/** A picture match counts as sure above this score, with this lead over the next printing. */
const IMAGE_SURE = 0.55
const IMAGE_MARGIN = 0.04
/** The catalog fetches printings it has not seen before in the background: ask again for a while. */
const PRINTINGS_RETRY_MS = 1500
const PRINTINGS_WAIT_MS = 9000

interface CatalogPrinting {
  id: string
  name: string
  set: string
  set_name?: string
  collector_number?: string
  image_uris?: { small?: string, normal?: string }
  card_faces?: Array<{ image_uris?: { small?: string, normal?: string } }>
  /** The grid of the printing's picture (see imageMatch), base64, from the server. */
  feature?: string
}

/** collector: read off the card. image: matched by picture. only: the card has one printing. owned: the one in the player's cardpool. set: the set the player named. default: a guess. */
export type PrintingMethod = 'collector' | 'image' | 'only' | 'owned' | 'set' | 'default'

export interface PrintingResult {
  name: string
  printing: CardPrinting
  setName: string
  imageUrl: string | null
  /** False when the printing is only a guess. */
  exact: boolean
  method: PrintingMethod
  /** Picture scores of the best and the next printing, for tuning. */
  score?: number
  runnerUp?: number
}

export interface PrintingSearch {
  /** A reading of the bottom line; true once it named one of the card's printings. */
  collector: (info: CollectorInfo) => boolean
  /** The reading time is over (or the card left the camera): decide now. */
  close: () => void
}

const normalizeNumber = (value: string) => value.replace(/^0+(?=\d)/, '').toLowerCase()
const imageOf = (card: CatalogPrinting, size: 'small' | 'normal') =>
  card.image_uris?.[size] ?? card.card_faces?.[0]?.image_uris?.[size] ?? null

function toResult(card: CatalogPrinting, method: PrintingMethod, exact: boolean, score?: number, runnerUp?: number): PrintingResult {
  return {
    name: card.name,
    printing: { id: card.id, set: card.set, ...(card.collector_number ? { collectorNumber: card.collector_number } : {}) },
    setName: card.set_name ?? card.set.toUpperCase(),
    imageUrl: imageOf(card, 'normal'),
    exact,
    method,
    ...(score !== undefined ? { score } : {}),
    ...(runnerUp !== undefined ? { runnerUp } : {}),
  }
}

async function fetchPrintings(name: string, isCancelled: () => boolean) {
  const until = Date.now() + PRINTINGS_WAIT_MS
  while (!isCancelled()) {
    const printings = await $fetch<CatalogPrinting[]>('/api/card-catalog/printings', { query: { name, features: 1 } })
    if (printings.length || Date.now() >= until) return printings
    await new Promise((resolve) => setTimeout(resolve, PRINTINGS_RETRY_MS))
  }
  return []
}

/** The printings among these the player owns; all of them when none is found (or the card is not owned). */
function ownedPrintings(printings: CatalogPrinting[], owned: CardPrinting[]) {
  const found = printings.filter((printing) => owned.some((own) => (own.id
    ? own.id === printing.id.toLowerCase()
    : own.set === printing.set.toLowerCase()
      && (!own.collectorNumber || normalizeNumber(own.collectorNumber) === normalizeNumber(printing.collector_number ?? '')))))
  return found.length ? found : printings
}

/** The printing a bottom-line reading names, or the printings of the set it names. */
function fromCollector(printings: CatalogPrinting[], info: CollectorInfo) {
  if (!info.set) return null
  const inSet = printings.filter((printing) => printing.set.toLowerCase() === info.set)
  if (!inSet.length) return null
  const number = info.collectorNumber ? normalizeNumber(info.collectorNumber) : ''
  const exact = number ? inSet.find((printing) => normalizeNumber(printing.collector_number ?? '') === number) : undefined
  if (exact) return { card: exact }
  if (inSet.length === 1) return { card: inSet[0]! }
  return { set: inSet }
}

/** The server's grid of a printing's picture, or null when it is missing or not of the expected size. */
function serverFeature(card: CatalogPrinting): CardFeature | null {
  if (!card.feature) return null
  try {
    const bytes = Uint8ClampedArray.from(atob(card.feature), (char) => char.charCodeAt(0))
    return bytes.length === FEATURE_W * FEATURE_H * 3 ? bytes : null
  } catch {
    return null
  }
}

/** Each printing's best score over the camera crops (one, or several when the outline is estimated). */
async function compareByImage(candidates: CatalogPrinting[], camera: CardFeature[]) {
  const scored = await Promise.all(candidates.slice(0, MAX_COMPARED).map(async (card) => {
    const url = imageOf(card, 'small')
    const feature = serverFeature(card) ?? (url ? await printingFeature(card.id, url) : null)
    const score = feature ? Math.max(...camera.map((crop) => compareCards(crop, feature))) : -Infinity
    return { card, score }
  }))
  scored.sort((left, right) => right.score - left.score)
  return scored
}

/**
 * Starts looking for the printing of a card just recognised. The scanner feeds it
 * bottom-line readings while the card is still in view; onResult gets the answer.
 */
export function startPrintingSearch(options: {
  name: string
  /** The camera's picture of the card (see cardFeature), or several crops of it. */
  features: CardFeature[]
  /** The set code the player said the cards come from, if any. */
  preferredSet?: string | null
  /** The printings of this card in the player's cardpool, when they scan cards of their own. */
  owned?: CardPrinting[]
  onResult: (result: PrintingResult) => void
  onError: () => void
}): PrintingSearch {
  let printings: CatalogPrinting[] | null = null
  const readings: CollectorInfo[] = []
  /** The printings of the set read off the card, when its number could not be read. */
  let readSet: CatalogPrinting[] | null = null
  let windowOpen = true
  let done = false
  const safety = setTimeout(() => close(), COLLECTOR_WINDOW_MS + 500)

  function finish(result: PrintingResult) {
    if (done) return
    done = true
    clearTimeout(safety)
    options.onResult(result)
  }

  function check(info: CollectorInfo) {
    if (!printings) return false
    const found = fromCollector(printings, info)
    if (found?.card) {
      finish(toResult(found.card, 'collector', true))
      return true
    }
    if (found?.set) readSet = found.set
    return false
  }

  async function decide() {
    if (done || windowOpen || !printings) return
    // The set the player named, unless the card's bottom line said otherwise.
    const preferred = options.preferredSet?.toLowerCase()
    const own = !readSet && preferred ? printings.filter((printing) => printing.set.toLowerCase() === preferred) : []
    if (own.length === 1) {
      finish(toResult(own[0]!, 'set', true))
      return
    }
    const candidates = readSet ?? (own.length ? own : printings)
    const [best, second] = await compareByImage(candidates, options.features)
    if (done) return
    if (!best || best.score === -Infinity) {
      finish(toResult(candidates[0]!, own.length ? 'set' : 'default', false))
      return
    }
    const sure = best.score >= IMAGE_SURE && best.score - (second?.score ?? -1) >= IMAGE_MARGIN
    finish(toResult(best.card, sure ? 'image' : own.length ? 'set' : 'default', sure, best.score, second?.score))
  }

  function close() {
    if (!windowOpen) return
    windowOpen = false
    void decide().catch(() => options.onError())
  }

  void (async () => {
    try {
      const list = await fetchPrintings(options.name, () => done)
      if (done) return
      if (!list.length) {
        // Not in the catalog yet: the server picks the default printing (and a read set, if any).
        const reading = readings.find((info) => info.set)
        const result = await $fetch<Omit<PrintingResult, 'method'>>('/api/card-catalog/scan-resolve', {
          method: 'POST',
          body: {
            name: options.name,
            set: reading?.set ?? options.preferredSet ?? options.owned?.[0]?.set,
            collectorNumber: reading ? reading.collectorNumber : options.owned?.[0]?.collectorNumber,
          },
        })
        finish({ ...result, method: result.exact ? 'collector' : 'default' })
        return
      }
      printings = options.owned?.length ? ownedPrintings(list, options.owned) : list
      if (printings.length === 1) {
        finish(toResult(printings[0]!, list.length === 1 ? 'only' : 'owned', true))
        return
      }
      for (const info of readings) if (check(info)) return
      await decide()
    } catch {
      if (!done) {
        done = true
        clearTimeout(safety)
        options.onError()
      }
    }
  })()

  return {
    collector(info) {
      if (done) return true
      readings.push(info)
      return check(info)
    },
    close,
  }
}
