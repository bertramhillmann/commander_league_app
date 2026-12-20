import mongoose from 'mongoose'
import { Player } from '../models/Player'
import { cardCatalogDatabase, enqueueCardNames } from './cardCatalog'
import { mutateCardpool, pinCardpoolPrintings } from './cardpoolCards'
import { ensurePlayerExists, formatCardName } from './playerData'
import { countLogCards, recordAdminLog } from './adminLog'
import { assertNotDraftLocked, assertStandardSet, loadDraftLockedSets, standardSetsOnly } from './standardSetRestriction'
import { chosenDisplay, loadStarterSettings } from './starterDisplay'
import type { AdminLogVia } from '~/utils/adminLog'
import {
  CARD_SOURCES,
  cardNameKey,
  isFreeBasicLand,
  type CardPrinting,
  type CardpoolCardRecord,
  type CardSource,
} from '~/utils/cardpool'

// Cards a player adds by hand (scanner, pasted list) always say where they came
// from: a Looster, a draft, their starting booster display, or anywhere else
// ("irregular", which an admin has to confirm before the cards can be played).

export interface SourceChoice {
  kind: CardSource
  /** The Looster purchase the cards came out of (kind 'looster'). */
  purchaseId?: string
  /** Starting set: these were the last cards of it, no more can be added. */
  finalize?: boolean
  /** The set the player named for the cards (a draft's), lower case. */
  set?: string
}

export interface SourcedCard {
  name: string
  quantity: number
  printing?: CardPrinting
}

const MAX_COPIES_PER_CARD = 250

export function parseSourceChoice(value: unknown): SourceChoice {
  const raw = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>
  const kind = raw.kind as CardSource
  // Shop cards only come in through their purchase.
  if (!CARD_SOURCES.includes(kind) || kind === 'shop') {
    throw createError({ statusCode: 400, statusMessage: 'Choose where these cards come from' })
  }
  const purchaseId = typeof raw.purchaseId === 'string' ? raw.purchaseId.trim() : ''
  if (kind === 'looster' && !mongoose.Types.ObjectId.isValid(purchaseId)) {
    throw createError({ statusCode: 400, statusMessage: 'Choose the Looster these cards came from' })
  }
  const set = typeof raw.set === 'string' ? raw.set.trim().toLowerCase() : ''
  return {
    kind,
    ...(kind === 'looster' ? { purchaseId } : {}),
    ...(kind === 'initial' && raw.finalize === true ? { finalize: true } : {}),
    ...(/^[a-z0-9]{2,6}$/.test(set) ? { set } : {}),
  }
}

/** The starting set is open while it is not finalized. */
export function initialSetOpen(player: { initialSet?: { finalizedAt?: Date | null } | null }) {
  return !player.initialSet?.finalizedAt
}

/** The set most copies belong to: what a booster display is called after. */
function mostCommonSet(cards: SourcedCard[]) {
  const counts = new Map<string, number>()
  for (const card of cards) {
    const set = card.printing?.set
    if (set) counts.set(set, (counts.get(set) ?? 0) + card.quantity)
  }
  return [...counts.entries()].sort((left, right) => right[1] - left[1])[0]?.[0] ?? ''
}

async function setName(code: string) {
  if (!code) return ''
  const db = await cardCatalogDatabase()
  const set = await db.collection('scryfallsets').findOne({ code }, { projection: { _id: 0, name: 1 } }).catch(() => null)
  return typeof set?.name === 'string' ? set.name : ''
}

function scryfallUrl(printing: CardPrinting | undefined) {
  if (!printing?.set || !printing.collectorNumber) return ''
  return `https://scryfall.com/card/${encodeURIComponent(printing.set)}/${encodeURIComponent(printing.collectorNumber)}`
}

/**
 * Adds every copy of the given cards to the player's cardpool, tagged with
 * their source. Unlike a plain list import nothing is skipped because the
 * player owns the card already: an opened Looster with a second Sol Ring is a
 * second Sol Ring. Free basic lands are in every cardpool and are left out.
 * Looster cards also go onto their purchase, so the shop shows them.
 * Irregular cards go into the admin log (via: how they came in), and admins are told.
 */
