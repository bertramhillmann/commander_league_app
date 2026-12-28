import mongoose from 'mongoose'
import { Player, type IPlayerPurchase } from '../models/Player'
import { ShopReturn, type IShopReturn } from '../models/ShopReturn'
import { Decklist } from '../models/Decklist'
import { Notification } from '../models/Notification'
import { loadCardpoolCards, removePurchaseCards } from './cardpoolCards'
import { removeCardsCopies } from './cardpoolRemoval'
import { parseAdmins } from './playerAuth'
import { purchasedDeckSlots } from '~/utils/shopOptions'
import { formatPurchaseDate } from '~/utils/loosterPurchases'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import { isLoosterPending } from '~/utils/loosterWitness'
import { MAX_RETURN_NOTE_LENGTH, purchaseReturnKind, type ShopReturnEntry } from '~/utils/shopReturns'

type StoredPurchase = IPlayerPurchase & { _id: mongoose.Types.ObjectId | string }
type StoredReturn = IShopReturn & { _id: mongoose.Types.ObjectId }

function fmtPoints(value: number) {
  return Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/\.?0+$/, '')
}

/**
 * Why this purchase cannot be returned as things stand ('' when it can): a
 * Looster whose cards are in the cardpool already, a bought card that is no
 * longer there (traded away). Says nothing about a request already made.
 */
export async function purchaseReturnBlocker(player: { nameKey: string }, purchase: StoredPurchase) {
  const id = String(purchase._id)
  const kind = purchaseReturnKind(purchase.type)
  if (kind !== 'looster' && kind !== 'card') return ''

  const pool = await loadCardpoolCards(player.nameKey)
  const copies = pool.filter((card) => card.purchaseId === id)
  if (kind === 'looster') {
    return (purchase.cards?.length ?? 0) > 0 || copies.length > 0
      ? 'Cards from this Looster are in the cardpool already.'
      : ''
  }
  return copies.length ? '' : `${purchase.name} is no longer in the cardpool (traded away?).`
}

export function formatShopReturn(doc: StoredReturn, blocker = ''): ShopReturnEntry {
  return {
    id: doc._id.toString(),
    player: doc.player,
    purchaseId: doc.purchaseId,
    purchase: {
      name: doc.purchase.name,
      type: doc.purchase.type,
      cost: Number(doc.purchase.cost ?? 0),
      set: doc.purchase.set ?? '',
      setName: doc.purchase.setName ?? '',
      date: formatPurchaseDate(doc.purchase.date ?? null),
      priceEuro: Number(doc.purchase.priceEuro ?? 0),
    },
    status: doc.status,
    requestedAt: doc.requestedAt.toISOString(),
    ...(doc.decidedAt ? { decidedAt: doc.decidedAt.toISOString() } : {}),
    ...(doc.decidedBy ? { decidedBy: doc.decidedBy } : {}),
    ...(doc.note ? { note: doc.note } : {}),
    ...(doc.decks?.length ? { decks: doc.decks } : {}),
    ...(blocker ? { blocker } : {}),
  }
}

export function readReturnNote(value: unknown) {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, MAX_RETURN_NOTE_LENGTH) : ''
}

const adminNoticeId = (returnId: string) => `shop-return:${returnId}`

/** Admins' notifications about a return are read once it is decided or withdrawn. Never throws. */
async function retireAdminNotices(returnId: string) {
  await Notification.updateMany(
    { sourceEventId: adminNoticeId(returnId), readAt: null },
    { $set: { readAt: new Date() } },
  ).catch((error) => console.warn('[Shop returns] Could not retire admin notifications', error?.message))
}

/** Tells every admin (except the player, if they are one) about a new return request. Never throws. */
async function notifyAdmins(doc: StoredReturn) {
  const playerKey = doc.playerKey
  const admins = [...new Set(parseAdmins(useRuntimeConfig().admins).map(normalizeDeckIdentityKey))]
    .filter((key) => key && key !== playerKey)
  await Promise.all(admins.map((recipientKey) => Notification.create({
    recipientKey,
    sourceEventId: adminNoticeId(doc._id.toString()),
    type: 'shop.return-requested',
    title: 'Return requested',
    message: `${doc.player} asks to return ${doc.purchase.name} (${fmtPoints(doc.purchase.cost)} L-Pts). It waits for your decision.`,
    players: [doc.player],
    createdAt: doc.requestedAt,
  }).catch((error) => console.warn('[Shop returns] Could not notify an admin', error?.message))))
}

