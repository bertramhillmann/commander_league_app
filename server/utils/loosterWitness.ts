import mongoose from 'mongoose'
import { Player, type IPlayerPurchase } from '../models/Player'
import { Notification } from '../models/Notification'
import { loosterCardPrinting, syncPurchaseCards } from './cardpoolCards'
import { parseAdmins } from './playerAuth'
import { flattenPlayerPurchases } from './purchases'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import { formatPurchaseDate } from '~/utils/loosterPurchases'
import { formatPlayerName } from '~/utils/playerNames'
import type { LoosterPurchaseRecord } from '~/utils/loosterPurchases'

// A Looster bought with a witness is pending until the witness confirms it: the purchase
// is in the shop history (its L-Points are spent), but its cards stay out of the cardpool.
// Admins can confirm any pending Looster but their own; a witness who declines leaves it
// to them. See utils/loosterWitness.ts for the client side.

type StoredPurchase = IPlayerPurchase & { _id: mongoose.Types.ObjectId | string }

const witnessNoticeId = (purchaseId: string) => `looster-witness:${purchaseId}`

/** "Looster (OTJ, 2026-12-27)" */
function describeLooster(purchase: Pick<IPlayerPurchase, 'name' | 'set' | 'date'>) {
  const details = [purchase.set?.trim().toUpperCase(), formatPurchaseDate(purchase.date ?? null)].filter(Boolean)
  return `${purchase.name || 'Looster'}${details.length ? ` (${details.join(', ')})` : ''}`
}

const cardCount = (count: number) => `${count} card${count === 1 ? '' : 's'}`

/**
 * The witness named for a buyer's Looster: an active (not dormant) player other than the
 * buyer. Null when none was named.
 */
export async function resolveLoosterWitness(value: unknown, buyerName: string) {
  const name = typeof value === 'string' ? formatPlayerName(value) : ''
  if (!name) return null
  const key = normalizeDeckIdentityKey(name)
  if (key === normalizeDeckIdentityKey(buyerName)) {
    throw createError({ statusCode: 400, statusMessage: 'The witness has to be another player.' })
  }
  const player = await Player.findOne({ $or: [{ name }, { nameKey: key }] }).select('name nameKey dormant').lean()
  if (!player || player.dormant) {
    throw createError({ statusCode: 400, statusMessage: 'The witness has to be an active player of the league.' })
  }
  return { player: player.name, key: player.nameKey }
}

/** Asks the witness to confirm the Looster. Never throws. */
export async function notifyLoosterWitness(buyer: string, purchaseId: string, purchase: Pick<IPlayerPurchase, 'name' | 'set' | 'date'>, witness: { player: string, key: string }) {
  await Notification.create({
    recipientKey: witness.key,
    sourceEventId: witnessNoticeId(purchaseId),
    type: 'looster.witness-requested',
    title: 'Confirm a Looster',
    message: `${buyer} named you as the witness of their ${describeLooster(purchase)}. Its cards join their cardpool once you confirm it.`,
    players: [buyer],
    createdAt: new Date(),
  }).catch((error) => console.warn('[Looster witness] Could not notify the witness', error?.message))
}

/** The witness's missive about a Looster is read once it is decided or gone. Never throws. */
export async function retireLoosterWitnessNotices(purchaseId: string) {
  await Notification.updateMany(
    { sourceEventId: witnessNoticeId(purchaseId), readAt: null },
    { $set: { readAt: new Date() } },
  ).catch((error) => console.warn('[Looster witness] Could not retire notifications', error?.message))
}

/** Tells the buyer, and on a decline every admin, what was decided. Never throws. */
async function notifyDecision(
  buyer: { name: string, nameKey: string },
  purchaseId: string,
  purchase: StoredPurchase,
  decision: { status: 'confirmed' | 'declined', by: string, asAdmin: boolean },
) {
  const looster = describeLooster(purchase)
  const byKey = normalizeDeckIdentityKey(decision.by)
  const sends: Array<{ recipientKey: string, title: string, message: string }> = []

  if (decision.status === 'confirmed') {
    const cards = purchase.cards?.length ?? 0
    sends.push({
      recipientKey: buyer.nameKey,
      title: 'Looster confirmed',
      message: `${decision.by} confirmed your ${looster}${decision.asAdmin ? ' as an admin' : ''}.`
        + (cards ? ` Its ${cardCount(cards)} joined your cardpool.` : ' Cards you add to it now go straight into your cardpool.'),
    })
  } else {
    sends.push({
      recipientKey: buyer.nameKey,
      title: 'Looster declined by its witness',
      message: `${decision.by} declined to confirm your ${looster}. It waits for an admin now.`,
    })
    const admins = [...new Set(parseAdmins(useRuntimeConfig().admins).map(normalizeDeckIdentityKey))]
      .filter((key) => key && key !== buyer.nameKey && key !== byKey)
    for (const recipientKey of admins) {
      sends.push({
        recipientKey,
        title: 'Looster declined by its witness',
        message: `${decision.by} declined to confirm ${buyer.name}'s ${looster}. It waits for an admin to confirm it (shop history).`,
      })
    }
  }

  await Promise.all(sends
    .filter((send) => send.recipientKey && send.recipientKey !== byKey)
    .map((send) => Notification.create({
      ...send,
      sourceEventId: `looster-witness-review:${purchaseId}:${decision.status}`,
      type: 'looster.witness-reviewed',
      players: [decision.by, buyer.name],
      createdAt: new Date(),
    }).catch((error) => console.warn('[Looster witness] Could not send a decision', error?.message))))
}

