import mongoose from 'mongoose'
import { AdminLog } from '../../models/AdminLog'
import { Cardpool } from '../../models/Cardpool'
import { connectToDatabase } from '../../utils/mongoose'
import { noStore, requireAdminSession } from '../../utils/playerAuth'
import { formatAdminLogEntry } from '../../utils/adminLog'
import { normalizeStoredCards } from '../../utils/cardpoolCards'
import { cardNameKey } from '~/utils/cardpool'
import { ADMIN_LOG_KINDS, isReviewableLogKind, type AdminLogKind } from '~/utils/adminLog'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'

const PAGE_SIZE = 50

/**
 * The admin log, newest first, a page at a time: `before` is the id of the
 * last entry already shown. Filters: kind, player. Admins only.
 */
export default defineEventHandler(async (event) => {
  noStore(event)
  requireAdminSession(event)
  const query = getQuery(event)
  const kind = typeof query.kind === 'string' && ADMIN_LOG_KINDS.includes(query.kind as AdminLogKind) ? query.kind : ''
  const player = typeof query.player === 'string' ? normalizeDeckIdentityKey(query.player) : ''
  const before = typeof query.before === 'string' && mongoose.Types.ObjectId.isValid(query.before) ? query.before : ''

  await connectToDatabase()
  const filter: Record<string, unknown> = {
    ...(kind ? { kind } : {}),
    ...(player ? { playerKey: player } : {}),
  }
  if (before) {
    const last = await AdminLog.findById(before).select('createdAt').lean()
    if (last) {
      filter.$or = [
        { createdAt: { $lt: last.createdAt } },
        { createdAt: last.createdAt, _id: { $lt: last._id } },
      ]
    }
  }
  const records = await AdminLog.find(filter).sort({ createdAt: -1, _id: -1 }).limit(PAGE_SIZE + 1).lean()
  const page = records.slice(0, PAGE_SIZE)

  // Irregular and overshoot entries: how many copies are still irregular now, so the page
  // offers confirm and decline only while there is something to decide.
  const playerKeys = [...new Set(page.filter((record) => isReviewableLogKind(record.kind)).map((record) => record.playerKey))]
  const pools = playerKeys.length
    ? await Cardpool.find({ playerNameKey: { $in: playerKeys } }).select('playerNameKey cards').lean()
    : []
  const irregularByPlayer = new Map(pools.map((pool) => {
    const counts = new Map<string, number>()
    for (const card of normalizeStoredCards(pool.cards)) {
      if (card.irregular) counts.set(cardNameKey(card.name), (counts.get(cardNameKey(card.name)) ?? 0) + 1)
    }
    return [pool.playerNameKey, counts]
  }))

  return {
    entries: page.map((record) => formatAdminLogEntry(
      record,
      isReviewableLogKind(record.kind) ? irregularByPlayer.get(record.playerKey) ?? new Map() : undefined,
    )),
    more: records.length > PAGE_SIZE,
  }
})
