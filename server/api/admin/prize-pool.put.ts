import { requireAdminSession } from '../../utils/playerAuth'
import { assertNoCeremony, changePrizePoolCalc } from '../../utils/prizePoolCalc'
import type { PrizePoolAdminChange, PrizePoolAdminState, PrizePoolPrice } from '~/utils/prizePoolAdmin'
import { PRIZE_POOL_STATUS_LABELS, prizePoolRulesProblem, type PrizePoolRules } from '~/utils/prizePoolCalc'
import { readCardmarketUrl } from '~/utils/prizePoolProducts'
import { isCalendarDay } from '~/utils/timeZone'

const refuse = (statusMessage: string) => createError({ statusCode: 400, statusMessage })

/** Changes only what is sent. Once the prize-giving has begun only Cardmarket links can still change. */
export default defineEventHandler(async (event) => {
  requireAdminSession(event)
  const body = await readBody<PrizePoolAdminChange>(event).catch(() => null)
  if (!body || typeof body !== 'object') throw refuse('Nothing to change.')

  const rules = body.rules === undefined ? undefined : readRules(body.rules)
  const player = body.player === undefined ? undefined : readPlayer(body.player)
  const prices = body.prices === undefined ? undefined : readPrices(body.prices)
  if (body.valuationDate !== undefined && body.valuationDate !== '' && !isCalendarDay(body.valuationDate)) throw refuse('Choose a valid day.')
  const onlyLinks = !rules && !player && body.valuationDate === undefined && Boolean(prices?.every((entry) => entry.priceEuro === undefined))

  return await changePrizePoolCalc((state) => {
    if (!onlyLinks) assertNoCeremony(state)
    const next: Partial<PrizePoolAdminState> = {}
    if (rules) next.rules = rules
    if (body.valuationDate !== undefined) next.valuationDate = body.valuationDate
    if (player) {
      next.players = [
        // A rank belongs to one player: whoever had it goes back to their place in the table.
        ...state.players
          .filter((entry) => entry.id !== player.id)
          .map((entry) => (player.rank !== null && entry.rank === player.rank ? { ...entry, rank: null } : entry)),
        player,
      ].filter((entry) => entry.status !== 'active' || entry.rank !== null)
    }
    if (prices) {
      const byKey = new Map(state.prices.map((entry) => [entry.key, entry]))
      for (const { key, ...changes } of prices) {
        const known: PrizePoolPrice = byKey.get(key) ?? { key, priceEuro: null, cardmarketUrl: '', source: 'admin' }
        byKey.set(key, { ...known, ...changes })
      }
      next.prices = [...byKey.values()].filter((entry) => entry.priceEuro !== null || entry.cardmarketUrl)
    }
    return next
  })
})

function readRules(raw: PrizePoolRules): PrizePoolRules {
  const { model, baseShare, levyCurve, levyBase, bonusCurve, bonusBase } = raw ?? {}
  const rules = { model, baseShare, levyCurve, levyBase, bonusCurve, bonusBase }
  const problem = prizePoolRulesProblem(rules)
  if (problem) throw refuse(problem)
  return rules
}

function readPlayer(raw: NonNullable<PrizePoolAdminChange['player']>) {
  if (typeof raw?.id !== 'string' || !raw.id || raw.id.length > 100 || !Object.hasOwn(PRIZE_POOL_STATUS_LABELS, raw.status)
    || !(raw.rank === null || (Number.isInteger(raw.rank) && raw.rank > 0 && raw.rank <= 1000))) {
    throw refuse('Unknown player status or rank.')
  }
  return { id: raw.id, status: raw.status, rank: raw.rank }
}

function readPrices(raw: unknown) {
  if (!Array.isArray(raw) || !raw.length || raw.length > 500) throw refuse('Nothing to change.')
  return raw.map((entry): { key: string } & Partial<PrizePoolPrice> => {
    if (typeof entry?.key !== 'string' || !entry.key || entry.key.length > 400) throw refuse('Unknown product.')
    const change: { key: string } & Partial<PrizePoolPrice> = { key: entry.key }
    if (entry.priceEuro !== undefined) {
      if (entry.priceEuro !== null && !(typeof entry.priceEuro === 'number' && entry.priceEuro >= 0 && entry.priceEuro < 1e6)) {
        throw refuse('A market price has to be 0 € or more.')
      }
      change.priceEuro = entry.priceEuro === null ? null : Math.round(entry.priceEuro * 100) / 100
      change.source = entry.source === 'cost' ? 'cost' : 'admin'
    }
    if (entry.cardmarketUrl !== undefined) {
      const url = readCardmarketUrl(entry.cardmarketUrl)
      if (url === null) throw refuse('Use an https link to cardmarket.com.')
      change.cardmarketUrl = url
    }
    return change
  })
}
