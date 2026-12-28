import { randomInt } from 'node:crypto'
import { Player } from '../../../models/Player'
import { PrizePoolItem } from '../../../models/PrizePoolItem'
import { requireAdminSession } from '../../../utils/playerAuth'
import { assertNoCeremony, changePrizePoolCalc } from '../../../utils/prizePoolCalc'
import { serializePrizePoolItem } from '../../../utils/prizePoolItems'
import { calcPrizePool, type PrizePoolPlayer } from '~/utils/prizePoolCalc'
import { playCeremony, startCeremony, type PrizePoolAction } from '~/utils/prizePoolDraft'
import { toProductItems } from '~/utils/prizePoolInventory'
import { isCalendarDay } from '~/utils/timeZone'

type Body =
  /** order: everyone's name key in the order of their ranks; marketCents: the pool's value the admin sees. */
  | { action: 'start', order?: unknown, marketCents?: unknown }
  /** moves: how many moves the admin sees, so nobody plays on an old state. */
  | { action: 'reset' | 'pick' | 'skip' | 'lottery' | 'undo', item?: unknown, moves?: unknown }

const conflict = (statusMessage: string) => createError({ statusCode: 409, statusMessage })

/** The prize-giving: start it, make the next move, take one back, or give it up. */
export default defineEventHandler(async (event) => {
  const session = requireAdminSession(event)
  const body = await readBody<Body>(event).catch(() => null)
  const at = new Date().toISOString()

  if (body?.action === 'start') {
    const order = Array.isArray(body.order) ? body.order.map(String) : []
    if (new Set(order).size !== order.length) throw createError({ statusCode: 400, statusMessage: 'Every player can have one rank only.' })
    const [records, players] = await Promise.all([
      PrizePoolItem.find({}).sort({ date: 1, createdAt: 1 }).lean(),
      Player.find({ nameKey: { $in: order } }).select('name nameKey').lean(),
    ])
    const names = new Map(players.map((player) => [player.nameKey, player.name]))
    if (order.some((id) => !names.has(id))) throw createError({ statusCode: 400, statusMessage: 'A player does not exist any more. Please reload.' })

    return await changePrizePoolCalc((state) => {
      assertNoCeremony(state)
      if (!isCalendarDay(state.valuationDate)) throw createError({ statusCode: 400, statusMessage: 'Choose the valuation day first.' })
      const statuses = new Map(state.players.map((entry) => [entry.id, entry.status]))
      const ranked = order.map((id, index): PrizePoolPlayer => ({ id, name: names.get(id)!, rank: index + 1, status: statuses.get(id) ?? 'active' }))
      const items = toProductItems(records.map(serializePrizePoolItem), state.prices)
      const result = calcPrizePool(ranked, items, state.rules)
      if (!result.ready) throw createError({ statusCode: 400, statusMessage: result.problems.join(' ') })
      if (result.marketTotal !== body.marketCents) throw conflict('The prize pool has changed in the meantime. Please reload and check it.')
      return {
        ceremony: startCeremony({ startedAt: at, startedBy: session.user, valuationDate: state.valuationDate, rules: state.rules, players: ranked, items }),
      }
    })
  }

  if (!body || !['reset', 'pick', 'skip', 'lottery', 'undo'].includes(body.action)) {
    throw createError({ statusCode: 400, statusMessage: 'Unknown action.' })
  }
  return await changePrizePoolCalc((state) => {
    const { ceremony } = state
    if (!ceremony) throw conflict('The prize-giving has not begun. Please reload.')
    if (ceremony.log.length !== body.moves) throw conflict('Another admin has made a move. Please reload.')
    if (body.action === 'reset') return { ceremony: null }

    const action: PrizePoolAction = body.action === 'pick' ? { kind: 'pick', item: String(body.item ?? '') } : { kind: body.action as 'skip' | 'lottery' | 'undo' }
    const next = playCeremony(ceremony, action, at, (count) => randomInt(count))
    if (typeof next === 'string') throw createError({ statusCode: 400, statusMessage: next })
    return { ceremony: next }
  })
})
