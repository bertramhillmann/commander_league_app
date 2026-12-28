export type CatalogSet = { code: string, name: string, set_type?: string }

const isMainSet = (set: CatalogSet) => set.set_type === 'expansion' || set.set_type === 'core'

/** Every set Scryfall knows, for the set names and codes admins type. */
export function useCatalogSets() {
  const sets = ref<CatalogSet[]>([])
  onMounted(async () => {
    sets.value = await $fetch<CatalogSet[]>('/api/card-catalog/sets').catch(() => [])
  })

  /** Main sets only, by name: the suggestions of the set fields. */
  const options = computed(() => sets.value.filter(isMainSet).sort((left, right) => left.name.localeCompare(right.name)))

  /** The set a typed name or code stands for, as the server resolves it (server/utils/starterDisplay). */
  function resolve(query: string): { set: CatalogSet | null, text: string, error: boolean } {
    const typed = query.trim().toLowerCase()
    if (!typed) return { set: null, text: 'Type a set name or code.', error: true }
    if (!sets.value.length) return { set: null, text: 'Checked when saved.', error: false }
    const exact = sets.value.find((set) => set.code.toLowerCase() === typed)
      ?? sets.value.find((set) => set.name.toLowerCase() === typed)
    if (exact) return { set: exact, text: `${exact.name} (${exact.code.toUpperCase()})`, error: false }
    const partial = sets.value.filter((set) => set.name.toLowerCase().includes(typed))
    const main = partial.filter(isMainSet)
    const match = partial.length === 1 ? partial[0] : main.length === 1 ? main[0] : null
    if (match) return { set: match, text: `${match.name} (${match.code.toUpperCase()})`, error: false }
    return partial.length
      ? { set: null, text: `Several sets match: ${partial.slice(0, 3).map((set) => set.code.toUpperCase()).join(', ')}… Use the code.`, error: true }
      : { set: null, text: 'No set has this name or code.', error: true }
  }

  /** The set with this code, if Scryfall knows it (a set not yet released may not be there). */
  function findByCode(code: string): CatalogSet | null {
    const typed = code.trim().toLowerCase()
    return typed ? sets.value.find((set) => set.code.toLowerCase() === typed) ?? null : null
  }

  return { options, resolve, findByCode }
}
