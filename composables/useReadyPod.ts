import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import type { LiveTable, LobbyPod, PlayPresence, ReadyPod } from '~/utils/play'

// One Play lobby connection for the whole app, so invitations reach players on any
// page. <GamesPlayLobby> in app.vue owns the socket (startPlayLobby); everything
// else reads and acts through useReadyPod().
const lobby = {
  active: ref<PlayPresence[]>([]),
  // Keys of the players at the table of a running game.
  playing: ref<string[]>([]),
  pod: ref<ReadyPod | null>(null),
  // Everyone else's pods: the open ones can be joined.
  pods: ref<LobbyPod[]>([]),
  // The pod you asked to join, until the server lets you in or refuses.
  joining: ref(''),
  // You asked for a pod of your own and its window is open already, until the server has the pod.
  opening: ref(false),
  table: ref(''),
  // Running games: yours to rejoin, the rest to watch.
  tables: ref<LiveTable[]>([]),
  error: ref(''),
  notice: ref(''),
  locallyReady: ref(false),
  connected: ref(false),
  // Where the waiting tab's content is teleported to.
  waitingTarget: shallowRef<HTMLElement>(),
  // When each open lobby in sight was opened, on this device's clock (from the server's openFor).
  openedAt: ref<Record<string, number>>({}),
}
let sendToLobby: (payload: object) => boolean = () => false
let waiting: Window | null = null
let waitingFor: string | undefined
let openingTimer: ReturnType<typeof setTimeout> | undefined

function closeWaiting() {
  waiting?.close()
  waiting = null
  lobby.waitingTarget.value = undefined
  waitingFor = undefined
}

function reportPresence() {
  if (waiting?.closed) {
    closeWaiting()
    if (lobby.locallyReady.value && lobby.pod.value) sendToLobby({ type: 'unready', id: lobby.pod.value.id })
    lobby.locallyReady.value = false
  }
  sendToLobby({
    type: 'presence',
    active: document.visibilityState === 'visible' ||
      Boolean(waiting && !waiting.closed && waiting.document.visibilityState === 'visible'),
  })
}

// Opens the waiting tab. Call it straight from a click: browsers block new tabs
// opened later. The tab becomes the table once the game starts.
function openWaiting() {
  if (waiting && !waiting.closed) {
    waiting.focus()
    return
  }
  waiting = window.open('', '_blank')
  if (!waiting) return
  waiting.opener = null
  waitingFor = lobby.pod.value?.id
  const doc = waiting.document
  doc.title = 'Commander · Ready check'
  // Layout only: the app's own stylesheets, copied in by the ready window, supply the look.
  doc.body.style.cssText = 'background-color:#060505;color:#efe6d6;min-height:100vh;display:grid;place-items:center;margin:0;padding:1rem;box-sizing:border-box'
  doc.documentElement.style.colorScheme = 'dark'
  const viewport = doc.createElement('meta')
  viewport.name = 'viewport'
  viewport.content = 'width=device-width, initial-scale=1'
  doc.head.append(viewport)
  const target = doc.createElement('div')
  doc.body.append(target)
  lobby.waitingTarget.value = target
  doc.addEventListener('visibilitychange', reportPresence)
}

// Has anyone other than the host accepted?
const inviteeAccepted = (pod: ReadyPod | null) =>
  Boolean(pod?.members.some(member => member.key !== pod.host && member.accepted))

// The host's pod just got its first acceptance (not a reload of a pod that already had one).
function firstAcceptance(before: ReadyPod | null, pod: ReadyPod | null, you: string) {
  return Boolean(pod && you && pod.host === you && before?.id === pod.id &&
    !inviteeAccepted(before) && inviteeAccepted(pod))
}

// You were just invited: a pod you had not been asked to join yet now waits for your answer.
function newInvitation(before: ReadyPod | null, pod: ReadyPod | null, you: string) {
  const asked = (entry: ReadyPod | null) => Boolean(entry?.members.some(member => member.key === you && !member.accepted))
  return Boolean(you && pod && asked(pod) && !(before?.id === pod.id && asked(before)))
}

// The host is told in advance that this happens. It is not a click, so a strict
// pop-up blocker may refuse it: then the host opens the lobby with Ready.
function openForHost() {
  if (waiting && !waiting.closed) return
  openWaiting()
  if (!waiting) {
    lobby.notice.value = 'A player accepted, but your browser blocked the lobby window. Click Ready to open it.'
    return
  }
  reportPresence()
}

// Anchors each open lobby's age to this device's clock once, the first time it is seen, so a
// wrong clock here does not skew the timer and later messages do not make it jump.
function noteOpenLobbies(entries: Array<{ id: string, openFor?: number } | null>) {
  const known = lobby.openedAt.value
  const next: Record<string, number> = {}
  for (const entry of entries) {
    if (entry?.openFor === undefined) continue
    next[entry.id] = known[entry.id] ?? Date.now() - entry.openFor
  }
  const changed = Object.keys(next).length !== Object.keys(known).length || Object.keys(next).some(id => known[id] !== next[id])
  if (changed) lobby.openedAt.value = next
}

