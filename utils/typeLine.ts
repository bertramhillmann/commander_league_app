/** A card's front face from its type line ("Legendary Creature — Dragon // …"): its types and subtypes. */
function frontFace(typeLine: string) {
  const [front = ''] = typeLine.split(' // ')
  const [types = '', subtypes = ''] = front.split(/\s+[—-]\s+/)
  return { types, subtypes }
}

/** The front face is a creature with one of these creature types (catalog type lines). */
export function hasCreatureType(typeLine: string, types: readonly string[]) {
  const front = frontFace(typeLine)
  return /\bCreature\b/i.test(front.types) && types.some(type => new RegExp(`\\b${type}\\b`, 'i').test(front.subtypes))
}

/** The front face is a Legendary Creature. */
export function isLegendaryCreature(typeLine: string) {
  const { types } = frontFace(typeLine)
  return /\bLegendary\b/i.test(types) && /\bCreature\b/i.test(types)
}
