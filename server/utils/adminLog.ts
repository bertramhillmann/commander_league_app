import { randomUUID } from 'node:crypto'
import { AdminLog, type IAdminLogEntry } from '../models/AdminLog'
import { Notification } from '../models/Notification'
import { parseAdmins } from './playerAuth'
import { cardNameKey } from '~/utils/cardpool'
import { ADMIN_LOG_VIA_LABELS, REVIEWABLE_LOG_KINDS, describeLogCards, type AdminLogEntry, type AdminLogReview } from '~/utils/adminLog'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'

type NewEntry = Omit<IAdminLogEntry, 'playerKey' | 'createdAt'>

/** Copies of the same card in one line each: [{ name, key, quantity }]. */
export function countLogCards(names: string[]) {
  const counts = new Map<string, { name: string, key: string, quantity: number }>()
  for (const name of names) {
    const key = cardNameKey(name)
    const entry = counts.get(key)
    if (entry) entry.quantity++
    else counts.set(key, { name, key, quantity: 1 })
  }
  return [...counts.values()]
}

function notificationText(entry: NewEntry) {
  const copies = entry.cards.reduce((sum, card) => sum + card.quantity, 0)
  const cards = describeLogCards(entry.cards, 4)
  if (entry.kind === 'cards.irregular-added') {
    const via = entry.via ? ` (${ADMIN_LOG_VIA_LABELS[entry.via]})` : ''
    return {
      title: copies === 1 ? 'Irregular card added' : `${copies} irregular cards added`,
      message: `${entry.player} added ${cards}${via}. ${copies === 1 ? 'It waits' : 'They wait'} for your confirmation.`,
    }
  }
  if (entry.kind === 'cards.initial-overshoot') {
    const display = entry.display
      ? ` (${entry.display.setName || entry.display.set.toUpperCase()}: ${entry.display.boosters} boosters, ${entry.display.expectedCards} cards)`
      : ''
    return {
      title: copies === 1 ? 'Starting display overshot by 1 card' : `Starting display overshot by ${copies} cards`,
      message: `${entry.player} added ${cards} beyond their starting display${display}. ${copies === 1 ? 'It waits' : 'They wait'} for your confirmation.`,
    }
  }
  const decks = entry.decks?.length ? ` It left ${entry.decks.length === 1 ? 'the deck' : 'the decks'} ${entry.decks.join(', ')}.` : ''
  return {
    title: copies === 1 ? 'Card removed from a cardpool' : `${copies} cards removed from a cardpool`,
    message: `${entry.player} removed ${cards} from their cardpool.${decks}`,
  }
}

/**
 * Writes an entry to the admin log and notifies every admin (except the player
 * who made the change, if they are one). Never throws: the cardpool changed
 * already, a failed log entry must not turn that into an error for the player.
 */
export async function recordAdminLog(entry: NewEntry) {
  if (!entry.cards.length) return
  try {
    const playerKey = normalizeDeckIdentityKey(entry.player)
    const saved = await AdminLog.create({ ...entry, playerKey, createdAt: new Date() })
    const text = notificationText(entry)
    const admins = [...new Set(parseAdmins(useRuntimeConfig().admins).map(normalizeDeckIdentityKey))]
      .filter((key) => key && key !== playerKey)
    // The notifications plugin pushes each insert to the admin's open sockets.
    await Promise.all(admins.map((recipientKey) => Notification.create({
      recipientKey,
      sourceEventId: `adminlog:${saved._id.toString()}`,
      type: 'admin.log',
      title: text.title,
      message: text.message,
      players: [entry.player],
      createdAt: saved.createdAt,
    }).catch((error) => console.warn('[Admin log] Could not notify an admin', error?.message))))
  } catch (error) {
    console.warn('[Admin log] Could not write an entry', (error as Error)?.message)
  }
}

/**
 * An admin confirmed or declined a player's irregular card: every logged
 * irregular addition of it not decided yet shows that decision.
 */
export async function recordIrregularReview(playerName: string, cardName: string, status: AdminLogReview, admin: string) {
  const key = cardNameKey(cardName)
  await AdminLog.updateMany(
    { kind: { $in: REVIEWABLE_LOG_KINDS }, playerKey: normalizeDeckIdentityKey(playerName), 'cards.key': key },
    { $set: { 'cards.$[card].review': { status, by: admin, at: new Date() } } },
    { arrayFilters: [{ 'card.key': key, 'card.review': { $exists: false } }] },
  ).catch((error) => console.warn('[Admin log] Could not record a review', error?.message))
}

/** Tells the player what an admin decided about their irregular card. Never throws. */
export async function notifyIrregularReview(
  playerName: string,
  cardName: string,
  status: AdminLogReview,
  admin: string,
  details: { copies: number, decks?: string[] },
) {
  const recipientKey = normalizeDeckIdentityKey(playerName)
  if (!recipientKey || recipientKey === normalizeDeckIdentityKey(admin)) return
  const copies = details.copies === 1 ? cardName : `${details.copies} copies of ${cardName}`
  const decks = details.decks?.length ? ` It left ${details.decks.length === 1 ? 'the deck' : 'the decks'} ${details.decks.join(', ')}.` : ''
  const text = status === 'confirmed'
    ? { title: `${cardName} confirmed`, message: `${admin} confirmed ${copies}. It can go into your decks now.` }
    : { title: `${cardName} declined`, message: `${admin} declined ${copies} and took it out of your cardpool.${decks}` }
  await Notification.create({
    recipientKey,
    sourceEventId: `irregular-review:${randomUUID()}`,
    type: 'cardpool.reviewed',
    ...text,
    players: [admin],
    createdAt: new Date(),
  }).catch((error) => console.warn('[Admin log] Could not notify the player', error?.message))
}

export function formatAdminLogEntry(
  doc: IAdminLogEntry & { _id: { toString(): string } },
  /** Irregular entries: copies still irregular in the player's cardpool, by card key. */
  irregularNow?: Map<string, number>,
): AdminLogEntry {
  return {
    id: doc._id.toString(),
    kind: doc.kind,
    player: doc.player,
    cards: (doc.cards ?? []).map((card) => ({
      name: card.name,
      quantity: card.quantity,
      ...(card.review ? { review: { status: card.review.status, by: card.review.by, at: card.review.at.toISOString() } } : {}),
      ...(irregularNow ? { irregularNow: irregularNow.get(card.key || cardNameKey(card.name)) ?? 0 } : {}),
    })),
    ...(doc.via ? { via: doc.via } : {}),
    ...(doc.decks?.length ? { decks: doc.decks } : {}),
    ...(doc.display?.set ? {
      display: {
        set: doc.display.set,
        setName: doc.display.setName ?? '',
        boosters: doc.display.boosters ?? 0,
        expectedCards: doc.display.expectedCards ?? 0,
      },
    } : {}),
    createdAt: doc.createdAt.toISOString(),
  }
}