// Waits for the pod you asked for: if none came (refused, or the connection is gone), the
// lobby window it opened closes again.
function awaitOwnPod() {
  clearTimeout(openingTimer)
  openingTimer = setTimeout(() => {
    if (!lobby.opening.value) return
    lobby.opening.value = false
    closeWaiting()
    lobby.notice.value = lobby.error.value || 'The lobby could not be opened. Please try again.'
  }, 5000)
}

/** THERE IS NO COW LEVEL (utils/cowLevel): asks the server for the table; it decides. */
export function enterCowLevel() {
  return sendToLobby({ type: 'cow-level' })
}

export function startPlayLobby() {
  // Server messages name players by internal name.
  const { displayName, withKnownDisplayNames } = usePlayerNames()
  const { user } = useAuth()
  const router = useRouter()
  const { connected, send } = usePlaySocket({
    heartbeat: reportPresence,
    disconnected() {
      lobby.pod.value = null
      lobby.pods.value = []
      lobby.joining.value = ''
      lobby.active.value = []
      lobby.playing.value = []
      lobby.tables.value = []
      lobby.openedAt.value = {}
      lobby.locallyReady.value = false
    },
    receive(event) {
      if (event.type === 'presence') {
        const previousPod = waitingFor ?? lobby.pod.value?.id
        if (previousPod && previousPod !== event.pod?.id) {
          closeWaiting()
          lobby.locallyReady.value = false
        }
        const before = lobby.pod.value
        noteOpenLobbies([event.pod, ...(event.pods ?? [])])
        lobby.pod.value = event.pod
        lobby.pods.value = event.pods ?? []
        if (event.pod?.id === lobby.joining.value) lobby.joining.value = ''
        if (event.pod) lobby.opening.value = false
        const you = normalizeDeckIdentityKey(user.value ?? '')
        if (event.pod && newInvitation(before, event.pod, you)) {
          playPingSound()
          const { id, host, members } = event.pod
          const inviter = members.find(member => member.key === you)?.invitedBy ?? host
          const name = members.find(member => member.key === inviter)?.name
          alertTab(`pod:${id}`, name ? `Game invite from ${displayName(name)}` : 'Game invite')
        }
        lobby.active.value = event.active
        lobby.playing.value = event.playing
        lobby.table.value = event.recent ?? ''
        lobby.tables.value = event.tables ?? []
        if (firstAcceptance(before, event.pod, you)) openForHost()
      } else if (event.type === 'launched') {
        lobby.table.value = event.table
        lobby.locallyReady.value = false
        if (waiting && !waiting.closed) {
          waiting.location.replace('/play/table/' + event.table)
          waiting = null
          lobby.waitingTarget.value = undefined
          waitingFor = undefined
        }
      } else if (event.type === 'cow-level') {
        // THERE IS NO COW LEVEL (server/utils/cowLevel): there is.
        void router.push('/play/table/' + event.table)
      } else if (event.type === 'error') {
        lobby.error.value = withKnownDisplayNames(event.message)
        // A refused join leaves nothing to wait for: close the lobby window it opened.
        if (lobby.joining.value && !lobby.pod.value) {
          lobby.joining.value = ''
          closeWaiting()
        }
      } else if (event.type === 'notice') {
        lobby.notice.value = withKnownDisplayNames(event.message)
      }
    },
  })
  sendToLobby = send
  watch(connected, value => (lobby.connected.value = value), { immediate: true })

  let visibilityTimer: ReturnType<typeof setInterval> | undefined
  onMounted(() => {
    document.addEventListener('visibilitychange', reportPresence)
    window.addEventListener('focus', reportPresence)
    visibilityTimer = setInterval(reportPresence, 2000)
  })
  onBeforeUnmount(() => {
    document.removeEventListener('visibilitychange', reportPresence)
    window.removeEventListener('focus', reportPresence)
    clearInterval(visibilityTimer)
    closeWaiting()
    sendToLobby = () => false
    lobby.connected.value = false
  })
}

