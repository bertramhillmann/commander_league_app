import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import { normalizeChatText, type ChatFailure, type ChatMessage } from '~/utils/chat'
import type { QuickTradeStatus } from '~/utils/quickTrade'
import type { TaskGroup } from '~/utils/tasks'

/**
 * Chats with other players. The server only passes messages on (server/utils/chat): what was
 * written is kept in localStorage alone and is gone once that is cleared.
 */

/**
 * state: only on your own messages, until they arrived. lost: there was no connection.
 * tasks: not a message but the answer to "@tasks", which only this browser has.
 */
export type StoredChatMessage = ChatMessage & { state?: 'sending' | 'lost' | ChatFailure, tasks?: TaskGroup[] }
/** Messages by the other player's key, oldest first. */
type Conversations = Record<string, StoredChatMessage[]>
type ChatTab = { key: string, name: string }

const MAX_KEPT = 300
const RECEIPT_MS = 10_000

// One chat window for the app. Filled in the browser only.
const chat = {
  conversations: shallowRef<Conversations>({}),
  /** The chats you can switch between, in the order they were opened. */
  tabs: ref<ChatTab[]>([]),
  active: ref(''),
  open: ref(false),
  unread: ref<Record<string, number>>({}),
  /** Goes up when the player opens a chat, to put the cursor into the text field. */
  focusRequests: ref(0),
}
// The signed-in player's key. Players sharing a browser do not see each other's chats.
let owner = ''
let ownName = ''
// Without storage (blocked or full) the chats last until the page is closed.
let storageWorks = true

const messagesKey = () => `lcl-chat:${owner}`
const windowKey = () => `lcl-chat-window:${owner}`

function read(): Conversations {
  if (!storageWorks) return { ...chat.conversations.value }
  try {
    const stored = JSON.parse(localStorage.getItem(messagesKey()) ?? '{}')
    return stored && typeof stored === 'object' && !Array.isArray(stored) ? stored : {}
  } catch {
    return {}
  }
}

/**
 * Changes one conversation. Reads localStorage first: other tabs write to it too, and what
 * was cleared must not come back.
 */
function update(key: string, change: (messages: StoredChatMessage[]) => StoredChatMessage[]) {
  if (!owner) return
  const all = read()
  const next = { ...all, [key]: change(Array.isArray(all[key]) ? all[key] : []).slice(-MAX_KEPT) }
  chat.conversations.value = next
  if (!storageWorks) return
  try {
    localStorage.setItem(messagesKey(), JSON.stringify(next))
  } catch {
    storageWorks = false
  }
}

const setState = (key: string, id: string, state: StoredChatMessage['state']) =>
  update(key, messages => messages.map(message => (message.id === id && message.state ? { ...message, state } : message)))

function addTab(key: string, name: string) {
  if (!chat.tabs.value.some(tab => tab.key === key)) chat.tabs.value = [...chat.tabs.value, { key, name }]
}

function activate(key: string) {
  chat.active.value = key
  const { [key]: _, ...rest } = chat.unread.value
  chat.unread.value = rest
}

export function receiveChatMessage(message: ChatMessage) {
  if (!owner) return
  // Your own message coming back: it arrived. Your other tabs and devices get it here too.
  if (message.from === owner) {
    update(message.to, messages => (messages.some(entry => entry.id === message.id)
      ? messages.map(entry => (entry.id === message.id && entry.state ? message : entry))
      : [...messages, message]))
    return
  }

  const { from } = message
  // Another tab of this browser may have stored it already.
  update(from, messages => (messages.some(entry => entry.id === message.id) ? messages : [...messages, message]))
  addTab(from, message.fromName)
  if (!chat.open.value) {
    chat.open.value = true
    activate(from)
  } else if (chat.active.value !== from) {
    chat.unread.value = { ...chat.unread.value, [from]: (chat.unread.value[from] ?? 0) + 1 }
  }
  if (chat.active.value !== from || !document.hasFocus()) playPingSound()
}

export function receiveChatFailure({ id, to, reason }: { id: string, to: string, reason: ChatFailure }) {
  setState(to, id, reason)
}

/** What became of a quick trade: its message shows it from now on. */
export function receiveQuickTradeAnswer({ id, from, to, status, tradeId }: { id: string, from: string, to: string, status: QuickTradeStatus, tradeId?: string }) {
  update(from === owner ? to : from, messages => messages.map(message => (message.id === id && message.trade
    ? { ...message, trade: { ...message.trade, status, ...(tradeId ? { tradeId } : {}) } }
    : message)))
}