/** Tells the player what an admin decided. Never throws. */
async function notifyPlayer(doc: StoredReturn) {
  const recipientKey = doc.playerKey
  const admin = doc.decidedBy ?? ''
  if (!recipientKey || recipientKey === normalizeDeckIdentityKey(admin)) return
  const name = doc.purchase.name
  let text: { title: string, message: string }
  if (doc.status === 'confirmed') {
    const kind = purchaseReturnKind(doc.purchase.type)
    const extra = kind === 'card'
      ? ` ${name} left your cardpool.${doc.decks?.length ? ` It left ${doc.decks.length === 1 ? 'the deck' : 'the decks'} ${doc.decks.join(', ')}.` : ''}`
      : kind === 'slot' ? ' Your decks have one game changer / combo slot less.' : ''
    text = { title: `${name} returned`, message: `${admin} confirmed your return: ${fmtPoints(doc.purchase.cost)} L-Points are back.${extra}` }
  } else {
    text = { title: `Return of ${name} denied`, message: `${admin} denied your return of ${name}.${doc.note ? ` "${doc.note}"` : ''}` }
  }
  await Notification.create({
    recipientKey,
    sourceEventId: `shop-return-review:${doc._id.toString()}`,
    type: 'shop.return-reviewed',
    ...text,
    players: [admin],
    createdAt: doc.decidedAt ?? new Date(),
  }).catch((error) => console.warn('[Shop returns] Could not notify the player', error?.message))
}

/**
 * The player asks to return one of their purchases. The purchase is marked
 * (one request per purchase), the request is recorded, and admins are told.
 */
export async function requestShopReturn(playerName: string, purchaseId: string) {
  if (!mongoose.Types.ObjectId.isValid(purchaseId)) {
    throw createError({ statusCode: 404, statusMessage: 'Purchase not found' })
  }
  const player = await Player.findOne({ name: playerName }).select('name nameKey purchases').lean()
  const purchase = player?.purchases?.find((entry) => String((entry as StoredPurchase)._id) === purchaseId) as StoredPurchase | undefined
  if (!player || !purchase) throw createError({ statusCode: 404, statusMessage: 'Purchase not found' })

  if (purchase.returnRequest?.status === 'pending') {
    throw createError({ statusCode: 400, statusMessage: 'A return of this purchase is requested already.' })
  }
  if (purchase.returnRequest?.status === 'denied') {
    throw createError({ statusCode: 400, statusMessage: 'An admin denied the return of this purchase already.' })
  }
  if (isLoosterPending(purchase)) {
    throw createError({ statusCode: 400, statusMessage: 'This Looster waits for its witness or an admin to confirm it. It cannot be returned before.' })
  }
  const blocker = await purchaseReturnBlocker(player, purchase)
  if (blocker) throw createError({ statusCode: 400, statusMessage: `${blocker} It cannot be returned.` })

  const requestedAt = new Date()
  // The check is part of the write: two requests at once cannot both go through.
  const marked = await Player.updateOne(
    { _id: player._id, purchases: { $elemMatch: { _id: purchase._id, 'returnRequest.status': { $exists: false } } } },
    { $set: { 'purchases.$.returnRequest': { status: 'pending', requestedAt } } },
  )
  if (marked.modifiedCount === 0) {
    throw createError({ statusCode: 409, statusMessage: 'This purchase changed meanwhile. Reload and try again.' })
  }

  let saved: StoredReturn
  try {
    const created = await ShopReturn.create({
      player: player.name,
      playerKey: normalizeDeckIdentityKey(player.name),
      purchaseId,
      purchase: {
        name: purchase.name,
        type: purchase.type,
        cost: Number(purchase.cost ?? 0),
        set: purchase.set ?? '',
        setName: purchase.set_name ?? '',
        date: purchase.date,
        priceEuro: Number(purchase.priceEuro ?? 0),
      },
      status: 'pending',
      requestedAt,
    })
    saved = created.toObject() as StoredReturn
  } catch (error) {
    await Player.updateOne({ _id: player._id, 'purchases._id': purchase._id }, { $unset: { 'purchases.$.returnRequest': '' } })
    throw error
  }

  await notifyAdmins(saved)
  return formatShopReturn(saved)
}

/** The player takes back a request no admin decided yet. */
export async function withdrawShopReturn(playerName: string, purchaseId: string) {
  const removed = await ShopReturn.findOneAndDelete({ player: playerName, purchaseId, status: 'pending' }).lean()
  if (!removed) {
    throw createError({ statusCode: 400, statusMessage: 'There is no open return of this purchase to withdraw.' })
  }
  await Player.updateOne(
    { name: playerName, purchases: { $elemMatch: { _id: purchaseId, 'returnRequest.status': 'pending' } } },
    { $unset: { 'purchases.$.returnRequest': '' } },
  )
  await retireAdminNotices(removed._id.toString())
}

async function claimPending(returnId: string, update: Record<string, unknown>) {
  if (!mongoose.Types.ObjectId.isValid(returnId)) throw createError({ statusCode: 404, statusMessage: 'Return not found' })
  const claimed = await ShopReturn.findOneAndUpdate({ _id: returnId, status: 'pending' }, { $set: update }, { new: true }).lean()
  if (claimed) return claimed as StoredReturn
  const existing = await ShopReturn.findById(returnId).select('status').lean()
  if (!existing) throw createError({ statusCode: 404, statusMessage: 'This return is gone: the player withdrew it, or the purchase was deleted.' })
  throw createError({ statusCode: 409, statusMessage: existing.status === 'processing' ? 'Another admin is confirming this return right now.' : `This return is ${existing.status} already.` })
}

