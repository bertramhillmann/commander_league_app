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
  if (entry.kind === 'cards.event-set-added') {
    const event = entry.eventSet
    const booster = event ? ` (${event.label}, booster ${event.booster} of ${event.boosters})` : ''
    const via = entry.via ? ` via ${ADMIN_LOG_VIA_LABELS[entry.via]}` : ''
    return {
      title: copies === 1 ? 'Event-Set card added' : `${copies} Event-Set cards added`,
      message: `${entry.player} added ${cards}${booster}${via}. ${copies === 1 ? 'It waits' : 'They wait'} for your confirmation.`,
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

/** Most cards one confirm or decline request may decide. */
export const MAX_REVIEW_CARDS = 200

/**
 * The cards of a confirm or decline request: `cardName` for one card, or
 * `cardNames` for several at once (one log entry's cards). Duplicates go.
 */
export function readReviewCardNames(body: { cardName?: unknown, cardNames?: unknown } | null | undefined) {
  const raw = Array.isArray(body?.cardNames) ? body.cardNames : [body?.cardName]
  const names = raw.map((name) => (typeof name === 'string' ? name.trim() : '')).filter((name) => name && name.length <= 200)
  const unique = [...new Map(names.map((name) => [cardNameKey(name), name])).values()]
  if (!unique.length) throw createError({ statusCode: 400, statusMessage: 'Which card should be decided?' })
  if (unique.length > MAX_REVIEW_CARDS) throw createError({ statusCode: 400, statusMessage: `Decide at most ${MAX_REVIEW_CARDS} cards at once` })
  return unique
}

/**
 * An admin confirmed or declined a player's irregular cards: every logged
 * irregular addition of them not decided yet shows that decision.
 */
export async function recordIrregularReview(playerName: string, cardNames: string[], status: AdminLogReview, admin: string) {
  const keys = [...new Set(cardNames.map(cardNameKey))]
  if (!keys.length) return
  await AdminLog.updateMany(
    { kind: { $in: REVIEWABLE_LOG_KINDS }, playerKey: normalizeDeckIdentityKey(playerName), 'cards.key': { $in: keys } },
    { $set: { 'cards.$[card].review': { status, by: admin, at: new Date() } } },
    { arrayFilters: [{ 'card.key': { $in: keys }, 'card.review': { $exists: false } }] },
  ).catch((error) => console.warn('[Admin log] Could not record a review', error?.message))
}

/** Tells the player, in one notification, what an admin decided about their irregular cards. Never throws. */
export async function notifyIrregularReview(
  playerName: string,
  cards: Array<{ name: string, copies: number }>,
  status: AdminLogReview,
  admin: string,
  details: { decks?: string[] } = {},
) {
  const recipientKey = normalizeDeckIdentityKey(playerName)
  if (!cards.length || !recipientKey || recipientKey === normalizeDeckIdentityKey(admin)) return
  const single = cards.length === 1
  const only = cards[0]!
  const copies = single
    ? (only.copies === 1 ? only.name : `${only.copies} copies of ${only.name}`)
    : describeLogCards(cards.map((card) => ({ name: card.name, quantity: card.copies })), 6)
  const subject = single ? only.name : `${cards.length} cards`
  const pronoun = single ? 'It' : 'They'
  const decks = details.decks?.length ? ` ${pronoun} left ${details.decks.length === 1 ? 'the deck' : 'the decks'} ${details.decks.join(', ')}.` : ''
  const text = status === 'confirmed'
    ? { title: `${subject} confirmed`, message: `${admin} confirmed ${copies}. ${pronoun} can go into your decks now.` }
    : { title: `${subject} declined`, message: `${admin} declined ${copies} and took ${single ? 'it' : 'them'} out of your cardpool.${decks}` }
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
    ...(doc.eventSet?.label ? {
      eventSet: {
        eventId: doc.eventSet.eventId ?? '',
        label: doc.eventSet.label,
        booster: doc.eventSet.booster ?? 0,
        boosters: doc.eventSet.boosters ?? 0,
      },
    } : {}),
    createdAt: doc.createdAt.toISOString(),
  }
}
