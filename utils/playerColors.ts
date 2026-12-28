import { DECK_COLOR_PALETTE } from './cardpool'
import { normalizeDeckIdentityKey } from './deckLinks'

/**
 * A colour per player (by name key) for the Cardpool page and the wantlist:
 * the active players by shown name, the palette in that order. A player keeps
 * theirs from visit to visit while nobody joins or leaves.
 */
export function playerColorMap(playerNames: string[], displayName: (name: string) => string) {
  return new Map([...playerNames]
    .sort((left, right) => displayName(left).localeCompare(displayName(right)))
    .map((name, index) => [normalizeDeckIdentityKey(name), DECK_COLOR_PALETTE[index % DECK_COLOR_PALETTE.length]!]))
}
