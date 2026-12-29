import type { SharedDeck } from '~/utils/sharedDeck'

/**
 * The deck another player let you look at once (components/players/SharedDeckDialog, mounted
 * once). It is kept nowhere: closed or reloaded, it is gone.
 */
export function useSharedDeck() {
  const sharedDeck = useState<SharedDeck | null>('shared-deck', () => null)

  /** Uses up the one look there is. Returns the error, or ''. */
  async function openSharedDeck(id: string) {
    try {
      sharedDeck.value = (await $fetch<{ deck: SharedDeck }>(`/api/chat/deck/${encodeURIComponent(id)}`, { method: 'POST' })).deck
      return ''
    } catch (error: any) {
      return error?.data?.statusMessage ?? 'The deck could not be opened. Please try again.'
    }
  }

  return { sharedDeck, openSharedDeck }
}
