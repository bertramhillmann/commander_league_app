import mongoose from 'mongoose'
import { Notification } from '../models/Notification'
import { PendingGame, type IPendingGame } from '../models/PendingGame'
import { Player } from '../models/Player'
import { assertFirstGameDeadline } from './firstGameDeadline'
import { saveGameEntry, type GameEntry } from './gameEntry'
import { parseAdmins } from './playerAuth'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import type { PendingGameEntry } from '~/utils/gameTypes'
import { formatDay } from '~/utils/leagueTimeline'
import { formatPlayerName } from '~/utils/playerNames'
import { leagueDayOf } from '~/utils/timeZone'

type StoredPendingGame = IPendingGame & { _id: mongoose.Types.ObjectId }

/** Games one player can have waiting at the same time. */
const MAX_WAITING = 10
/** Clocks differ a little; anything later has not been played yet. */
const FUTURE_TOLERANCE_MS = 15 * 60_000

const noticeId = (id: string) => `pending-game:${id}`
const alreadyDecided = () => createError({ statusCode: 409, statusMessage: 'This game was already decided or withdrawn.' })

function toEntry(doc: StoredPendingGame): PendingGameEntry {
  return {
    id: doc._id.toString(),
    submittedBy: doc.submittedBy,
    date: doc.date.toISOString(),
    createdAt: doc.createdAt.toISOString(),
    players: doc.players.map(({ name, commander, placement, eliminations, eliminatedBy, commanderCasts }) =>
      ({ name, commander, placement, eliminations, eliminatedBy, commanderCasts })),
    comments: (doc.comments ?? []).map(({ author, text }) => ({ author, text })),
  }
}

/** Every game waiting for approval, the longest waiting first. */
export async function listPendingGames(): Promise<PendingGameEntry[]> {
  return (await PendingGame.find({}).sort({ createdAt: 1 }).lean<StoredPendingGame[]>()).map(toEntry)
}

/** The same players, commanders and places on the same day: several players entered one game. */
function sameGame(doc: Pick<IPendingGame, 'date' | 'players'>, entry: GameEntry) {
  const signature = (game: Pick<IPendingGame, 'date' | 'players'>) => [
    leagueDayOf(game.date),
    ...game.players
      .map((player) => `${normalizeDeckIdentityKey(player.name)}|${normalizeDeckIdentityKey(player.commander)}|${player.placement}`)
      .sort(),
  ].join('\n')
  return signature(doc) === signature(entry)
}

/** Keeps a player's paper game until an admin decided about it, and tells the admins. */
export async function submitPendingGame(entry: GameEntry, playerName: string) {
  const submittedBy = formatPlayerName(playerName)
  if (entry.date.getTime() > Date.now() + FUTURE_TOLERANCE_MS) {
    throw createError({ statusCode: 400, statusMessage: 'This game starts in the future. Check the date and the time.' })
  }
  const keys = entry.players.map((player) => normalizeDeckIdentityKey(player.name))
  const known = new Set((await Player.find({ nameKey: { $in: keys } }).select('nameKey').lean()).map((player) => player.nameKey))
  const unknown = entry.players.filter((player) => !known.has(normalizeDeckIdentityKey(player.name))).map((player) => player.name)
  if (unknown.length) {
    throw createError({ statusCode: 400, statusMessage: `${unknown.join(', ')} ${unknown.length === 1 ? 'is not a player' : 'are not players'} of this league.` })
  }

  const submittedByKey = normalizeDeckIdentityKey(submittedBy)
  const waiting = await PendingGame.find({}).lean<StoredPendingGame[]>()
  if (waiting.some((doc) => sameGame(doc, entry))) {
    throw createError({ statusCode: 409, statusMessage: 'This game was already entered and waits for approval.' })
  }
  if (waiting.filter((doc) => doc.submittedByKey === submittedByKey).length >= MAX_WAITING) {
    throw createError({ statusCode: 400, statusMessage: `You already have ${MAX_WAITING} games waiting for approval.` })
  }

  const doc = await PendingGame.create({ ...entry, comments: entry.comments.length ? entry.comments : undefined, submittedBy, submittedByKey })
  await notifyAdmins(doc.toObject() as StoredPendingGame)
  return doc._id.toString()
}

