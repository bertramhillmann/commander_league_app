import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import { MAX_RECORDED_PLAYERS } from '~/utils/play'
import { parseQuickGame, QUICK_GAME_EXAMPLE } from '~/utils/quickGame'

/** Quick games in the chat: tagging players opens a lobby and invites them (utils/quickGame). */
export function useQuickGame() {
  const { you, pod, pods, active, connected, canInvite, openLobbyWith } = useReadyPod()
  const { presenceOf } = usePlayerPresence()
  const { isDormant } = useLeagueState()
  const { displayName } = usePlayerNames()
  const { mentionable } = useGameComments()

  /** Everyone a tag is recognised for; who of them can be invited is another matter (refusal). */
  const taggable = computed(() => mentionable(active.value.map((player) => player.name)))

  const inMyPod = (name: string) => Boolean(pod.value?.members.some((member) => member.key === normalizeDeckIdentityKey(name)))

  /** Why this player cannot be tagged, or ''. Only players who are online can: not away, in a game or in another pod. */
  function refusal(name: string) {
    const key = normalizeDeckIdentityKey(name)
    const shown = displayName(name)
    if (isDormant(name)) return `${shown} is not in the league right now`
    if (pods.value.some((entry) => entry.members.some((member) => member.key === key))) return `${shown} is already in a pod`
    const presence = presenceOf(name)
    if (presence === 'playing') return `${shown} is in a game`
    return presence === 'online' ? '' : `${shown} is ${presence}`
  }

  /** The players to offer for an "@", by display name. */
  const onlinePlayers = computed(() => active.value
    .filter(({ key, name }) => key !== you.value && !inMyPod(name) && !refusal(name))
    .map(({ name }) => ({ name, displayName: displayName(name) }))
    .sort((left, right) => left.displayName.localeCompare(right.displayName)))

  /**
   * Opens the lobby window and invites the players tagged in `text`; if you are in a pod
   * already, they are invited into that one. Call it straight from a click or key press, or
   * the browser blocks the window. Returns why nothing happened, or ''.
   */
  function startQuickGame(text: string): string {
    if (!connected.value) return 'No lobby can be opened from here right now'
    if (!canInvite.value) return 'Answer the game invitation you have first'
    if (pod.value?.starting) return 'Your game is starting already'

    const { players, rest } = parseQuickGame(text, taggable.value)
    if (rest) return `Not a player who is online: “${rest}”. Write it like this: ${QUICK_GAME_EXAMPLE}`
    const invited = players.filter((name) => normalizeDeckIdentityKey(name) !== you.value && !inMyPod(name))
    if (!invited.length) {
      const already = players.filter((name) => normalizeDeckIdentityKey(name) !== you.value).map(displayName)
      if (already.length) return `${already.join(', ')} ${already.length > 1 ? 'are' : 'is'} already in your pod`
      return players.length ? 'Tag at least one other player' : `Write it like this: ${QUICK_GAME_EXAMPLE}`
    }
    // All of them or none: a lobby without someone you asked for is not the one you wanted.
    const refused = invited.map(refusal).filter(Boolean)
    if (refused.length) return `${refused.join('. ')}.`
    const capacity = pod.value?.capacity ?? MAX_RECORDED_PLAYERS
    if ((pod.value?.members.length ?? 1) + invited.length > capacity) {
      return `${pod.value?.open ? 'An open lobby' : 'A pod'} holds at most ${capacity} players, you included`
    }
    openLobbyWith(invited)
    return ''
  }

  return { taggable, onlinePlayers, startQuickGame }
}
