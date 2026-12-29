export function normalizeDeckIdentityKey(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[\s,]+/g, '')
}

/**
 * The commander a deck name stands for. A player's second deck for the same commander is
 * named "Atraxa (2)" (its own name, if any, is kept apart): both are the same commander,
 * with one rating, one MMR and one tribute. No card name ends in "(n)".
 */
export function commanderIdentityName(commanderName: string) {
  return commanderName.trim().replace(/\s*\(\d+\)$/, '').trim() || commanderName.trim()
}