/** Makes a waiting game a league game; safe when two admins approve it at once. Returns its game ID. */
export async function approvePendingGame(id: string, admin: string) {
  const doc = await findPendingGame(id)
  await assertFirstGameDeadline(doc.players.map((player) => player.name), doc.date.getTime())
  const gameId = await saveGameEntry(
    { date: doc.date, players: doc.players, comments: doc.comments ?? [] },
    async (session) => {
      const removed = await PendingGame.deleteOne({ _id: doc._id }, { session })
      if (!removed.deletedCount) throw alreadyDecided()
    },
  )
  await retireAdminNotices(id)
  await notifySubmitter(doc, admin, gameId)
  return gameId
}

export async function declinePendingGame(id: string, admin: string) {
  const doc = await findPendingGame(id)
  const removed = await PendingGame.deleteOne({ _id: doc._id })
  if (!removed.deletedCount) throw alreadyDecided()
  await retireAdminNotices(id)
  await notifySubmitter(doc, admin)
}

/** The player takes back a game they entered. */
export async function withdrawPendingGame(id: string, playerName: string) {
  const doc = await findPendingGame(id)
  if (doc.submittedByKey !== normalizeDeckIdentityKey(playerName)) {
    throw createError({ statusCode: 403, statusMessage: 'Only the player who entered this game can withdraw it.' })
  }
  const removed = await PendingGame.deleteOne({ _id: doc._id })
  if (!removed.deletedCount) throw alreadyDecided()
  await retireAdminNotices(id)
}

async function findPendingGame(id: string) {
  const doc = mongoose.Types.ObjectId.isValid(id) ? await PendingGame.findById(id).lean<StoredPendingGame>() : null
  if (!doc) throw alreadyDecided()
  return doc
}

// ── Missives ─────────────────────────────────────────────────────────────────

const dayOf = (doc: StoredPendingGame) => formatDay(leagueDayOf(doc.date))
const namesOf = (doc: StoredPendingGame) => doc.players.map((player) => player.name)

/** Tells every admin that a game waits for them. Never throws. */
async function notifyAdmins(doc: StoredPendingGame) {
  const admins = [...new Set(parseAdmins(useRuntimeConfig().admins).map(normalizeDeckIdentityKey))]
    .filter((key) => key && key !== doc.submittedByKey)
  // The notifications plugin pushes each insert to the admin's open sockets.
  await Promise.all(admins.map((recipientKey) => Notification.create({
    recipientKey,
    sourceEventId: noticeId(doc._id.toString()),
    type: 'game.submitted',
    title: 'Paper game waits for approval',
    message: `${doc.submittedBy} entered a game from ${dayOf(doc)} with ${namesOf(doc).join(', ')}.`,
    players: [...new Set([doc.submittedBy, ...namesOf(doc)])],
    createdAt: doc.createdAt,
  }).catch((error) => console.warn('[Pending games] Could not notify an admin', error?.message))))
}

/** The admins' notifications about a game are read once it is decided or withdrawn. Never throws. */
async function retireAdminNotices(id: string) {
  await Notification.updateMany({ sourceEventId: noticeId(id), readAt: null }, { $set: { readAt: new Date() } })
    .catch((error) => console.warn('[Pending games] Could not retire admin notifications', error?.message))
}

/** Tells the player who entered the game what an admin decided. Never throws. */
async function notifySubmitter(doc: StoredPendingGame, adminName: string, gameId?: string) {
  if (doc.submittedByKey === normalizeDeckIdentityKey(adminName)) return
  const admin = formatPlayerName(adminName)
  await Notification.create({
    recipientKey: doc.submittedByKey,
    sourceEventId: `pending-game-review:${doc._id.toString()}`,
    type: 'game.reviewed',
    ...(gameId
      ? { title: 'Paper game approved', message: `${admin} approved your game from ${dayOf(doc)}. It counts now, as ${gameId}.` }
      : { title: 'Paper game declined', message: `${admin} declined your game from ${dayOf(doc)}. It does not count.` }),
    players: [admin],
    createdAt: new Date(),
  }).catch((error) => console.warn('[Pending games] Could not notify the player', error?.message))
}
