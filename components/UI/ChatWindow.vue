<template>
  <!-- Chat with other players (useChat). Under the missives and every game popup. Dragged by its head.
       With a chatKey, one chat in a window of its own (the play table's, dragged out of the chat window).
       A channel (the play table's public chat) shows who wrote each message, and its page's #channel
       slot under its head. -->
  <aside
    v-if="shown" ref="panel" v-draggable-panel.inside="place" class="chat"
    :class="{ 'chat--lifted': !chatKey && notifications.length && missivesCollapsed, 'chat--pinned': chatKey }" :aria-label="`Chat with ${shownName}`"
  >
    <header class="chat__head" @dragstart.prevent>
      <button v-if="cycles" type="button" class="chat__nav" aria-label="Previous chat" title="Previous chat" @click="cycle(-1)">‹</button>
      <span class="chat__portrait" :class="{ 'chat__pull': pullable }" :title="pullTitle" @pointerdown="pull">
        <span v-if="channel" class="chat__channel-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6">
            <circle cx="9" cy="8" r="3.2" /><path d="M3 19c0-3.3 2.7-5.6 6-5.6s6 2.3 6 5.6" />
            <circle cx="17" cy="9" r="2.6" /><path d="M16.2 13.6c2.8-.2 4.8 1.9 4.8 4.9" />
          </svg>
        </span>
        <!-- The Narrator (THE STANLEY PARABLE) has no face. -->
        <span v-else-if="key === NARRATOR.key" class="chat__faceless" aria-hidden="true" />
        <PlayersPlayerPortrait v-else :name="name" :size="34" :muted="presence === 'offline'" alt="" />
      </span>
      <div class="chat__who">
        <!-- LET THE RIGHT ONE IN (composables/useVlad): his name leads to his profile, like a player's would. -->
        <NuxtLink v-if="key === VLAD.key && vladHere" :to="VLAD_PATH" class="chat__name chat__name--link">{{ shownName }}</NuxtLink>
        <strong v-else class="chat__name" :class="{ 'chat__pull': pullable }" :title="pullTitle" @pointerdown="pull">{{ shownName }}</strong>
        <small v-if="channel" class="chat__presence">{{ channel.about.value }}</small>
        <small v-else class="chat__presence" :class="`chat__presence--${presence}`">{{ PRESENCE_LABELS[presence] }}</small>
      </div>
      <span v-if="cycles" class="chat__position">
        <span v-if="waiting" class="chat__waiting" :title="`${waiting} unread in other chats`" :aria-label="`${waiting} unread in other chats`">{{ waiting }}</span>
        {{ position }}/{{ tabs.length }}
      </span>
      <button v-if="cycles" type="button" class="chat__nav" aria-label="Next chat" title="Next chat" @click="cycle(1)">›</button>
      <slot name="tools" />
      <button type="button" class="chat__close" :aria-label="chatKey ? 'Close this chat window' : 'Close chat'" title="Close" @click="closeWindow">×</button>
    </header>
    <slot v-if="channel" name="channel" />

    <div ref="list" class="chat__messages" role="log" tabindex="0" :aria-label="`Messages with ${shownName}`" @scroll.passive="onScroll">
      <p v-if="!messages.length && channel" class="chat__empty">Nobody has written yet.<br><br>Everyone at the table reads this chat. It is not kept: it is gone once the table closes.</p>
      <p v-else-if="!messages.length" class="chat__empty">No messages yet. They are kept in this browser only.<br><br>Type @ for the commands: offer a trade, open a game, see what you still have to do …<br><br><button type="button" class="chat__help" @click="run('@help')">@help</button></p>
      <template v-for="(message, index) in messages" :key="message.id">
        <p v-if="startsDay(index)" class="chat__day">{{ dayOf(message) }}</p>
        <p v-if="message.system" class="chat__system">{{ displayName(message.fromName) }} {{ message.text }}</p>
        <UIChatNote
          v-else-if="message.note"
          :id="noteElementId(message.note.command)"
          :note="message.note"
          :written-at="message.sentAt"
          @insert="writeCommand"
          @card="addCard"
          @decided="(decision, done) => markDecided(message.id, decision, done)"
        />
        <div v-else class="chat__message" :class="{ 'chat__message--own': isOwn(message), 'chat__message--trade': message.trade || message.deck || message.reminders || message.friend }">
          <UIChatFriendRequest v-if="message.friend" :message="message" />
          <UIChatTrade v-else-if="message.trade" :message="message" :own="isOwn(message)" :other-name="shownName" />
          <UIChatOffer v-else-if="message.deck || message.reminders" :message="message" :own="isOwn(message)" :other-name="shownName" />
          <p v-else-if="message.tape" class="chat__text"><UIChatTape :text="message.text" /></p>
          <p v-else-if="message.door" class="chat__text"><UIChatDoor :text="message.text" /></p>
          <p v-else-if="message.yellow" class="chat__text chat__text--yellow"><GamesGameCommentText :text="message.text" /></p>
          <p v-else class="chat__text"><GamesGameCommentText :text="message.text" /></p>
          <p class="chat__meta">
            <span v-if="message.state && message.state !== 'sending'" class="chat__failed">{{ failureText(message.state) }}</span>
            <span v-else-if="message.state">Sending…</span>
            <span v-if="channel && !isOwn(message)" class="chat__from">{{ displayName(message.fromName) }}<template v-if="message.spectator"> · watching</template></span>
            <time :datetime="message.sentAt">{{ timeFormat.format(new Date(message.sentAt)) }}</time>
          </p>
        </div>
      </template>
    </div>

    <p v-if="commandError" class="chat__error" role="alert">{{ commandError }}</p>
    <p v-if="channel?.writable.value" class="chat__closed">{{ channel.writable.value }}</p>
    <p v-else-if="key === NARRATOR.key" class="chat__closed">The Narrator does not take questions.</p>
    <form v-else class="chat__form" @submit.prevent="submit">
      <UIChatField ref="field" v-model="draft" :other="channel ? '' : name" :other-name="channel ? 'the table' : shownName" :plain="Boolean(channel)" @submit="submit" />
      <button type="submit" class="chat__send" :disabled="!draft.trim() || busy">{{ sendLabel }}</button>
    </form>
  </aside>
</template>

<script setup lang="ts">
import { vDraggablePanel } from '~/composables/useDraggablePanel'
import { mistypedCommand, parseChatCommand, unavailableCommand } from '~/utils/chatCommands'
import type { NoteDecision } from '~/utils/chatNotes'
import { splitCardReferences } from '~/utils/cardpool'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import { FBLTHP } from '~/utils/fblthp'
import { TOM } from '~/utils/tom'
import { SAMARA } from '~/utils/samara'
import { DEADPOOL } from '~/utils/deadpool'
import { NARRATOR } from '~/utils/stanley'
import { INVITE_VLAD, VLAD, VLAD_PATH } from '~/utils/vlad'
import { letVladIn, vladHere } from '~/composables/useVlad'
import { withQuickTradeCard, startsQuickTrade } from '~/utils/quickTrade'
import { isChannelKey, laughWithFblthp, type ChannelMessage, type StoredChatMessage } from '~/composables/useChat'
import { isUnlockFound } from '~/composables/useUnlocks'

// place: the name its dragged position is remembered under: the play table keeps one of its own.
// chatKey (and chatName, as the tab had it): the one chat this window shows, not the chat window's.
// pullable: the chat's portrait and name can be dragged out (pull): the play table then shows it
// in a window of its own.
const props = withDefaults(defineProps<{ place?: string, chatKey?: string, chatName?: string, pullable?: boolean }>(), { place: 'chat' })
const emit = defineEmits<{ close: [], pull: [event: PointerEvent] }>()

const { conversations, tabs, active, activeTab, open, unread, focusRequests, pinnedFocus, channel: openChannel, cycle, close, reopen, send, changeNote } = useChat()
/** The chat shown. */
const key = computed(() => props.chatKey ?? active.value)
/** The channel shown, if it is one (the play table's public chat). */
const channel = computed(() => (openChannel.value?.key === key.value ? openChannel.value : null))
const messages = computed<ChannelMessage[]>(() => channel.value?.messages.value ?? conversations.value[key.value] ?? [])
// A channel's tab (restored, or in a window of its own) waits for its page to open it.
const shown = computed(() => Boolean((props.chatKey ? key.value : open.value && activeTab.value) && (channel.value || !isChannelKey(key.value))))
/** Written here: in a chat with one player, anything not from them. */
const isOwn = (message: ChannelMessage) => (channel.value ? message.from === channel.value.self.value : message.from !== key.value)
const cycles = computed(() => !props.chatKey && tabs.value.length > 1)
const closeWindow = () => (props.chatKey ? emit('close') : close())
/** The window itself, for the play table to place and lock it. */
const panel = ref<HTMLElement | null>(null)
defineExpose({ panel })

const pullTitle = computed(() => (props.pullable ? `Drag out to keep the chat with ${shownName.value} in a window of its own` : undefined))
function pull(event: PointerEvent) {
  if (!props.pullable || event.button !== 0) return
  // Not a drag of the whole window.
  event.preventDefault()
  event.stopPropagation()
  emit('pull', event)
}
const { displayName } = usePlayerNames()
const { presenceOf, isAlone } = usePlayerPresence()
const { standings } = useLeagueState()
const { notifications } = useRealtimeNotifications()
const missivesCollapsed = useState('missives:collapsed', () => false)

const list = ref<HTMLElement | null>(null)
const field = ref<{ focus: (caret?: number) => void } | null>(null)

// The league's spelling of the name, which portraits go by.
const name = computed(() => standings.value.find(player => normalizeDeckIdentityKey(player.name) === key.value)?.name ?? (props.chatKey ? props.chatName : activeTab.value?.name) ?? '')
const shownName = computed(() => channel.value?.name ?? displayName(name.value))
const { tom } = useUnlocks()
// Fblthp is always there; Tom while he waits for the player tonight, or as their friend.
const presence = computed(() => {
  if (key.value === FBLTHP.key || key.value === SAMARA.key || key.value === DEADPOOL.key || key.value === NARRATOR.key || key.value === VLAD.key) return 'online'
  if (key.value === TOM.key) return tom.value ? 'online' : 'offline'
  return presenceOf(name.value)
})
const position = computed(() => tabs.value.findIndex(tab => tab.key === active.value) + 1)
const waiting = computed(() => Object.values(unread.value).reduce((sum, count) => sum + count, 0))

const timeFormat = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' })
const dayFormat = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
const dayOf = (message: StoredChatMessage) => dayFormat.format(new Date(message.sentAt))

/** The first message, or the first one of a new day: its date is shown above it. */
function startsDay(index: number) {
  const previous = messages.value[index - 1]
  return !previous || dayOf(previous) !== dayOf(messages.value[index]!)
}

function failureText(state: NonNullable<StoredChatMessage['state']>) {
  if (state === 'offline') return `Not delivered: ${shownName.value} is offline`
  if (state === 'busy') return 'Not delivered: too many messages at once'
  return 'Not delivered: no connection'
}

// [Cards] in the messages: looked up right away, so the picture is there once someone points at one.
const { preloadCommanderImages } = useImageCache()
watch(messages, (list) => {
  const cards = list.flatMap(message => (message.trade
    ? [...message.trade.gives.cards, ...message.trade.gets.cards]
    : splitCardReferences(message.text).flatMap(part => part.card ?? [])))
  if (cards.length) void preloadCommanderImages(cards, ['normal'])
}, { immediate: true })

// Every chat keeps its own unsent text.
const drafts = ref<Record<string, string>>({})
const draft = computed({
  get: () => drafts.value[key.value] ?? '',
  set: (value: string) => { drafts.value[key.value] = value },
})

// ── Commands (utils/chatCommands): "@tasks", "@trade: [card] vs. [card]" … ──

const { user, isAdmin } = useAuth()
const { runChatCommand } = useChatCommands()
const tablePod = useTablePod()
const { refreshQuickTrades } = useQuickTrade()
const { taggable } = useQuickGame()
const { ensureRoster } = useGameComments()
// So that "@Franz" is told apart from a command that does not exist.
watch(() => draft.value.trimStart().startsWith('@'), at => at && void ensureRoster(), { immediate: true })

/** A command is on its way. */
const busy = ref(false)
const SEND_LABELS: Partial<Record<string, string>> = { 'resolve-wants': 'Find', trade: 'Offer', game: 'Play', deck: 'Share', want: 'Add', remind: 'Remind', ticket: 'File', date: 'Propose', announce: 'Announce' }
const sendLabel = computed(() => {
  const command = channel.value ? null : parseChatCommand(draft.value)
  return command ? SEND_LABELS[command.name] ?? 'Show' : 'Send'
})
/** Why the command in the text field did not go through. */
const commandError = ref('')
watch([draft, key], () => { commandError.value = '' })

const noteElementId = (command: string) => `chat-note-${command}`

const SUDO = /^\s*@sudo\b/i
// THE KILLING JOKE (composables/useChat laughWithFblthp): no commands, only in Fblthp's chat.
const LAUGH = /^\s*@(lol|rofl)\s*$/i

/** Runs `text` when it is a command, or looks like one; false for a message. */
function run(text: string) {
  // YOU HAVE NO POWER HERE (server/api/unlocks/theoden.post.ts): "@sudo" is no command and never sent.
  if (SUDO.test(text)) {
    commandError.value = 'You have no power here.'
    if (!isUnlockFound('theoden')) void $fetch('/api/unlocks/theoden', { method: 'POST' }).catch(() => undefined)
    return true
  }
  // LET THE RIGHT ONE IN (composables/useVlad): no command of the app, only his way in. In any chat while he is there.
  if (vladHere.value && INVITE_VLAD.test(text)) {
    draft.value = ''
    letVladIn()
    return true
  }
  const laugh = key.value === FBLTHP.key ? LAUGH.exec(text) : null
  if (laugh) {
    laughWithFblthp(laugh[1]!.toLowerCase() as 'lol' | 'rofl', text.trim())
    draft.value = ''
    following = true
    return true
  }
  const command = parseChatCommand(text)
  if (!command) {
    commandError.value = mistypedCommand(text, taggable.value, isAdmin.value)
    return Boolean(commandError.value)
  }
  const unavailable = unavailableCommand(command.name, isAdmin.value, Boolean(tablePod.value))
  if (unavailable) {
    commandError.value = unavailable
    return true
  }
  void runInChat(command, text)
  return true
}

async function runInChat(command: NonNullable<ReturnType<typeof parseChatCommand>>, text: string) {
  const to = key.value
  busy.value = true
  const { done, error } = await runChatCommand(command, text, name.value, to)
  busy.value = false
  // Unless something else was typed, or another chat opened, meanwhile.
  if (done && drafts.value[to] === text) drafts.value[to] = ''
  if (key.value !== to) return
  commandError.value = error ?? ''
  if (!done) return
  await nextTick()
  scrollToEnd()
  // A long answer is read from its top.
  const el = list.value
  const note = document.getElementById(noteElementId(command.name))
  if (el && note && el.contains(note)) el.scrollTop += note.getBoundingClientRect().top - el.getBoundingClientRect().top - 12
  if (command.name !== 'game') field.value?.focus()
}

// An offer may have been answered while this browser was not connected.
watch([shown, key], () => {
  if (shown.value && !channel.value) void refreshQuickTrades(messages.value)
}, { immediate: true })

/** Puts a text into the field from a note, unless that would lose what is being written. */
function write(text: string, caret = text.length, over = !draft.value.trim()) {
  if (!over) {
    commandError.value = 'Send or clear what you are writing first'
    return
  }
  draft.value = text
  void nextTick(() => field.value?.focus(caret))
}
const writeCommand = (text: string) => write(text)

/** From @wants and @need: into the quick trade being written, or a new one. */
function addCard(card: string, side: 'gives' | 'gets') {
  const trade = withQuickTradeCard(draft.value, card, side)
  write(trade.text, trade.caret, !draft.value.trim() || startsQuickTrade(draft.value))
}

/** Several cards decided at once settle their single entries too. */
function markDecided(id: string, decision: NoteDecision, done: string) {
  const covers = (other: NoteDecision | undefined) => Boolean(other && (decision.kind === 'cards' && other.kind === 'cards'
    ? other.cards.every(card => decision.cards.includes(card))
    : other.kind === decision.kind && 'id' in other && 'id' in decision && other.id === decision.id))
  changeNote(id, note => ({
    ...note,
    groups: note.groups.map(group => ({
      ...group,
      entries: group.entries.map(entry => (!entry.done && covers(entry.decide) ? { ...entry, done } : entry)),
    })),
  }), key.value)
}

function submit() {
  // A channel sends as it is: no commands.
  if (channel.value) {
    const error = channel.value.send(draft.value)
    commandError.value = error
    if (error) return
    draft.value = ''
    following = true
    field.value?.focus()
    return
  }
  if (busy.value || run(draft.value)) return
  if (!send(draft.value, key.value)) return
  draft.value = ''
  following = true
  field.value?.focus()
}

// ── Scrolling: follow the newest message, unless the player scrolled up to read ──

let following = true

function onScroll() {
  const el = list.value
  if (el) following = el.scrollHeight - el.scrollTop - el.clientHeight < 40
}

function scrollToEnd() {
  if (list.value) list.value.scrollTop = list.value.scrollHeight
}

watch([shown, key], () => {
  following = true
  scrollToEnd()
}, { flush: 'post' })
watch(messages, () => following && scrollToEnd(), { flush: 'post' })
watch(focusRequests, () => !props.chatKey && field.value?.focus(), { flush: 'post' })
watch(pinnedFocus, request => request && request.key === props.chatKey && field.value?.focus(), { flush: 'post' })
onMounted(scrollToEnd)

// ── Enter opens the window, unless it does something else where it is pressed ──

/** The control clicked last. It keeps the focus, but Enter is not meant to click it once more. */
let clicked: Element | null = null

function onPointerdown(event: PointerEvent) {
  clicked = event.target instanceof Element ? event.target.closest('a, button, summary') : null
}

function usesEnter(target: EventTarget | null) {
  if (document.querySelector('[aria-modal="true"]')) return true
  if (!(target instanceof Element)) return false
  if (target.closest('[role="dialog"], [role="alertdialog"], [role="menu"]')) return true
  const control = target.closest('a, button, summary, input, textarea, select, audio, video, [contenteditable], [role="button"]')
  return Boolean(control) && control !== clicked
}

function onWindowKeydown(event: KeyboardEvent) {
  if (event.key !== 'Enter' || event.defaultPrevented || event.repeat || event.isComposing) return
  if (event.shiftKey || event.ctrlKey || event.altKey || event.metaKey || usesEnter(event.target)) return
  // Neither clicks the focused control nor starts a new line in the text field.
  const alone = isAlone()
  if (reopen(displayName(user.value), alone)) event.preventDefault()
}

// Only the chat window: a window of its own does not open it a second time.
onMounted(() => {
  if (props.chatKey) return
  window.addEventListener('pointerdown', onPointerdown, true)
  window.addEventListener('keydown', onWindowKeydown)
})
onBeforeUnmount(() => {
  window.removeEventListener('pointerdown', onPointerdown, true)
  window.removeEventListener('keydown', onWindowKeydown)
})
</script>

<style lang="scss" scoped>
$online-color: #8fbf73;

// Framed like the Missives panel (UINotifications), but on dark frosted glass.
.chat {
  position: fixed;
  right: 4rem; // beside the players widget's rail
  bottom: $spacing-4;
  // Below the players widget (38), the menus, the missives and the play table's floating panels (30).
  z-index: 29;
  display: flex;
  flex-direction: column;
  width: min(21rem, calc(100vw - 2rem));
  height: min(26rem, calc(100vh - 7rem));
  border: 1px solid rgba($color-accent, 0.05);
  background:
    radial-gradient(120% 60% at 50% 0%, rgba($color-accent, 0.04), transparent 65%),
    linear-gradient(180deg, rgba(8, 7, 6, 0.74), rgba(3, 3, 3, 0.82));
  backdrop-filter: blur(16px) saturate(1.2);
  -webkit-backdrop-filter: blur(16px) saturate(1.2);
  box-shadow: 0 1.2rem 3rem rgba(0, 0, 0, 0.7);
  color: $color-text;

  // Collapsed missives are a bar in the same corner: the text field stays above it.
  &--lifted {
    bottom: 5.25rem;
    height: min(26rem, calc(100vh - 11.25rem));
  }

  // One chat in a window of its own: smaller, with a dashed edge, like a temporary game log.
  &--pinned {
    width: min(18rem, calc(100vw - 2rem));
    height: min(20rem, calc(100vh - 7rem));
    border: 1px dashed rgba($color-accent, 0.3);
  }
}

.chat__portrait {
  display: flex;
  flex: none;
}

// A channel's picture: everyone at the table.
.chat__channel-icon {
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  border: 1px solid rgba($color-accent, 0.35);
  border-radius: 50%;
  background: rgba($color-accent, 0.08);
  color: $color-accent-light;
}

// Who wrote it, in a channel.
.chat__from {
  color: $color-accent;
  font-weight: $font-weight-semibold;
}

// A notice in a channel (who let spectators write), across the chat.
.chat__system {
  flex: none;
  color: $color-text-muted;
  font-size: 0.7rem;
  font-style: italic;
  text-align: center;
}

// In place of the text field when you may not write.
.chat__name--link {
  color: inherit;
  text-decoration: none;

  &:hover,
  &:focus-visible {
    text-decoration: underline;
  }
}

.chat__text--yellow {
  color: #f5d90a;
  font-weight: 700;
}

.chat__faceless {
  display: block;
  width: 34px;
  height: 34px;
}

.chat__closed {
  flex: none;
  padding: $spacing-3;
  border-top: 1px solid $border-color;
  color: $color-text-muted;
  font-size: $font-size-xs;
  text-align: center;
}

// Dragged out of the chat window, not with it.
.chat__pull {
  cursor: grab;
}

.chat__head {
  display: flex;
  flex: none;
  align-items: center;
  gap: $spacing-2;
  padding: $spacing-2 $spacing-3;
  border-bottom: 1px solid $border-color;
  cursor: move;
  user-select: none;
  touch-action: none; // a finger drags the window, not the page
}

.chat__who {
  flex: 1;
  min-width: 0;
  line-height: 1.25;
}

.chat__name {
  display: block;
  width: fit-content;
  max-width: 100%;
  overflow: hidden;
  color: $color-text;
  text-overflow: ellipsis;
  white-space: nowrap;
  @include ui-label(0.78rem);
}

.chat__presence {
  font-size: 0.68rem;
  color: $color-text-muted;

  &--online { color: $online-color; }
  &--playing { color: $color-primary-light; }
  &--away { color: $color-warning; }
}

.chat__position {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: 6px;
  color: $color-text-muted;
  font-size: $font-size-xs;
}

.chat__waiting {
  min-width: 18px;
  padding: 0 5px;
  background: $color-primary;
  color: #fff;
  font-weight: $font-weight-bold;
  text-align: center;
}

.chat__nav,
.chat__close {
  flex: none;
  width: 26px;
  height: 26px;
  padding: 0;
  border: 1px solid transparent;
  background: none;
  color: $color-accent;
  font-size: 1.2rem;
  line-height: 1;
  cursor: pointer;

  &:hover,
  &:focus-visible {
    border-color: rgba($color-accent, 0.45);
    color: $color-accent-light;
  }
}

.chat__close {
  color: $color-text-muted;
}

.chat__messages {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: $spacing-2;
  min-height: 0;
  padding: $spacing-3;
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  scrollbar-color: rgba($color-accent, 0.3) transparent;
}

.chat__help {
  padding: 4px 12px;
  @include button-minor(0.68rem);
}

.chat__empty {
  margin: auto;
  color: $color-text-muted;
  font-size: $font-size-sm;
  text-align: center;
}

// The date, between two lines across the whole chat.
.chat__day {
  display: flex;
  flex: none;
  align-items: center;
  gap: $spacing-2;
  color: $color-text-muted;
  font-size: 0.68rem;
  white-space: nowrap;

  &::before,
  &::after {
    content: '';
    flex: 1;
    height: 1px;
    background: $border-color;
  }
}

.chat__message {
  align-self: flex-start;
  max-width: 85%;

  &--own {
    align-self: flex-end;
  }

  &--trade {
    width: 92%;
    max-width: none;
  }
}

.chat__text {
  padding: 6px 10px;
  border: 1px solid $border-color;
  background: rgba(255, 255, 255, 0.04);
  font-size: $font-size-sm;
  line-height: 1.4;
  overflow-wrap: anywhere;
  white-space: pre-wrap;

  .chat__message--own & {
    border-color: rgba($color-accent, 0.28);
    background: rgba($color-accent, 0.1);
  }
}

.chat__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 0 6px;
  margin-top: 2px;
  color: $color-text-muted;
  font-size: 0.68rem;

  .chat__message--own & {
    justify-content: flex-end;
  }
}

.chat__failed {
  color: #e0605a;
}

.chat__error {
  flex: none;
  padding: $spacing-2 $spacing-3 0;
  color: #e0605a;
  font-size: $font-size-xs;
}

.chat__form {
  display: flex;
  flex: none;
  align-items: stretch;
  gap: $spacing-2;
  padding: $spacing-3;
  border-top: 1px solid $border-color;
}

.chat__send {
  padding: 0 $spacing-3;
  @include button-major(0.66rem, 0.12em);
}

// No players widget here.
@media (max-width: $breakpoint-lg) {
  .chat {
    right: $spacing-4;
  }
}
</style>
