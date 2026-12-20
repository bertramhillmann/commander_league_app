import { cardNameKey } from '~/utils/cardpool'

/**
 * The signed-in player's wantlist, by card name: shared by the Cardpool page,
 * other players' cardpools (to mark and add cards) and the wantlist itself.
 */
export function useWantlist() {
  const names = useState<string[]>('wantlist:names', () => [])
  const loadedFor = useState<string | null>('wantlist:loaded-for', () => null)
  /** Goes up on every change, so a shown wantlist knows to load again. */
  const revision = useState('wantlist:revision', () => 0)
  const busy = useState<string | null>('wantlist:busy', () => null)
  const { user } = useAuth()

  const keys = computed(() => new Set(names.value.map(cardNameKey)))
  const has = (name: string) => keys.value.has(cardNameKey(name))

  /** Loads it once per signed-in player (again with force). */
  async function ensure(force = false) {
    if (!import.meta.client || !user.value) return
    if (!force && loadedFor.value === user.value) return
    loadedFor.value = user.value
    const result = await $fetch<{ cards: string[] }>('/api/wantlist').catch(() => null)
    if (result) names.value = result.cards
  }

  async function change(name: string, add: boolean) {
    busy.value = name
    try {
      const result = add
        ? await $fetch<{ cards: string[] }>('/api/wantlist', { method: 'POST', body: { cardName: name } })
        : await $fetch<{ cards: string[] }>('/api/wantlist', { method: 'DELETE', query: { name } })
      names.value = result.cards
      revision.value++
    } finally {
      busy.value = null
    }
  }

  return {
    names,
    keys,
    has,
    busy,
    revision,
    ensure,
    add: (name: string) => change(name, true),
    remove: (name: string) => change(name, false),
  }
}
