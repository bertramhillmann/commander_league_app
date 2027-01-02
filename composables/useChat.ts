import type { Ref } from 'vue'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import { normalizeChatText, type ChatFailure, type ChatMessage } from '~/utils/chat'
import type { QuickTradeStatus } from '~/utils/quickTrade'
import { adminTaskKey, type AdminTask } from '~/utils/adminTasks'
import type { ChatNote } from '~/utils/chatNotes'
import { FBLTHP, FBLTHP_LOL, fblthpGreeting, fblthpLaugh, fblthpReply } from '~/utils/fblthp'
import { TOM, TOM_DECLINED, TOM_GONE, TOM_REQUEST_LINES, TOM_THANKS, tomGreeting, tomReply } from '~/utils/tom'
import { befriendTom, isUnlockFound, tomState } from '~/composables/unlocks/useUnlocks'
import { SAMARA, TAPE_TEXT } from '~/utils/samara'
import { COW_LEVEL_WORDS } from '~/utils/cowLevel'
import { enterCowLevel } from '~/composables/useReadyPod'
import { DEADPOOL, DEADPOOL_APP, DEADPOOL_CHANCE, DEADPOOL_DONE, DEADPOOL_HELLO, deadpoolCommentary } from '~/utils/deadpool'
import { deadpoolTerminal } from '~/composables/unlocks/useDeadpool'
import { NARRATOR } from '~/utils/stanley'
import { VLAD } from '~/utils/vlad'
import { vladHeard } from '~/composables/unlocks/useVlad'
import { quietHeard, quietPartnerKey } from '~/composables/unlocks/useQuiet'

/**
 * Chats with other players. The server only passes messages on (server/utils/chat): what was
 * written is kept in localStorage alone and is gone once that is cleared.
 */

/**
 * state: only on your own messages, until they arrived. lost: there was no connection.
 * note: not a message but the answer to a command, which only this browser has.
 */
export type StoredChatMessage = ChatMessage & { state?: 'sending' | 'lost' | ChatFailure, note?: ChatNote, friend?: FriendRequest, tape?: true, door?: true, ghost?: true, yellow?: true }
/** Tom's friend request (utils/tom), a card in his chat. gone: it came too late, he has moved on. */
export type FriendRequest = { status: 'open' | 'accepted' | 'declined' | 'gone' }
/** Messages by the other player's key, oldest first. */
type Conversations = Record<string, StoredChatMessage[]>
type ChatTab = { key: string, name: string }

/**
 * A chat many write in, which this browser does not keep: the play table's public chat. The page
 * that opens it (openChannel) fills in its messages and sends them; the chat window shows it as
 * its first tab. self: your key in it. about: a line under its name. writable: '' when you may
 * write, else why not. send: '' once sent, else why not.
 */
export type ChannelMessage = StoredChatMessage & { spectator?: true, system?: true }
export type ChatChannel = {
  key: string
  name: string
  self: Readonly<Ref<string>>
  about: Readonly<Ref<string>>
  messages: Readonly<Ref<ChannelMessage[]>>
  writable: Readonly<Ref<string>>
  send: (text: string) => string
}
/** A channel's key: never a player's. */
export const CHANNEL_PREFIX = 'channel:'
export const isChannelKey = (key: string) => key.startsWith(CHANNEL_PREFIX)

const MAX_KEPT = 300
const RECEIPT_MS = 10_000
const FBLTHP_REPLY_MS = 700
const TOM_REPLY_MS = 900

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
  /** The window as it was when it was closed, for Enter to open it again. */
  closed: shallowRef<{ tabs: ChatTab[], active: string } | null>(null),
  /**
   * Chats shown in windows of their own (the play table's, dragged out of the chat window).
   * The chat window leaves them alone: their messages open no window and count as read.
   */
  pinned: ref<string[]>([]),
  /** Goes up when the player opens a chat that has a window of its own, to focus that window. */
  pinnedFocus: ref<{ key: string, at: number } | null>(null),
  /** The channel open now (the play table's public chat), if any. */
  channel: shallowRef<ChatChannel | null>(null),
}
const isPinned = (key: string) => chat.pinned.value.includes(key)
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
    if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return {}
    // Without a text: a list of tasks as it was kept at first.
    return Object.fromEntries(Object.entries(stored as Conversations)
      .map(([key, messages]) => [key, Array.isArray(messages) ? messages.filter(message => message.text) : []]))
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

