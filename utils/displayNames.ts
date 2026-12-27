// Display names: what people see instead of a player's internal name.
// The internal name stays the key for URLs, API params and database references.

export const DISPLAY_NAME_MIN_LENGTH = 2
export const DISPLAY_NAME_MAX_LENGTH = 24
const ALLOWED = /^[\p{L}\p{N} \-_.']+$/u

/** Trims and collapses runs of spaces. */
export function normalizeDisplayName(value: string) {
  return value.trim().replace(/\s+/g, ' ')
}

/** Why a display name cannot be used, or null. An empty name is fine: it means "use the internal name". */
export function displayNameProblem(value: string): string | null {
  const name = normalizeDisplayName(value)
  if (!name) return null
  const length = [...name].length
  if (length < DISPLAY_NAME_MIN_LENGTH) return `Use at least ${DISPLAY_NAME_MIN_LENGTH} characters.`
  if (length > DISPLAY_NAME_MAX_LENGTH) return `Use at most ${DISPLAY_NAME_MAX_LENGTH} characters.`
  if (!ALLOWED.test(name)) return "Use letters, digits, spaces and - _ . ' only."
  return null
}

/**
 * Two names that reduce to the same key look alike to people ("Bert", "b.ert",
 * "B ert"). Display names must not collide with any other player's display or
 * internal name by this key.
 */
export function impersonationKey(value: string) {
  return value.normalize('NFKC').toLowerCase().replace(/[\s,\-_.']+/g, '')
}

/** Replaces the given internal names in a text, as whole words, with what `displayName` shows for them. */
export function replacePlayerNames(text: string, players: readonly string[] | undefined, displayName: (name: string) => string) {
  if (!text || !players?.length) return text
  let result = text
  for (const name of [...players].sort((a, b) => b.length - a.length)) {
    const shown = displayName(name)
    if (!name || shown === name) continue
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    // Case-insensitive: the table log writes names in capitals, and keeps that style.
    result = result.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, 'giu'), (match) =>
      match !== match.toLowerCase() && match === match.toUpperCase() && name !== name.toUpperCase() ? shown.toUpperCase() : shown)
  }
  return result
}