function loadWindow() {
  let stored: { tabs?: ChatTab[], active?: string, open?: boolean, unread?: Record<string, number> } = {}
  try {
    stored = JSON.parse(sessionStorage.getItem(windowKey()) ?? '{}') ?? {}
  } catch {
    // Starts closed.
  }
  chat.tabs.value = Array.isArray(stored.tabs) ? stored.tabs : []
  chat.active.value = chat.tabs.value.some(tab => tab.key === stored.active) ? stored.active! : chat.tabs.value[0]?.key ?? ''
  chat.open.value = Boolean(stored.open && chat.active.value)
  chat.unread.value = stored.unread ?? {}
}

/** Called once, by app.vue. */
export function startChat() {
  const { user } = useAuth()

  watch(user, (name) => {
    owner = normalizeDeckIdentityKey(name ?? '')
    ownName = name ?? ''
    chat.conversations.value = owner ? read() : {}
    if (owner) {
      loadWindow()
    } else {
      chat.tabs.value = []
      chat.active.value = ''
      chat.open.value = false
      chat.unread.value = {}
    }
    // Still on their way when the page was closed: nobody waits for their receipt any more.
    const stale = Date.now() - RECEIPT_MS
    for (const [key, messages] of Object.entries(chat.conversations.value)) {
      for (const message of messages) {
        if (message.state === 'sending' && Date.parse(message.sentAt) < stale) setState(key, message.id, 'lost')
      }
    }
  }, { immediate: true })

  // The window survives a reload, in this browser tab only.
  watch([chat.tabs, chat.active, chat.open, chat.unread], ([tabs, active, open, unread]) => {
    if (!owner) return
    try {
      sessionStorage.setItem(windowKey(), JSON.stringify({ tabs, active, open, unread }))
    } catch {
      // It then starts closed after a reload.
    }
  })

  // Another tab wrote a message, or the storage was cleared (no key).
  window.addEventListener('storage', (event) => {
    if (owner && event.storageArea === localStorage && (event.key === null || event.key === messagesKey())) {
      chat.conversations.value = read()
    }
  })
}

export function useChat() {
  const { conversations, tabs, active, open, unread, focusRequests } = chat
  const messages = computed(() => conversations.value[active.value] ?? [])
  const activeTab = computed(() => tabs.value.find(tab => tab.key === active.value))

  /** Opens the chat with this player (internal name), next to the ones open already. */
  function openChat(name: string) {
    const key = normalizeDeckIdentityKey(name)
    if (!owner || !key || key === owner) return
    addTab(key, name)
    activate(key)
    open.value = true
    focusRequests.value++
  }

  /** The next (1) or previous (-1) open chat, going round. */
  function cycle(step: 1 | -1) {
    const count = tabs.value.length
    if (count < 2) return
    const index = tabs.value.findIndex(tab => tab.key === active.value)
    activate(tabs.value[(index + step + count) % count]!.key)
  }

  /** Closes the window. Only chats with something unread are still there when it opens again. */
  function close() {
    open.value = false
    tabs.value = tabs.value.filter(tab => unread.value[tab.key])
    active.value = tabs.value[0]?.key ?? ''
  }

  function send(value: string) {
    const text = normalizeChatText(value)
    const to = active.value
    if (!owner || !to || !text) return false
    const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`
    update(to, list => [...list, { id, from: owner, to, fromName: ownName, text, sentAt: new Date().toISOString(), state: 'sending' }])
    if (sendRealtime({ version: 1, type: 'chat.send', id, to, text })) {
      setTimeout(() => {
        const message = chat.conversations.value[to]?.find(entry => entry.id === id)
        if (message?.state === 'sending') setState(to, id, 'lost')
      }, RECEIPT_MS)
    } else {
      setState(to, id, 'lost')
    }
    return true
  }

  /** Lists what you still have to do in the active chat, for you alone. Returns the error, or ''. */
  async function showTasks() {
    const to = active.value
    const player = owner
    if (!player || !to) return ''
    const response = await $fetch<{ groups: TaskGroup[] }>('/api/tasks').catch(() => null)
    // Someone else signed in meanwhile: these are not their tasks.
    if (owner !== player) return ''
    if (!response) return 'Your tasks could not be loaded. Please try again.'
    // It takes the place of an older list, which is out of date now.
    update(to, list => [...list.filter(message => !message.tasks), {
      id: `tasks-${Date.now().toString(36)}`, from: player, to, fromName: ownName, text: '', sentAt: new Date().toISOString(), tasks: response.groups,
    }])
    return ''
  }

  return { tabs, active, activeTab, open, unread, messages, focusRequests, openChat, cycle, close, send, showTasks }
}