/**
 * Hand-filled slots (decks without cards) beyond what the player still has go.
 * Decks built in the cardpool count their slots from their cards: those over
 * the limit get flagged by the deck rules.
 */
async function trimHandFilledSlots(player: { _id: unknown, nameKey: string }) {
  const fresh = await Player.findById(player._id).select('purchases.type').lean()
  // The free slot counts whatever the season: a return should not wipe it.
  const capacity = 1 + purchasedDeckSlots(fresh?.purchases)
  await Decklist.updateMany(
    { playerNameKey: player.nameKey, [`gameChangerSlots.${capacity}`]: { $exists: true } },
    [{ $set: { gameChangerSlots: { $slice: ['$gameChangerSlots', capacity] } } }],
  )
}

/**
 * An admin confirms a return: the bought card leaves the cardpool (and its
 * decks, with its last copy), the purchase leaves the shop history, which
 * gives its L-Points back, and slots beyond the remaining ones go.
 */
export async function confirmShopReturn(returnId: string, admin: string) {
  const claimed = await claimPending(returnId, { status: 'processing' })
  const release = () => ShopReturn.updateOne({ _id: claimed._id, status: 'processing' }, { $set: { status: 'pending' } })

  let decks: string[] = []
  let player!: { _id: unknown, name: string, nameKey: string }
  try {
    const stored = await Player.findOne({ name: claimed.player }).select('name nameKey purchases').lean()
    const purchase = stored?.purchases?.find((entry) => String((entry as StoredPurchase)._id) === claimed.purchaseId) as StoredPurchase | undefined
    if (!stored || !purchase) throw createError({ statusCode: 409, statusMessage: 'This purchase is not in the shop history any more.' })
    player = stored
    const blocker = await purchaseReturnBlocker(stored, purchase)
    if (blocker) throw createError({ statusCode: 400, statusMessage: `${blocker} Deny the return instead.` })

    const kind = purchaseReturnKind(purchase.type)
    if (kind === 'card') {
      const result = await removeCardsCopies(stored, [purchase.cards?.[0] || purchase.name], (copies) =>
        copies.filter((card) => card.purchaseId === claimed.purchaseId))
      if (!result.cards[0]?.removed) {
        throw createError({ statusCode: 400, statusMessage: `${purchase.name} is no longer in the cardpool. Deny the return instead.` })
      }
      decks = result.decks
    }

    const pulled = await Player.updateOne(
      {
        _id: stored._id,
        purchases: {
          $elemMatch: {
            _id: purchase._id,
            'returnRequest.status': 'pending',
            ...(kind === 'looster' ? { 'cards.0': { $exists: false } } : {}),
          },
        },
      },
      { $pull: { purchases: { _id: purchase._id } } },
    )
    if (pulled.modifiedCount === 0) {
      throw createError({ statusCode: 409, statusMessage: 'This purchase changed meanwhile. Reload and try again.' })
    }
  } catch (error) {
    await release()
    throw error
  }

  // The purchase is gone: whatever else is left of it goes too.
  await removePurchaseCards(player.name, claimed.purchaseId).catch((error) => console.warn('[Shop returns] Could not clear purchase cards', error?.message))
  if (purchaseReturnKind(claimed.purchase.type) === 'slot') {
    await trimHandFilledSlots(player).catch((error) => console.warn('[Shop returns] Could not trim slots', error?.message))
  }

  const decided = await ShopReturn.findByIdAndUpdate(
    claimed._id,
    { $set: { status: 'confirmed', decidedAt: new Date(), decidedBy: admin, ...(decks.length ? { decks } : {}) } },
    { new: true },
  ).lean() as StoredReturn
  await retireAdminNotices(returnId)
  await notifyPlayer(decided)
  return formatShopReturn(decided)
}

/** An admin denies a return: the purchase stays, marked as denied, and the player is told. */
export async function denyShopReturn(returnId: string, admin: string, note: string) {
  const decidedAt = new Date()
  const decided = await claimPending(returnId, { status: 'denied', decidedAt, decidedBy: admin, ...(note ? { note } : {}) })
  await Player.updateOne(
    { name: decided.player, 'purchases._id': decided.purchaseId },
    {
      $set: {
        'purchases.$.returnRequest': {
          status: 'denied',
          requestedAt: decided.requestedAt,
          decidedAt,
          decidedBy: admin,
          ...(note ? { note } : {}),
        },
      },
    },
  )
  await retireAdminNotices(returnId)
  await notifyPlayer(decided)
  return formatShopReturn(decided)
}

/** An admin deleted the purchase: an open return of it has nothing left to decide. */
export async function dropOpenShopReturns(purchaseId: string) {
  const open = await ShopReturn.find({ purchaseId, status: 'pending' }).select('_id').lean()
  if (!open.length) return
  await ShopReturn.deleteMany({ _id: { $in: open.map((doc) => doc._id) }, status: 'pending' })
  await Promise.all(open.map((doc) => retireAdminNotices(doc._id.toString())))
}
