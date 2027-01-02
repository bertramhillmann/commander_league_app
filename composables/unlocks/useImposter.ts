import { ref } from 'vue'
import { isUnlockFound } from '~/composables/unlocks/useUnlocks'

/**
 * THE IMPOSTER (unlock 'ditto', server/utils/ditto): on the dashboard's podium one of the other
 * two cards is a copy of the viewer's own. Module-level, so the copy (and the real card's absence)
 * stays until the page is reloaded, also when the dashboard is left and opened again.
 */
const IMPOSTER_CHANCE = 1 / 50
export const IMPOSTER_GAMES = 50

/** replaced: the internal name of the player whose card the copy took. */
export const imposter = ref<{ replaced: string, unmasked: boolean } | null>(null)
let asking = false

/** One roll per dashboard visit, with the other podium players' names; the server decides. */
export async function rollImposter(others: string[]) {
  if (imposter.value || asking || !others.length || isUnlockFound('ditto') || Math.random() >= IMPOSTER_CHANCE) return
  asking = true
  try {
    const { free } = await $fetch<{ free: boolean }>('/api/unlocks/ditto')
    if (free && !imposter.value) imposter.value = { replaced: others[Math.floor(Math.random() * others.length)]!, unmasked: false }
  } catch {
    // Then not this time.
  } finally {
    asking = false
  }
}

/** The copy clicked: it shows its true face, and the server is asked for the unlock. */
export function unmaskImposter() {
  if (!imposter.value || imposter.value.unmasked) return
  imposter.value = { ...imposter.value, unmasked: true }
  void $fetch('/api/unlocks/ditto', { method: 'POST' }).catch(() => {})
}
