import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import { replacePlayerNames } from '~/utils/displayNames'
import { isForgottenKing, REDACTED } from '~/composables/unlocks/useForgottenKing'
import { deathAngelKey } from '~/composables/unlocks/useQuietState'
import { QUIET_NAME } from '~/utils/quiet'

type PlayerNameEntry = { name: string, displayName: string }

/**
 * Shows players by their display name. Internal names stay the identifiers
 * (URLs, API params, stored records); only what people read changes.
 */
export function usePlayerNames() {
  // nameKey of the internal name → display name, for players that chose one.
  const names = useState<Record<string, string>>('player-names:map', () => ({}))
  // nameKey → internal name as the server spells it, for players in names.
  const internals = useState<Record<string, string>>('player-names:internal', () => ({}))
  const loaded = useState<boolean>('player-names:loaded', () => false)

  async function refresh() {
    const requestFetch = import.meta.server ? useRequestFetch() : $fetch
    try {
      const entries = await requestFetch<PlayerNameEntry[]>('/api/player-names')
      names.value = Object.fromEntries(entries.map(entry => [normalizeDeckIdentityKey(entry.name), entry.displayName]))
      internals.value = Object.fromEntries(entries.map(entry => [normalizeDeckIdentityKey(entry.name), entry.name]))
      loaded.value = true
    } catch {
      // Without the list every player shows their internal name.
    }
  }

  async function ensureLoaded() {
    if (!loaded.value) await refresh()
  }

  /** A player's display name, even while the app has forgotten them (THE FORGOTTEN KING): for the tables. */
  function trueName(name: string | null | undefined): string {
    if (!name) return name ?? ''
    return names.value[normalizeDeckIdentityKey(name)] || name
  }

  /** A player's display name; the given (internal) name when they have none. */
  function displayName(name: string | null | undefined): string {
    // THE FORGOTTEN KING (composables/unlocks/useForgottenKing).
    if (isForgottenKing(name)) return REDACTED
    // THE QUIET PLACE (composables/unlocks/useQuiet).
    if (deathAngelKey.value && normalizeDeckIdentityKey(name ?? '') === deathAngelKey.value) return QUIET_NAME
    return trueName(name)
  }

  function setDisplayName(name: string, value: string | null | undefined) {
    const key = normalizeDeckIdentityKey(name)
    const next = { ...names.value }
    const nextInternals = { ...internals.value }
    if (value) {
      next[key] = value
      nextInternals[key] = name
    } else {
      delete next[key]
      delete nextInternals[key]
    }
    names.value = next
    internals.value = nextInternals
  }

  /**
   * Replaces the internal names a stored text mentions (e.g. a notification)
   * with display names. Only the names given are touched, as whole words.
   */
  function withDisplayNames(text: string, players: readonly string[] | undefined) {
    return replacePlayerNames(text, players, displayName)
  }

  /** Like withDisplayNames, for texts that may mention anyone (e.g. a server message). */
  function withKnownDisplayNames(text: string) {
    return withDisplayNames(text, Object.values(internals.value))
  }

  function clear() {
    internals.value = {}
    names.value = {}
    loaded.value = false
  }

  return { names, loaded, refresh, ensureLoaded, displayName, trueName, setDisplayName, withDisplayNames, withKnownDisplayNames, clear }
}
