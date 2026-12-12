import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import type { LiveTable, PlayPresence, ReadyPod } from '~/utils/play'

// One Play lobby connection for the whole app, so invitations reach players on any
// page. <GamesPlayLobby> in app.vue owns the socket (startPlayLobby); everything
// else reads and acts through useReadyPod().
const lobby = {
  active: ref<PlayPresence[]>([]),
  pod: ref<ReadyPod | null>(null),
  table: ref(''),
  // Running games: yours to rejoin, the rest to watch.
  tables: ref<LiveTable[]>([]),
  error: ref(''),
  notice: ref(''),
  locallyReady: ref(false),
  connected: ref(false),
  // Where the waiting popup's content is teleported to.
  waitingTarget: shallowRef<HTMLElement>(),
}
let sendToLobby: (payload: object) => boolean = () => false
let waiting: Window | null = null
let waitingFor: string | undefined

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

// Opens the waiting popup. Call it straight from a click: browsers block popups
// opened later. The popup becomes the table once the game starts.
function openWaiting() {
  if (waiting && !waiting.closed) {
    waiting.focus()
    return
  }
  waiting = window.open('', '_blank', 'popup,width=1440,height=900')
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

export function startPlayLobby() {
  const { connected, send } = usePlaySocket({
    heartbeat: reportPresence,
    disconnected() {
      lobby.pod.value = null
      lobby.active.value = []
      lobby.tables.value = []
      lobby.locallyReady.value = false
    },
    receive(event) {
      if (event.type === 'presence') {
        const previousPod = waitingFor ?? lobby.pod.value?.id
        if (previousPod && previousPod !== event.pod?.id) {
          closeWaiting()
          lobby.locallyReady.value = false
        }
        lobby.pod.value = event.pod
        lobby.active.value = event.active
        lobby.table.value = event.recent ?? ''
        lobby.tables.value = event.tables ?? []
      } else if (event.type === 'launched') {
        lobby.table.value = event.table
        lobby.locallyReady.value = false
        if (waiting && !waiting.closed) {
          waiting.location.replace('/play/table/' + event.table)
          waiting = null
          lobby.waitingTarget.value = undefined
          waitingFor = undefined
        }
      } else if (event.type === 'error') {
        lobby.error.value = event.message
      } else if (event.type === 'notice') {
        lobby.notice.value = event.message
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
  const { pod, connected, locallyReady, error, notice } = lobby
  const self = computed(() => pod.value?.members.find(member => member.key === you.value))
  const isHost = computed(() => Boolean(pod.value && pod.value.host === you.value))
  // An invitation you have not answered yet.
  const invitation = computed(() => (self.value && !self.value.accepted ? pod.value : null))
  const canLaunch = computed(() => Boolean(connected.value && pod.value && !pod.value.starting &&
    pod.value.members.length >= 2 && pod.value.ready.length === pod.value.members.length))

  function clearMessages() {
    error.value = ''
    notice.value = ''
  }

  function invite(name: string, commander: string) {
    clearMessages()
    sendToLobby({ type: 'invite', name, commander })
  }

  function uninvite(name: string) {
    if (!pod.value) return
    clearMessages()
    sendToLobby({ type: 'uninvite', id: pod.value.id, name })
  }

  // Accepting opens the waiting popup, where you choose your commander and ready up.
  function accept() {
    if (!pod.value) return
    clearMessages()
    openWaiting()
    sendToLobby({ type: 'accept', id: pod.value.id })
    reportPresence()
  }

  function decline() {
    if (!pod.value) return
    clearMessages()
    sendToLobby({ type: 'decline', id: pod.value.id })
  }

  function pick(commander: string) {
    if (!pod.value || !commander) return
    sendToLobby({ type: 'pick', id: pod.value.id, commander })
    locallyReady.value = false
  }

  function toggleReady() {
    if (!pod.value || !connected.value) return
    clearMessages()
    if (locallyReady.value) {
      sendToLobby({ type: 'unready', id: pod.value.id })
      locallyReady.value = false
      reportPresence()
      return
    }
    openWaiting()
    reportPresence()
    locallyReady.value = sendToLobby({ type: 'ready', id: pod.value.id })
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
    ...lobby, you, self, isHost, invitation, canLaunch,
    invite, uninvite, accept, decline, pick, toggleReady, act, openWaiting, deleteTable,
  }
}
