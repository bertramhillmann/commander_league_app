import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import { TOM } from '~/utils/tom'
import { SAMARA } from '~/utils/samara'
import { COW_KING } from '~/utils/cowLevel'
import { DEADPOOL } from '~/utils/deadpool'
import { VLAD } from '~/utils/vlad'
import { solRingKey } from '~/composables/useSolRingState'
import { isForgottenKing } from '~/composables/useForgottenKing'
import { deathAngelKey } from '~/composables/useQuietState'
import { UNLOCKS, isUnlockId, type UnlockId } from '~/utils/unlocks'

/**
 * Player pictures: the portrait in assets/img/<name>.webp, or the unlocked icon the player
 * chose instead (utils/unlocks, pictures in assets/img/player_icons). Every player picture
 * goes through portraitOf.
 */

const portraitModules = import.meta.glob('../assets/img/*.webp', { eager: true, import: 'default' }) as Record<string, string>
const iconModules = import.meta.glob('../assets/img/player_icons/*.{jpg,jpeg,png,webp}', { eager: true, import: 'default' }) as Record<string, string>

const fileName = (path: string) => path.split('/').pop()?.toLowerCase() ?? ''

/** Lowercase internal name → the player's own portrait. */
const portraits: Record<string, string> = Object.fromEntries(
  Object.entries(portraitModules).map(([path, url]) => [fileName(path).replace(/\.webp$/, ''), url]),
)
const iconFiles: Record<string, string> = Object.fromEntries(
  Object.entries(iconModules).map(([path, url]) => [fileName(path), url]),
)

/** An unlock's picture; null while its file is missing. */
export function iconUrl(icon: UnlockId): string | null {
  return iconFiles[UNLOCKS[icon].file.toLowerCase()] ?? null
}

/** The player's own portrait, whatever icon they show. */
export function ownPortraitOf(name: string | null | undefined): string | null {
  return portraits[(name ?? '').trim().toLowerCase()] ?? null
}

export function usePlayerIcons() {
  // nameKey → the icon a player shows, for players who chose one.
  const icons = useState<Record<string, UnlockId>>('player-icons:map', () => ({}))
  const loaded = useState<boolean>('player-icons:loaded', () => false)

  async function refresh() {
    const requestFetch = import.meta.server ? useRequestFetch() : $fetch
    try {
      const entries = await requestFetch<Array<{ name: string, icon: string }>>('/api/player-icons')
      icons.value = Object.fromEntries(entries
        .filter(entry => isUnlockId(entry.icon))
        .map(entry => [normalizeDeckIdentityKey(entry.name), entry.icon as UnlockId]))
      loaded.value = true
    } catch {
      // Without the list every player shows their portrait.
    }
  }

  async function ensureLoaded() {
    if (!loaded.value) await refresh()
  }

  /** The icon a player shows (utils/unlocks), or null for their portrait. */
  function iconOf(name: string | null | undefined): UnlockId | null {
    return icons.value[normalizeDeckIdentityKey(name ?? '')] ?? null
  }

  /** A player chose another icon (event player.icon, or their own choice on /account). */
  function setIcon(name: string, icon: string | null) {
    const key = normalizeDeckIdentityKey(name)
    const { [key]: _, ...rest } = icons.value
    icons.value = icon && isUnlockId(icon) ? { ...rest, [key]: icon } : rest
  }

  /** The picture shown for a player (internal name): their chosen icon, else their portrait. Tom and Samara have their own. */
  function portraitOf(name: string | null | undefined): string | null {
    if (normalizeDeckIdentityKey(name ?? '') === TOM.key) return iconUrl('tom')
    if (normalizeDeckIdentityKey(name ?? '') === SAMARA.key) return iconUrl('samara')
    if (normalizeDeckIdentityKey(name ?? '') === COW_KING.key) return iconUrl('cowking')
    if (normalizeDeckIdentityKey(name ?? '') === DEADPOOL.key) return iconUrl('deadpool')
    if (normalizeDeckIdentityKey(name ?? '') === VLAD.key) return iconUrl('dracula')
    // THE FORGOTTEN KING (composables/useForgottenKing).
    if (isForgottenKing(name)) return iconUrl('king')
    // THE QUIET PLACE (composables/useQuiet).
    if (deathAngelKey.value && normalizeDeckIdentityKey(name ?? '') === deathAngelKey.value) return iconUrl('quiet')
    // FIRST TURN SOL RING (composables/useSolRing): your own picture, in your browser, for a while.
    if (solRingKey.value && normalizeDeckIdentityKey(name ?? '') === solRingKey.value) return iconUrl('solring')
    const icon = iconOf(name)
    return (icon && iconUrl(icon)) || ownPortraitOf(name)
  }

  return { icons, refresh, ensureLoaded, iconOf, setIcon, portraitOf }
}
