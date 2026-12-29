import { cardIdentifierKey, fetchCardsByIdentifiers } from '~/services/scryfallService'
import type { Ref } from 'vue'
import { getLeagueWindow, ratingExceptionsFor, type ResolvedLeagueSettings } from '~/utils/leagueSettings'
import { buildPlayerColorCoverage, commanderColorKey, type PlayerColorCoverage } from '~/utils/commanderColors'
import { splitCommanderNames } from '~/utils/cardpool'

// Commanders being looked up right now, so a second component does not ask again.
const inFlight = new Set<string>()

/** Colour identities of commanders, by commanderColorKey(name). Unknown names are absent. */
export function useCommanderColorIdentities() {
  const identities = useState<Record<string, string[]>>('commander-colors:identities', () => ({}))

  async function ensure(names: string[]) {
    if (import.meta.server) return
    const wanted = [...new Map(names
      .map((name) => [commanderColorKey(name), name.trim()] as const)
      .filter(([key, name]) => name && !(key in identities.value) && !inFlight.has(key))).entries()]
    if (!wanted.length) return

    for (const [key] of wanted) inFlight.add(key)
    try {
      // A pair ("A & B", a commander with a Background) is no card of its own: its identity is
      // both cards' together. The whole name is tried first, so "A // B" double-faced cards still work.
      const parts = new Map(wanted.map(([key, name]) => [key, splitCommanderNames(name)]))
      const lookups = [...new Set(wanted.flatMap(([key, name]) => [name, ...(parts.get(key) ?? [])]))]
      const cards = await fetchCardsByIdentifiers(lookups.map((name) => ({ name })))
      const identityOf = (name: string) => cards.get(cardIdentifierKey({ name }))?.color_identity
      const found: Record<string, string[]> = {}
      for (const [key, name] of wanted) {
        const whole = cards.get(cardIdentifierKey({ name }))
        if (whole) {
          found[key] = whole.color_identity ?? []
          continue
        }
        const identities = (parts.get(key) ?? []).map(identityOf)
        if (identities.length > 1 && identities.every(Boolean)) found[key] = [...new Set(identities.flatMap((colors) => colors!))]
      }
      if (Object.keys(found).length) identities.value = { ...identities.value, ...found }
    } finally {
      for (const [key] of wanted) inFlight.delete(key)
    }
  }

  return { identities, ensure }
}

/**
 * Every player's colour coverage from their game records. The league state uses
 * this too (for the colour rule's rating penalty), so it takes its inputs instead
 * of reading useLeagueState.
 */
export function useColorCoverageOf(
  gameRecords: Ref<Record<string, Record<string, { commander: string }>>>,
  settings: Ref<ResolvedLeagueSettings>,
) {
  const { identities, ensure } = useCommanderColorIdentities()

  const gamesByPlayer = computed(() => {
    const result = new Map<string, Map<string, number>>()
    for (const [playerName, records] of Object.entries(gameRecords.value)) {
      const games = new Map<string, number>()
      for (const record of Object.values(records)) {
        if (record.commander) games.set(record.commander, (games.get(record.commander) ?? 0) + 1)
      }
      result.set(playerName, games)
    }
    return result
  })

  const commanderNames = computed(() =>
    [...new Set([...gamesByPlayer.value.values()].flatMap((games) => [...games.keys()]))].sort(),
  )

  if (import.meta.client) {
    watch(commanderNames, (names) => { void ensure(names) }, { immediate: true })
  }

  const leagueEnded = computed(() => isLeagueOver(settings.value))

  return computed(() => {
    const minimumGames = settings.value.playerRating.minimumGamesForAverageCommanderMmr
    return new Map<string, PlayerColorCoverage>([...gamesByPlayer.value].map(([playerName, games]) => [
      playerName,
      buildPlayerColorCoverage(games, identities.value, minimumGames, leagueEnded.value, ratingExceptionsFor(settings.value, playerName)),
    ]))
  })
}

/** Whether the league's last season is over. */
export function isLeagueOver(settings: ResolvedLeagueSettings, now = Date.now()) {
  const { endMs } = getLeagueWindow(settings.seasons)
  return endMs !== null && now > endMs
}

/** Per player, by league name: which of the five colours their commanders cover (utils/commanderColors). */
export function usePlayerColorCoverage() {
  const { gameRecords } = useLeagueState()
  const { settings } = useLeagueSettings()
  return useColorCoverageOf(gameRecords, settings)
}