/**
 * The witness confirms or declines a pending Looster, or an admin confirms it. A
 * confirmed Looster's cards join the buyer's cardpool. Admins cannot confirm their own.
 */
export async function decideLoosterWitness(options: {
  playerName: string
  purchaseId: string
  actor: string
  admin: boolean
  action: 'confirm' | 'decline'
}) {
  const { playerName, purchaseId, admin, action } = options
  const actor = formatPlayerName(options.actor)
  if (!mongoose.Types.ObjectId.isValid(purchaseId)) {
    throw createError({ statusCode: 404, statusMessage: 'Purchase not found' })
  }
  const player = await Player.findOne({ name: playerName }).select('name nameKey purchases').lean()
  const purchase = player?.purchases?.find((entry) => String((entry as StoredPurchase)._id) === purchaseId) as StoredPurchase | undefined
  if (!player || !purchase) throw createError({ statusCode: 404, statusMessage: 'Purchase not found' })

  const witness = purchase.witness
  if (!witness) throw createError({ statusCode: 400, statusMessage: 'This Looster has no witness to confirm it.' })
  if (witness.status === 'confirmed') throw createError({ statusCode: 400, statusMessage: 'This Looster is confirmed already.' })

  const actorKey = normalizeDeckIdentityKey(actor)
  const isWitness = witness.key === actorKey
  const isBuyer = player.nameKey === actorKey
  let asAdmin = false
  if (action === 'decline') {
    if (!isWitness) throw createError({ statusCode: 403, statusMessage: 'Only the witness can decline a Looster.' })
    if (witness.status !== 'pending') throw createError({ statusCode: 400, statusMessage: 'You declined this Looster already.' })
  } else if (!(isWitness && witness.status === 'pending')) {
    if (!admin) throw createError({ statusCode: 403, statusMessage: 'Only the witness or an admin can confirm this Looster.' })
    if (isBuyer) throw createError({ statusCode: 403, statusMessage: 'Your own Looster has to be confirmed by its witness or another admin.' })
    asAdmin = true
  }

  const status = action === 'confirm' ? 'confirmed' as const : 'declined' as const
  // The check is part of the write: two decisions at once cannot both go through.
  const decided = await Player.updateOne(
    { _id: player._id, purchases: { $elemMatch: { _id: purchase._id, 'witness.status': witness.status } } },
    {
      $set: {
        'purchases.$.witness.status': status,
        'purchases.$.witness.decidedAt': new Date(),
        'purchases.$.witness.decidedBy': actor,
      },
    },
  )
  if (decided.modifiedCount === 0) {
    throw createError({ statusCode: 409, statusMessage: 'This Looster changed meanwhile. Reload and try again.' })
  }

  // Its cards as they are now (an admin may have edited them meanwhile) join the cardpool.
  const fresh = await Player.findOne({ _id: player._id }).select('name nameKey purchases').lean()
  const current = (fresh?.purchases?.find((entry) => String((entry as StoredPurchase)._id) === purchaseId) ?? purchase) as StoredPurchase
  if (status === 'confirmed' && current.cards?.length) {
    await syncPurchaseCards(player.name, purchaseId, current.cards, (name) =>
      loosterCardPrinting(name, current.cardPrintings ?? [], current.set ?? ''))
  }

  await retireLoosterWitnessNotices(purchaseId)
  await notifyDecision(player, purchaseId, current, { status, by: actor, asAdmin })
  return flattenPlayerPurchases(player.name, fresh?.purchases ?? [])
}

/**
 * Loosters still waiting to be confirmed that this user can act on: those they are the
 * witness of, and for admins every other one not their own.
 */
export async function pendingLoostersFor(user: string, admin: boolean): Promise<LoosterPurchaseRecord[]> {
  const key = normalizeDeckIdentityKey(user)
  const query = admin
    ? { 'purchases.witness.status': { $in: ['pending', 'declined'] } }
    : { purchases: { $elemMatch: { 'witness.key': key, 'witness.status': 'pending' } } }
  const players = await Player.find(query).select('name nameKey purchases').lean()
  return players
    .flatMap((player) => flattenPlayerPurchases(player.name, (player.purchases ?? []).filter((purchase) => {
      const witness = purchase.witness
      if (!witness || witness.status === 'confirmed') return false
      if (witness.key === key) return witness.status === 'pending'
      return admin && player.nameKey !== key
    })))
    .sort((left, right) => (left.witness?.requestedAt ?? '').localeCompare(right.witness?.requestedAt ?? ''))
}