const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`

/** Who is no player but writes in the browser: Fblthp (utils/fblthp), Tom (utils/tom), Samara (utils/samara), Deadpool, the Narrator (utils/stanley) and Vlad (utils/vlad). */
type Partner = { key: string, name: string }
/** Those of them who are always there, shown online (Tom only while he waits or as a friend). */
const ALWAYS_ONLINE = new Set([FBLTHP.key, SAMARA.key, DEADPOOL.key, NARRATOR.key, VLAD.key])
export const isAlwaysOnlinePartner = (key: string) => ALWAYS_ONLINE.has(key)
const isPartner = (key: string) => key === TOM.key || ALWAYS_ONLINE.has(key)

/** Writes a message of such a partner's into their chat. A greeting takes the place of one nobody answered. */
function partnerSays(partner: Partner, text: string, greeting = false, extra: Partial<StoredChatMessage> = {}) {
  const isGreeting = (message?: StoredChatMessage) => Boolean(message?.id.startsWith('greeting-'))
  update(partner.key, list => [...(greeting && isGreeting(list.at(-1)) ? list.slice(0, -1) : list), {
    id: `${greeting ? 'greeting-' : ''}${newId()}`, from: partner.key, to: owner, fromName: partner.name, text, sentAt: new Date().toISOString(), ...extra,
  }])
}

/** Writes a message of Fblthp's (utils/fblthp) into his chat. */
export const fblthpSays = (text: string, greeting = false) => partnerSays(FBLTHP, text, greeting)
/**
 * THE KILLING JOKE (unlock 'joker'): "@lol" and "@rofl" written in Fblthp's chat (components/UI/ChatWindow
 * `run`): the player's message, then "haha" for @lol; for @rofl he laughs once every `ROFL_MS`,
 * `ROFL_LAUGHS` times, as long as the chat window stays open on his chat (closed, or another chat
 * shown: he stops). The `JOKER_LAUGHS`th laugh claims it (server/api/unlocks/joker.post.ts, which saw
 * @rofl start and wants the time it takes).
 */
const ROFL_MS = 1000
const ROFL_LAUGHS = 12
const JOKER_LAUGHS = 10
let rofl: ReturnType<typeof setInterval> | undefined
const stopRofl = () => {
  clearInterval(rofl)
  rofl = undefined
}
export function laughWithFblthp(kind: 'lol' | 'rofl', text: string) {
  if (!owner) return
  update(FBLTHP.key, list => [...list, { id: newId(), from: owner, to: FBLTHP.key, fromName: ownName, text, sentAt: new Date().toISOString() }])
  const player = owner
  if (kind === 'lol') {
    setTimeout(() => { if (owner === player) fblthpSays(FBLTHP_LOL) }, FBLTHP_REPLY_MS)
    return
  }
  stopRofl()
  const joking = !isUnlockFound('joker')
  if (joking) void $fetch('/api/unlocks/joker', { method: 'POST', body: { step: 'start' } }).catch(() => {})
  let laughs = 0
  let last: string | undefined
  rofl = setInterval(() => {
    if (owner !== player || !chat.open.value || chat.active.value !== FBLTHP.key) return stopRofl()
    last = fblthpLaugh(last)
    fblthpSays(last)
    laughs++
    if (laughs === JOKER_LAUGHS && joking && !isUnlockFound('joker')) void $fetch('/api/unlocks/joker', { method: 'POST', body: { step: 'claim' } }).catch(() => {})
    if (laughs >= ROFL_LAUGHS) stopRofl()
  }, ROFL_MS)
}

/** Writes a message of Tom's (utils/tom) into his chat. */
export const tomSays = (text: string, greeting = false) => partnerSays(TOM, text, greeting)

/** Writes Samara's message (utils/samara) into her chat. */
export const samaraSays = (text: string) => partnerSays(SAMARA, text)

/**
 * YOU ARE DEAD (composables/unlocks/useSamara): the tape, seemingly sent by `fromName` (internal name), who
 * is online. Only this browser has it, nothing goes to the server or to them. Opens their chat
 * and pings like a message that arrived.
 */
export function receiveTape(fromName: string) {
  const from = normalizeDeckIdentityKey(fromName)
  if (!owner || !from || from === owner) return
  update(from, list => [...list, { id: `tape-${newId()}`, from, to: owner, fromName, text: TAPE_TEXT, sentAt: new Date().toISOString(), tape: true }])
  if (isPinned(from)) return playPingSound()
  addTab(from, fromName)
  chat.open.value = true
  activate(from)
  playPingSound()
}

/** Closes the chat with `key`: the whole window when it is the one shown, else only its tab. */
export function closeChatWith(key: string) {
  if (chat.active.value !== key) {
    chat.tabs.value = chat.tabs.value.filter(tab => tab.key !== key)
    return
  }
  chat.closed.value = { tabs: chat.tabs.value.filter(tab => tab.key !== key), active: chat.tabs.value.find(tab => tab.key !== key)?.key ?? '' }
  chat.open.value = false
  chat.tabs.value = chat.tabs.value.filter(tab => tab.key !== key && chat.unread.value[tab.key])
  chat.active.value = chat.tabs.value[0]?.key ?? ''
}

/** THE FOURTH WALL (utils/deadpool): Deadpool is in the chat right now (until he unlocked himself). */
let deadpoolHere = false
const DEADPOOL_REPLY_MS = 1400

/** Deadpool's encounter is over (components/UI/DeadpoolTerminal): his chat closes. */
export function endDeadpool() {
  deadpoolHere = false
  closeChatWith(DEADPOOL.key)
}

/**
 * THE STANLEY PARABLE (composables/unlocks/useStanley): a line of the Narrator's (utils/stanley). His chat
 * opens with it and comes to the front, also after the player closed the window.
 */
export function narratorSays(text: string) {
  if (!owner) return
  partnerSays(NARRATOR, text)
  bringPartnerChat(NARRATOR)
}

/** A partner's chat comes to the front, the window open. */
function bringPartnerChat(partner: Partner) {
  addTab(partner.key, partner.name)
  activate(partner.key)
  chat.open.value = true
}

/** The Narrator (utils/stanley) or Vlad (utils/vlad) is gone: their chat closes and what they wrote is forgotten. */
export function endPartnerChat(partner: Partner) {
  if (!owner) return
  closeChatWith(partner.key)
  if (chat.conversations.value[partner.key]?.length) update(partner.key, () => [])
}

/** LET THE RIGHT ONE IN (composables/unlocks/useVlad): Vlad's chat opens, empty. */
export function openVladChat() {
  if (!owner) return
  update(VLAD.key, () => [])
  bringPartnerChat(VLAD)
  playPingSound()
}

/** A line of Vlad's (utils/vlad); `door` shows his door to click. His chat comes to the front. */
export function vladSays(text: string, door?: true) {
  if (!owner) return
  partnerSays(VLAD, text, false, door ? { door } : {})
  bringPartnerChat(VLAD)
}

/**
 * THE QUIET PLACE (composables/unlocks/useQuiet): a line seemingly from `fromName` (internal name), in this
 * browser only (`ghost`: dropped at the next app load, `dropGhostMessages`). Arrives like a message
 * of theirs; `toFront` opens their chat and shows it.
 */
export function quietSays(fromName: string, text: string, extra: Partial<StoredChatMessage> = {}, toFront = false) {
  const from = normalizeDeckIdentityKey(fromName)
  if (!owner || !from || from === owner) return
  update(from, list => [...list, { id: `ghost-${newId()}`, from, to: owner, fromName, text, sentAt: new Date().toISOString(), ghost: true, ...extra }])
  if (isPinned(from)) return playPingSound()
  addTab(from, fromName)
  if (toFront || !chat.open.value) {
    chat.open.value = true
    activate(from)
  } else if (chat.active.value !== from) {
    chat.unread.value = { ...chat.unread.value, [from]: (chat.unread.value[from] ?? 0) + 1 }
  }
  if (chat.active.value !== from || !document.hasFocus()) playPingSound()
}

/** What THE QUIET PLACE wrote in this browser (and what was answered to it) is gone. */
export function dropGhostMessages() {
  if (!owner) return
  for (const [key, messages] of Object.entries(chat.conversations.value)) {
    if (messages.some(message => message.ghost)) update(key, list => list.filter(message => !message.ghost))
  }
}

/** Opens the chat with Samara (utils/samara). */
export function openSamaraChat() {
  if (!owner) return
  addTab(SAMARA.key, SAMARA.name)
  activate(SAMARA.key)
  chat.open.value = true
}

/** Who keeps the player company when nobody else does: Tom once he is their friend, else Fblthp. */
export const systemPartner = (): Partner => (tomState() === 'friend' ? TOM : FBLTHP)

/** Tom answers his host (not yet his friend): with a friend request, which takes the place of an open one. */
function tomAsksForFriendship() {
  const asked = chat.conversations.value[TOM.key]?.some(message => message.friend)
  const line = TOM_REQUEST_LINES[asked ? 2 : Math.floor(Math.random() * 2)]!
  update(TOM.key, list => list.filter(message => message.friend?.status !== 'open'))
  tomSays(line)
  partnerSays(TOM, `${TOM.name} wants to be your friend`, false, { id: `friend-${newId()}`, friend: { status: 'open' } })
}

/**
 * The player answered Tom's friend request `id`. Accepting unlocks him (POST /api/unlocks/tom).
 * Returns a problem to show, or '' once it is answered.
 */
export async function answerFriendRequest(id: string, accept: boolean) {
  const settle = (status: FriendRequest['status']) =>
    update(TOM.key, list => list.map(message => (message.id === id && message.friend ? { ...message, friend: { status } } : message)))
  if (!accept) {
    settle('declined')
    setTimeout(() => tomSays(TOM_DECLINED), TOM_REPLY_MS)
    return ''
  }
  const result = await befriendTom()
  if (result === 'error') return 'Could not reach Tom. Try again.'
  settle(result === 'friend' ? 'accepted' : 'gone')
  setTimeout(() => tomSays(result === 'friend' ? TOM_THANKS : TOM_GONE), TOM_REPLY_MS)
  return ''
}

/** The player this browser keeps the newest messages with, if any. */
function latestChat(): ChatTab | undefined {
  const [latest] = Object.entries(chat.conversations.value)
    .filter(([key, messages]) => !isPartner(key) && !isPinned(key) && messages.length)
    .sort(([, left], [, right]) => Date.parse(right.at(-1)!.sentAt) - Date.parse(left.at(-1)!.sentAt))
  if (!latest) return undefined
  const [key, messages] = latest
  return { key, name: messages.findLast(message => message.from === key)?.fromName ?? key }
}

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
  // Its own window shows it.
  if (isPinned(from)) {
    if (!document.hasFocus()) playPingSound()
    return
  }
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

/** The other player had their look at a deck shared in the chat. */
export function receiveDeckOpened({ id, from, to }: { id: string, from: string, to: string }) {
  update(from === owner ? to : from, messages => messages.map(message => (message.id === id && message.deck
    ? { ...message, deck: { ...message.deck, opened: true } }
    : message)))
}

/** An admin finished this task in the admin popup: the notes that list it, in any chat, say so. */
export function markAdminTaskDone(task: AdminTask) {
  const lists = (note?: ChatNote) => note?.groups.some(group => group.entries.some(entry => entry.adminTask && adminTaskKey(entry.adminTask) === adminTaskKey(task)))
  for (const [key, messages] of Object.entries(chat.conversations.value)) {
    if (!messages.some(message => lists(message.note))) continue
    update(key, list => list.map(message => (message.note && lists(message.note)
      ? { ...message, note: { ...message.note, groups: message.note.groups.map(group => ({
          ...group,
          entries: group.entries.map(entry => (entry.adminTask && adminTaskKey(entry.adminTask) === adminTaskKey(task) ? { ...entry, done: 'Done' } : entry)),
        })) } }
      : message)))
  }
}

function loadWindow() {
  let stored: { tabs?: ChatTab[], active?: string, open?: boolean, unread?: Record<string, number>, closed?: typeof chat.closed.value } = {}
  try {
    stored = JSON.parse(sessionStorage.getItem(windowKey()) ?? '{}') ?? {}
  } catch {
    // Starts closed.
  }
  // A channel's tab comes back when its page opens it again (the page reloaded), shown if it was.
  const channels = Array.isArray(stored.tabs) ? stored.tabs.filter(tab => isChannelKey(tab.key)).map(tab => tab.key) : []
  channelBefore = channels.length ? { keys: channels, shown: Boolean(stored.open && stored.active && channels.includes(stored.active)) ? stored.active! : '' } : null
  const players = (tabs: unknown) => (Array.isArray(tabs) ? (tabs as ChatTab[]).filter(tab => !isChannelKey(tab.key)) : [])
  chat.tabs.value = players(stored.tabs)
  chat.active.value = chat.tabs.value.some(tab => tab.key === stored.active) ? stored.active! : chat.tabs.value[0]?.key ?? ''
  chat.open.value = Boolean(stored.open && chat.active.value)
  chat.unread.value = Object.fromEntries(Object.entries(stored.unread ?? {}).filter(([key]) => !isChannelKey(key)))
  const closed = stored.closed ? players(stored.closed.tabs) : []
  chat.closed.value = closed.length ? { tabs: closed, active: closed.some(tab => tab.key === stored.closed!.active) ? stored.closed!.active : closed[0]!.key } : null
  // Its page may have opened it already: app.vue starts the chat once the page is mounted.
  if (chat.channel.value) openChannel(chat.channel.value)
}

/**
 * The chats with these keys are shown in windows of their own from now on (none: all go back to
 * the chat window as usual). The chat window gives them up: it shows the next chat, or closes
 * when they were all it had.
 */
export function pinChats(keys: string[]) {
  chat.pinned.value = keys
  if (keys.length) dropTabs(keys)
}

/** The chat window gives up these chats: it shows the next one, or closes when they were all it had. */
function dropTabs(keys: string[]) {
  chat.unread.value = Object.fromEntries(Object.entries(chat.unread.value).filter(([key]) => !keys.includes(key)))
  const closed = chat.closed.value
  if (closed?.tabs.some(tab => keys.includes(tab.key))) {
    const tabs = closed.tabs.filter(tab => !keys.includes(tab.key))
    chat.closed.value = tabs.length ? { tabs, active: tabs.some(tab => tab.key === closed.active) ? closed.active : tabs[0]!.key } : null
  }
  if (!chat.tabs.value.some(tab => keys.includes(tab.key))) return
  const tabs = chat.tabs.value.filter(tab => !keys.includes(tab.key))
  chat.tabs.value = tabs
  if (tabs.some(tab => tab.key === chat.active.value)) return
  if (tabs.length) return activate(tabs[0]!.key)
  chat.open.value = false
  chat.active.value = ''
}

/** A channel's tab, first in the chat window (or in the closed one, for Enter to open it with). */
function channelTab(channel: ChatChannel) {
  const tab = { key: channel.key, name: channel.name }
  chat.tabs.value = [tab, ...chat.tabs.value.filter(other => other.key !== tab.key)]
}

/** The channel tabs the chat window had before the page reloaded, and the one it showed. */
let channelBefore: { keys: string[], shown: string } | null = null

/** The play table opens its public chat: a tab in the chat window from now on. */
export function openChannel(channel: ChatChannel) {
  chat.channel.value = channel
  const before = channelBefore
  channelBefore = null
  if (isPinned(channel.key)) return
  // Shown before the page reloaded: shown again.
  if (before?.shown === channel.key) {
    channelTab(channel)
    chat.open.value = true
    return activate(channel.key)
  }
  if (chat.open.value) return channelTab(channel)
  const closed = chat.closed.value
  if (closed) chat.closed.value = { ...closed, tabs: [{ key: channel.key, name: channel.name }, ...closed.tabs.filter(tab => tab.key !== channel.key)] }
}

/** The page closes its channel: its tab goes. */
export function closeChannel(key: string) {
  if (chat.channel.value?.key !== key) return
  chat.channel.value = null
  dropTabs([key])
}

/** Someone else wrote in the channel: the chat window opens with it, or it counts as unread. */
export function receiveChannelMessage(key: string) {
  const channel = chat.channel.value
  if (!owner || channel?.key !== key) return
  // Its own window shows it.
  if (isPinned(key)) {
    if (!document.hasFocus()) playPingSound()
    return
  }
  if (!chat.tabs.value.some(tab => tab.key === key)) channelTab(channel)
  if (!chat.open.value) {
    chat.open.value = true
    activate(key)
  } else if (chat.active.value !== key) {
    chat.unread.value = { ...chat.unread.value, [key]: (chat.unread.value[key] ?? 0) + 1 }
  }
  if (chat.active.value !== key || !document.hasFocus()) playPingSound()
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
      chat.closed.value = null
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
  watch([chat.tabs, chat.active, chat.open, chat.unread, chat.closed], ([tabs, active, open, unread, closed]) => {
    if (!owner) return
    try {
      sessionStorage.setItem(windowKey(), JSON.stringify({ tabs, active, open, unread, closed }))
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
  const { conversations, tabs, active, open, unread, focusRequests, pinnedFocus, channel } = chat
  const messages = computed(() => conversations.value[active.value] ?? [])
  const activeTab = computed(() => tabs.value.find(tab => tab.key === active.value))

  // Deadpool's third message reads the league out (utils/deadpool deadpoolCommentary).
  const { standings, games } = useLeagueState()
  const { displayName } = usePlayerNames()

  /** Opens the chat with this player (internal name), next to the ones open already. */
  function openChat(name: string) {
    const key = normalizeDeckIdentityKey(name)
    if (!owner || !key || key === owner) return
    // It has a window of its own already.
    if (isPinned(key)) {
      pinnedFocus.value = { key, at: Date.now() }
      return
    }
    // THE FOURTH WALL: now and then somebody else answers.
    if (!deadpoolHere && !isUnlockFound('deadpool') && Math.random() < DEADPOOL_CHANCE) return openDeadpool(name)
    showChat(key, name)
  }

  function showChat(key: string, name: string) {
    addTab(key, name)
    activate(key)
    open.value = true
    focusRequests.value++
  }

  /** Deadpool's chat in place of the one with `name`; the server is asked whether he may stay. */
  function openDeadpool(name: string) {
    const player = owner
    deadpoolHere = true
    update(DEADPOOL.key, () => [])
    showChat(DEADPOOL.key, DEADPOOL.name)
    setTimeout(() => {
      if (owner === player && deadpoolHere) partnerSays(DEADPOOL, DEADPOOL_HELLO)
    }, 700)
    void $fetch<{ free: boolean }>('/api/unlocks/deadpool').then(({ free }) => free, () => false).then((free) => {
      if (free || owner !== player) return
      endDeadpool()
      showChat(normalizeDeckIdentityKey(name), name)
    })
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
    chat.closed.value = { tabs: tabs.value, active: active.value }
    open.value = false
    tabs.value = tabs.value.filter(tab => unread.value[tab.key])
    active.value = tabs.value[0]?.key ?? ''
  }

  /**
   * Opens the window as it was when it was closed. If it was not closed this session, with the
   * latest chat kept in this browser, or else with Fblthp (Tom, once he is their friend), who
   * greets `player` (their shown name). `alone` (no other player is online): always with him,
   * next to the chats of the closed window. False if it is open.
   */
  function reopen(player: string, alone: boolean) {
    if (!owner || open.value) return false
    const last = chat.closed.value
    const partner = systemPartner()
    if (last) tabs.value = last.tabs.filter(tab => !isPinned(tab.key))
    // At the table: its public chat is there, and opens unless another chat was open.
    const shared = channel.value && !isPinned(channel.value.key) ? channel.value : null
    if (shared) channelTab(shared)
    if (last && !alone && tabs.value.some(tab => tab.key === last.active)) {
      activate(last.active)
    } else if (shared) {
      activate(shared.key)
    } else {
      const { key, name } = (alone ? undefined : latestChat()) ?? partner
      addTab(key, name)
      activate(key)
    }
    if (active.value === partner.key) partnerSays(partner, (partner === TOM ? tomGreeting : fblthpGreeting)(player, alone), true)
    open.value = true
    focusRequests.value++
    return true
  }

  /** Sends to the chat shown in the chat window, or to the chat with `to`. */
  function send(value: string, to = active.value) {
    const text = normalizeChatText(value)
    // A channel sends its messages itself.
    if (!owner || !to || !text || isChannelKey(to)) return false
    const id = newId()
    const message: StoredChatMessage = { id, from: owner, to, fromName: ownName, text, sentAt: new Date().toISOString() }
    // THERE IS NO COW LEVEL (server/utils/cowLevel), in any chat, from anywhere but a table.
    if (COW_LEVEL_WORDS.test(text) && !window.location.pathname.startsWith('/play/table') && !isUnlockFound('cowking')) enterCowLevel()
    if (to === FBLTHP.key) {
      const player = owner
      update(to, list => [...list, message])
      setTimeout(() => {
        if (owner !== player) return
        fblthpSays(fblthpReply(chat.conversations.value[to]?.findLast(entry => entry.from === to)?.text))
      }, FBLTHP_REPLY_MS)
      return true
    }
    if (to === DEADPOOL.key) {
      update(to, list => [...list, message])
      if (!deadpoolHere) return true
      const player = owner
      const answers = (chat.conversations.value[to] ?? []).filter(entry => entry.from === player).length
      const reply = answers === 1 ? DEADPOOL_APP
        : answers === 2 ? deadpoolCommentary(standings.value, games.value.length, ownName, displayName)
        : answers === 3 ? DEADPOOL_DONE : ''
      if (!reply) return true
      setTimeout(() => {
        if (owner !== player || !deadpoolHere) return
        partnerSays(DEADPOOL, reply)
        // He does it himself (components/UI/DeadpoolTerminal).
        if (answers === 3) setTimeout(() => (deadpoolTerminal.value = true), 1200)
      }, DEADPOOL_REPLY_MS)
      return true
    }
    // Nobody answers the Narrator (the chat window has no field for him).
    if (to === NARRATOR.key) return true
    // THE QUIET PLACE (composables/unlocks/useQuiet): the answer it waited for never reaches the real player.
    if (quietPartnerKey.value && to === quietPartnerKey.value) {
      update(to, list => [...list, { ...message, ghost: true }])
      quietHeard()
      return true
    }
    // Vlad answers something that fits anything (composables/unlocks/useVlad).
    if (to === VLAD.key) {
      update(to, list => [...list, message])
      vladHeard()
      return true
    }
    if (to === SAMARA.key) {
      // She has said all she had to say.
      update(to, list => [...list, message])
      return true
    }
    if (to === TOM.key) {
      const player = owner
      update(to, list => [...list, message])
      setTimeout(() => {
        if (owner !== player) return
        const tom = tomState()
        if (tom === 'friend') tomSays(tomReply(chat.conversations.value[to]?.findLast(entry => entry.from === to)?.text))
        else if (tom === 'host') tomAsksForFriendship()
        else tomSays(TOM_GONE)
      }, TOM_REPLY_MS)
      return true
    }
    update(to, list => [...list, { ...message, state: 'sending' }])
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

  /** For answers to commands: writes notes into the chat that is active now (or `to`), for you alone. */
  function noteWriter(to = active.value) {
    const player = owner
    return (note: ChatNote) => {
      // Someone else signed in meanwhile: it is not theirs.
      if (!player || !to || owner !== player) return
      // It takes the place of an older answer, which is out of date now.
      update(to, list => [...list.filter(message => message.note?.command !== note.command), {
        id: `note-${Date.now().toString(36)}-${note.command}`, from: player, to, fromName: ownName, text: note.title, sentAt: new Date().toISOString(), note,
      }])
    }
  }

  /** Changes a note of the active chat (or of the one with `key`), e.g. once something in it was decided. */
  function changeNote(id: string, change: (note: ChatNote) => ChatNote, key = active.value) {
    update(key, list => list.map(message => (message.id === id && message.note ? { ...message, note: change(message.note) } : message)))
  }

  return { conversations, tabs, active, activeTab, open, unread, messages, focusRequests, pinnedFocus, channel, openChat, cycle, close, reopen, send, noteWriter, changeNote }
}
