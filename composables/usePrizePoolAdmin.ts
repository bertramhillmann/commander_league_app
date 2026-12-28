import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import type { PrizePoolAdminChange, PrizePoolAdminState } from '~/utils/prizePoolAdmin'
import { calcPrizePool, DEFAULT_PRIZE_POOL_RULES, resolvePrizePoolRanks, type PrizePoolPlayer } from '~/utils/prizePoolCalc'
import { formatEuro } from '~/utils/prizePoolDebt'
import { prizePoolDraft, type PrizePoolAction } from '~/utils/prizePoolDraft'
import { groupByProduct, toProductItems } from '~/utils/prizePoolInventory'
import { itemContributions, type PrizePoolItemRecord } from '~/utils/prizePoolItems'
import { playerColorMap } from '~/utils/playerColors'

// One after the other, so an older answer never replaces a newer one.
let queue: Promise<unknown> = Promise.resolve()

/** The state of the admin page "Prize Pool", shared by its tabs. */
export function usePrizePoolAdmin() {
  const items = useState<PrizePoolItemRecord[]>('prize-pool:items', () => [])
  const state = useState<PrizePoolAdminState>('prize-pool:state', () => ({
    rules: { ...DEFAULT_PRIZE_POOL_RULES }, valuationDate: '', players: [], prices: [], ceremony: null,
  }))
  /** What went wrong last, shown at the top of the page. */
  const failure = useState<string>('prize-pool:failure', () => '')
  const { allStandings, leagueEndStandings, loaded: tableLoaded } = useLeagueState()
  const { displayName } = usePlayerNames()

  async function load() {
    const requestFetch = import.meta.server ? useRequestFetch() : $fetch
    const [list, calc] = await Promise.all([
      requestFetch<{ items: PrizePoolItemRecord[] }>('/api/prize-pool-items'),
      requestFetch<PrizePoolAdminState>('/api/admin/prize-pool'),
    ])
    items.value = list.items
    state.value = calc
  }

  /** Runs a request; false (and `failure`) when the server refuses it. */
  function attempt(request: () => Promise<unknown>): Promise<boolean> {
    const run = queue.then(async () => {
      failure.value = ''
      try {
        await request()
        return true
      } catch (error: any) {
        failure.value = error?.data?.statusMessage ?? 'That did not work. Please try again.'
        // Another admin was faster: show what they did.
        if (error?.statusCode === 409) await load().catch(() => {})
        return false
      }
    })
    queue = run
    return run
  }

  const save = (change: PrizePoolAdminChange) => attempt(async () => {
    state.value = await $fetch<PrizePoolAdminState>('/api/admin/prize-pool', { method: 'PUT', body: change })
  })

  /** A move of the prize-giving. The new state is returned, not shown: the wheel spins first. */
  async function play(action: PrizePoolAction | { kind: 'reset' }) {
    let next: PrizePoolAdminState | null = null
    await attempt(async () => {
      next = await $fetch<PrizePoolAdminState>('/api/admin/prize-pool/ceremony', {
        method: 'POST',
        body: { action: action.kind, item: action.kind === 'pick' ? action.item : undefined, moves: state.value.ceremony?.log.length },
      })
    })
    return next as PrizePoolAdminState | null
  }

  const start = () => attempt(async () => {
    state.value = await $fetch<PrizePoolAdminState>('/api/admin/prize-pool/ceremony', {
      method: 'POST',
      body: { action: 'start', order: participants.value.map((player) => player.id), marketCents: result.value.marketTotal },
    })
  })

  const productItems = computed(() => toProductItems(items.value, state.value.prices))
  const products = computed(() => groupByProduct(productItems.value))

  /** Everyone who played or contributed, in the order of the table at the league's end. */
  const tableOrder = computed(() => {
    const contributors = new Set(items.value.flatMap(itemContributions).map((share) => normalizeDeckIdentityKey(share.playerName)))
    const entries = [
      ...leagueEndStandings.value.filter((entry) => entry.gamesPlayed > 0),
      // Contributors who left the league or never played: behind everyone else.
      ...allStandings.value.filter((entry) => contributors.has(normalizeDeckIdentityKey(entry.name))),
    ]
    return [...new Map(entries.map((entry) => [normalizeDeckIdentityKey(entry.name), entry.name] as const)).entries()].map(([id, name]) => ({ id, name }))
  })

  const participants = computed((): PrizePoolPlayer[] => {
    const settings = new Map(state.value.players.map((entry) => [entry.id, entry]))
    const manual = new Map(state.value.players.flatMap((entry) => (entry.rank === null ? [] : [[entry.id, entry.rank] as const])))
    const ranks = resolvePrizePoolRanks(tableOrder.value.map((entry) => entry.id), manual)
    return tableOrder.value
      .map((entry): PrizePoolPlayer => ({ ...entry, rank: ranks.get(entry.id)!, status: settings.get(entry.id)?.status ?? 'active' }))
      .sort((a, b) => a.rank - b.rank)
  })

  /** Items (or shares) of someone who is not a player of the league, e.g. "Unassigned". */
  const orphans = computed(() => {
    if (!tableLoaded.value) return []
    const known = new Set(tableOrder.value.map((entry) => entry.id))
    return items.value.filter((item) => itemContributions(item).some((share) => !known.has(normalizeDeckIdentityKey(share.playerName))))
  })

  const ceremony = computed(() => state.value.ceremony)
  const draft = computed(() => (ceremony.value ? prizePoolDraft(ceremony.value) : null))
  /** The budgets: those fixed at the start once the prize-giving has begun. */
  const result = computed(() => draft.value?.result ?? calcPrizePool(participants.value, productItems.value, state.value.rules))

  const names = computed(() => new Map([...tableOrder.value, ...(ceremony.value?.players ?? [])].map((entry) => [entry.id, entry.name])))
  const nameOf = (id: string) => displayName(names.value.get(id) ?? id)
  const colors = computed(() => playerColorMap([...names.value.values()], displayName))

  return {
    items, state, failure, tableLoaded, load, attempt, save, play, start,
    productItems, products, participants, orphans, ceremony, draft, result, nameOf, colors,
  }
}

/** Cents as "12,34 €"; a dash while there is no value. */
export function formatCents(cents: number | null | undefined) {
  return cents === null || cents === undefined ? '–' : formatEuro(cents / 100)
}

export function formatShare(share: number | null | undefined) {
  return share === null || share === undefined ? '–' : `${(share * 100).toLocaleString('de-DE', { maximumFractionDigits: 1 })} %`
}