export function useReadyPod() {
  const { user } = useAuth()
  const you = computed(() => normalizeDeckIdentityKey(user.value ?? ''))
  const { pod, connected, locallyReady, error, notice, joining } = lobby
  const self = computed(() => pod.value?.members.find(member => member.key === you.value))
  const isHost = computed(() => Boolean(pod.value && pod.value.host === you.value))
  // Anyone who accepted a place in the pod can invite more players.
  const canInvite = computed(() => !pod.value || Boolean(self.value?.accepted))
  // The host can take anyone out; other members only withdraw open invitations they sent.
  function canWithdraw(key: string) {
    const member = pod.value?.members.find(entry => entry.key === key)
    return Boolean(member && key !== you.value && (isHost.value || (!member.accepted && member.invitedBy === you.value)))
  }
  // An invitation you have not answered yet.
  const invitation = computed(() => (self.value && !self.value.accepted ? pod.value : null))
  const canLaunch = computed(() => Boolean(connected.value && pod.value && !pod.value.starting &&
    pod.value.members.length >= 2 && pod.value.ready.length === pod.value.members.length))

  function clearMessages() {
    error.value = ''
    notice.value = ''
  }

  // Sends every invitation at once, in order: the first one opens the pod.
  function invite(names: string[], commander: string) {
    clearMessages()
    for (const name of names) sendToLobby({ type: 'invite', name, commander })
  }

  /**
   * Opens the lobby window and invites these players at once: into your pod, or a new one.
   * Straight from a click or key press, like every openWaiting.
   */
  function openLobbyWith(names: string[]) {
    lobby.opening.value = !pod.value
    openWaiting()
    invite(names, '')
    if (!waiting) notice.value = 'The invitations are out, but your browser blocked the lobby window. Open it on the Play page.'
    reportPresence()
    // Every invitation was refused (or the connection is gone): there is no pod to wait for.
    if (lobby.opening.value) awaitOwnPod()
  }

  /**
   * Opens an open lobby, without invitations: anyone can join it, up to OPEN_LOBBY_SIZE
   * players, and players who allow it are told. You go straight into the lobby window.
   * Straight from a click, like every openWaiting.
   */
  function openOpenLobby() {
    if (pod.value || !connected.value) return
    clearMessages()
    lobby.opening.value = true
    openWaiting()
    sendToLobby({ type: 'open-lobby' })
    if (!waiting) notice.value = 'Your lobby is open, but your browser blocked the lobby window. Open it on the Play page.'
    reportPresence()
    awaitOwnPod()
  }

  /** When this open lobby was opened, on this device's clock; undefined for a pod that is not open. */
  const lobbyOpenedAt = (id: string): number | undefined => lobby.openedAt.value[id]

  function uninvite(name: string) {
    if (!pod.value) return
    clearMessages()
    sendToLobby({ type: 'uninvite', id: pod.value.id, name })
  }

  // Accepting opens the waiting tab, where you choose your commander and ready up.
  function accept() {
    if (!pod.value) return
    clearMessages()
    openWaiting()
    sendToLobby({ type: 'accept', id: pod.value.id })
    reportPresence()
  }

  // Joining an open pod opens the lobby window too: you choose your commander there.
  function join(id: string) {
    if (pod.value || !connected.value) return
    clearMessages()
    joining.value = id
    openWaiting()
    sendToLobby({ type: 'join', id })
    reportPresence()
  }

  function decline() {
    if (!pod.value) return
    clearMessages()
    sendToLobby({ type: 'decline', id: pod.value.id })
  }

  // Choosing a commander never readies you up: that is always its own click.
  function pick(commander: string) {
    if (!pod.value || !commander) return
    sendToLobby({ type: 'pick', id: pod.value.id, commander })
    locallyReady.value = false
  }

  // Ready on the Play tab: opens the lobby window (answering an open invitation),
  // where you choose your commander and ready up. It never readies you itself.
  function openLobby() {
    if (!pod.value || !connected.value) return
    clearMessages()
    openWaiting()
    reportPresence()
    if (!self.value?.accepted) sendToLobby({ type: 'accept', id: pod.value.id })
  }

  // Ready / Unready in the lobby window, with the commander chosen there.
  function toggleReady() {
    if (!pod.value || !connected.value) return
    clearMessages()
    if (locallyReady.value) {
      sendToLobby({ type: 'unready', id: pod.value.id })
      locallyReady.value = false
      reportPresence()
      return
    }
    if (!self.value?.commander) return openLobby()
    openWaiting()
    reportPresence()
    locallyReady.value = sendToLobby({ type: 'ready', id: pod.value.id, commander: self.value.commander })
  }

  function act(type: 'launch' | 'leave') {
    if (!pod.value || (type === 'launch' && !canLaunch.value)) return
    clearMessages()
    reportPresence()
    sendToLobby({ type, id: pod.value.id })
  }

  // Admins only; the server checks.
  function deleteTable(id: string) {
    clearMessages()
    return sendToLobby({ type: 'delete-table', id })
  }

  return {
    ...lobby, you, self, isHost, invitation, canLaunch, canInvite, canWithdraw,
    invite, openLobbyWith, openOpenLobby, lobbyOpenedAt, uninvite, accept, join, decline, pick, openLobby, toggleReady, act, openWaiting, deleteTable,
  }
}
