import mongoose from 'mongoose'
import { Player } from '../models/Player'
import { cardCatalogDatabase, enqueueCardNames } from './cardCatalog'
import { mutateCardpool, pinCardpoolPrintings } from './cardpoolCards'
import { ensurePlayerExists, formatCardName } from './playerData'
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
  if (!CARD_SOURCES.includes(kind)) {
    throw createError({ statusCode: 400, statusMessage: 'Choose where these cards come from' })
  }
  const purchaseId = typeof raw.purchaseId === 'string' ? raw.purchaseId.trim() : ''
  if (kind === 'looster' && !mongoose.Types.ObjectId.isValid(purchaseId)) {
    throw createError({ statusCode: 400, statusMessage: 'Choose the Looster these cards came from' })
  }
  return {
    kind,
    ...(kind === 'looster' ? { purchaseId } : {}),
    ...(kind === 'initial' && raw.finalize === true ? { finalize: true } : {}),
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
 */
export async function addSourcedCards(playerName: string, cards: SourcedCard[], choice: SourceChoice) {
  const player = await ensurePlayerExists(playerName)
  const copies: SourcedCard[] = cards
    .map((card) => ({ ...card, name: formatCardName(card.name), quantity: Math.min(Math.max(1, Math.floor(card.quantity) || 1), MAX_COPIES_PER_CARD) }))
    .filter((card) => card.name && !isFreeBasicLand(card.name))

  if (choice.kind === 'initial' && !initialSetOpen(player)) {
    throw createError({ statusCode: 400, statusMessage: 'Your starting set is finalized already. Choose another source.' })
  }

  if (choice.kind === 'looster') {
    const purchase = player.purchases.find((entry: any) => String(entry._id) === choice.purchaseId && entry.type === 'looster')
    if (!purchase) throw createError({ statusCode: 400, statusMessage: 'That Looster is not one of yours' })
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
  if (copies.length) {
    const records: CardpoolCardRecord[] = copies.flatMap((card) => Array.from({ length: card.quantity }, () => ({
      name: card.name,
      ...(card.printing ? { printing: card.printing } : {}),
      source: choice.kind,
      ...(choice.kind === 'irregular' ? { irregular: true } : {}),
      ...(choice.kind === 'looster' ? { purchaseId: choice.purchaseId } : {}),
    })))
    await mutateCardpool(player, (current) => [...current, ...records])
    added = records.length
    await enqueueCardNames(copies.map((card) => card.name))
      .catch((error) => console.warn('[Card catalog] Could not queue added cards', error?.name))
    await pinCardpoolPrintings(player).catch((error) => console.warn('[Cardpool] Could not pin printings', error?.message))
  }

  if (choice.kind === 'initial') {
    const set = player.initialSet?.set || mostCommonSet(copies)
    await Player.updateOne({ _id: player._id }, {
      $set: {
        initialSet: {
          set,
          setName: player.initialSet?.setName || await setName(set),
          startedAt: player.initialSet?.startedAt ?? new Date(),
          finalizedAt: choice.finalize ? new Date() : null,
        },
      },
    })
  }

  return { added }
}