export async function addSourcedCards(playerName: string, cards: SourcedCard[], choice: SourceChoice, via?: AdminLogVia) {
  const player = await ensurePlayerExists(playerName)
  const copies: SourcedCard[] = cards
    .map((card) => ({ ...card, name: formatCardName(card.name), quantity: Math.min(Math.max(1, Math.floor(card.quantity) || 1), MAX_COPIES_PER_CARD) }))
    .filter((card) => card.name && !isFreeBasicLand(card.name))

  if (choice.kind === 'initial' && !initialSetOpen(player)) {
    throw createError({ statusCode: 400, statusMessage: 'Your starting set is finalized already. Choose another source.' })
  }

  // With allowed starter sets configured, the starting set is the booster display the
  // player chose: each addition is one of its boosters, and copies beyond the display's
  // card count (boosters × 15 or 14) wait for an admin like irregular cards.
  const display = choice.kind === 'initial' ? chosenDisplay(player) : null
  if (choice.kind === 'initial' && !display && copies.length && (await loadStarterSettings()).sets.length) {
    throw createError({ statusCode: 400, statusMessage: 'Choose your starting display first.' })
  }

  const purchase = choice.kind === 'looster'
    ? player.purchases.find((entry: any) => String(entry._id) === choice.purchaseId && entry.type === 'looster')
    : undefined
  if (choice.kind === 'looster' && !purchase) throw createError({ statusCode: 400, statusMessage: 'That Looster is not one of yours' })
  if (choice.kind === 'looster' && purchase?.returnRequest?.status === 'pending') {
    throw createError({ statusCode: 400, statusMessage: 'That Looster waits for an admin to confirm its return. Withdraw the return in your shop history to add its cards.' })
  }

  // The set is the one the source names: the Looster's, the starting set's, the one typed
  // for a draft; else the one most of the cards are printed in. Irregular cards name none:
  // an admin confirms them.
  if (copies.length && choice.kind !== 'irregular') {
    const set = choice.kind === 'looster'
      ? purchase?.set
      : choice.kind === 'initial'
        ? player.initialSet?.set || choice.set || mostCommonSet(copies)
        : choice.set || mostCommonSet(copies)
    // A new set opens with the league's draft of it, not with its release. A Looster bought
    // without a set is judged by its cards.
    assertNotDraftLocked(set || mostCommonSet(copies), await loadDraftLockedSets())
    // With the shop setting on, Loosters, drafts and starting sets only from sets that were once Standard legal.
    if (await standardSetsOnly()) {
      assertStandardSet(set, choice.kind === 'looster' ? 'Looster' : choice.kind === 'initial' ? 'starting set' : 'draft')
    }
  }

  if (choice.kind === 'looster' && purchase) {
    if (copies.length) {
      const names = copies.flatMap((card) => Array.from({ length: card.quantity }, () => card.name))
      const known = new Set((purchase.cardPrintings ?? []).map((printing) => cardNameKey(printing.name)))
      const printings = [...new Map(copies
        .filter((card) => scryfallUrl(card.printing) && !known.has(cardNameKey(card.name)))
        .map((card) => [cardNameKey(card.name), { name: card.name, scryfallUrl: scryfallUrl(card.printing), setCode: card.printing!.set }])).values()]
      await Player.updateOne(
        { _id: player._id, 'purchases._id': choice.purchaseId },
        { $push: { 'purchases.$.cards': { $each: names }, 'purchases.$.cardPrintings': { $each: printings } } },
      )
    }
  }

  let added = 0
  let overshoot: CardpoolCardRecord[] = []
  if (copies.length) {
    const records: CardpoolCardRecord[] = copies.flatMap((card) => Array.from({ length: card.quantity }, () => ({
      name: card.name,
      ...(card.printing ? { printing: card.printing } : {}),
      source: choice.kind,
      ...(choice.kind === 'irregular' ? { irregular: true } : {}),
      ...(choice.kind === 'looster' ? { purchaseId: choice.purchaseId } : {}),
    })))
    await mutateCardpool(player, (current) => {
      if (!display) return [...current, ...records]
      // Room left in the display: copies past it are flagged for an admin.
      const room = Math.max(0, display.expectedCards - current.filter((card) => card.source === 'initial').length)
      const next = records.map((record, index) => (index < room ? record : { ...record, irregular: true }))
      overshoot = next.slice(room)
      return [...current, ...next]
    })
    added = records.length
    if (choice.kind === 'irregular') {
      await recordAdminLog({ kind: 'cards.irregular-added', player: player.name, cards: countLogCards(records.map((record) => record.name)), ...(via ? { via } : {}) })
    }
    if (overshoot.length && display) {
      await recordAdminLog({
        kind: 'cards.initial-overshoot',
        player: player.name,
        cards: countLogCards(overshoot.map((record) => record.name)),
        ...(via ? { via } : {}),
        display: { set: display.set, setName: display.setName, boosters: display.boosters, expectedCards: display.expectedCards },
      })
    }
    await enqueueCardNames(copies.map((card) => card.name))
      .catch((error) => console.warn('[Card catalog] Could not queue added cards', error?.name))
    await pinCardpoolPrintings(player).catch((error) => console.warn('[Cardpool] Could not pin printings', error?.message))
  }

  if (choice.kind === 'initial' && display) {
    // One more booster of the display; the last one closes the starting set.
    if (!copies.length) return { added, initial: initialProgress(display, display.boostersAdded, false, 0) }
    const updated = await Player.findOneAndUpdate(
      { _id: player._id },
      { $inc: { 'initialSet.boostersAdded': 1 }, $set: { 'initialSet.startedAt': player.initialSet?.startedAt ?? new Date() } },
      { new: true, projection: { initialSet: 1 } },
    ).lean()
    const boostersAdded = updated?.initialSet?.boostersAdded ?? display.boostersAdded + 1
    const finalized = boostersAdded >= display.boosters
    if (finalized) {
      await Player.updateOne({ _id: player._id, 'initialSet.finalizedAt': null }, { $set: { 'initialSet.finalizedAt': new Date() } })
    }
    return { added, initial: initialProgress(display, boostersAdded, finalized, overshoot.length) }
  }

  if (choice.kind === 'initial') {
    const set = player.initialSet?.set || mostCommonSet(copies)
    await Player.updateOne({ _id: player._id }, {
      $set: {
        'initialSet.set': set,
        'initialSet.setName': player.initialSet?.setName || await setName(set),
        'initialSet.startedAt': player.initialSet?.startedAt ?? new Date(),
        'initialSet.finalizedAt': choice.finalize ? new Date() : null,
      },
    })
  }

  return { added }
}

/** Where a player is with their starting display after adding a booster. */
export interface InitialProgress {
  boostersAdded: number
  boosters: number
  finalized: boolean
  /** Copies of this booster past the display's card count: they wait for an admin. */
  overshoot: number
}

function initialProgress(display: { boosters: number }, boostersAdded: number, finalized: boolean, overshoot: number): InitialProgress {
  return { boostersAdded, boosters: display.boosters, finalized, overshoot }
}
