import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import { splitGameComment, storedGameComment, type MentionablePlayer } from '~/utils/gameComments'

/** Reading and writing game commentary: who can be mentioned, and under which name they show. */
export function useGameComments() {
  const { displayName } = usePlayerNames()
  const { players: leaguePlayers } = useLeagueState()
  // The league's players, loaded once someone writes a comment.
  const roster = useState<string[]>('game-comments:roster', () => [])

  async function ensureRoster() {
    if (roster.value.length) return
    try {
      roster.value = await $fetch<string[]>('/api/players')
    } catch {
      // The players of the game itself can still be mentioned.
    }
  }

  /** Everyone a comment can mention, the players of the game first. */
  function mentionable(inGame: readonly string[]): MentionablePlayer[] {
    const seen = new Set<string>()
    return [...inGame, ...roster.value, ...Object.keys(leaguePlayers.value)].flatMap((name) => {
      const key = normalizeDeckIdentityKey(name)
      if (!key || seen.has(key)) return []
      seen.add(key)
      return [{ name, displayName: displayName(name) }]
    })
  }

  return {
    ensureRoster,
    mentionable,
    splitComment: (text: string, inGame: readonly string[]) => splitGameComment(text, mentionable(inGame)),
    toStoredComment: (text: string, inGame: readonly string[]) => storedGameComment(text, mentionable(inGame)),
  }
}
