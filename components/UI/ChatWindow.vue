<template>
  <!-- Chat with other players (useChat). Under the missives and every game popup. Dragged by its head. -->
  <aside v-if="open && activeTab" v-draggable-panel.inside="place" class="chat" :class="{ 'chat--lifted': notifications.length && missivesCollapsed }" :aria-label="`Chat with ${shownName}`">
    <header class="chat__head" @dragstart.prevent>
      <button v-if="tabs.length > 1" type="button" class="chat__nav" aria-label="Previous chat" title="Previous chat" @click="cycle(-1)">‹</button>
      <PlayersPlayerPortrait :name="name" :size="34" :muted="presence === 'offline'" alt="" />
      <div class="chat__who">
        <strong class="chat__name">{{ shownName }}</strong>
        <small class="chat__presence" :class="`chat__presence--${presence}`">{{ PRESENCE_LABELS[presence] }}</small>
      </div>
      <span v-if="tabs.length > 1" class="chat__position">
        <span v-if="waiting" class="chat__waiting" :title="`${waiting} unread in other chats`" :aria-label="`${waiting} unread in other chats`">{{ waiting }}</span>
        {{ position }}/{{ tabs.length }}
      </span>
      <button v-if="tabs.length > 1" type="button" class="chat__nav" aria-label="Next chat" title="Next chat" @click="cycle(1)">›</button>
      <button type="button" class="chat__close" aria-label="Close chat" title="Close" @click="close">×</button>
    </header>

    <div ref="list" class="chat__messages" role="log" tabindex="0" :aria-label="`Messages with ${shownName}`" @scroll.passive="onScroll">
      <p v-if="!messages.length" class="chat__empty">No messages yet. They are kept in this browser only.<br><br>Type @ for the commands: offer a trade, open a game, see what you still have to do …<br><br><button type="button" class="chat__help" @click="run('@help')">@help</button></p>
      <template v-for="(message, index) in messages" :key="message.id">
        <p v-if="startsDay(index)" class="chat__day">{{ dayOf(message) }}</p>
        <UIChatNote
          v-if="message.note"
          :id="noteElementId(message.note.command)"
          :note="message.note"
          :written-at="message.sentAt"
          @insert="writeCommand"
          @card="addCard"
          @decided="(decision, done) => markDecided(message.id, decision, done)"
        />
        <div v-else class="chat__message" :class="{ 'chat__message--own': message.from !== active, 'chat__message--trade': message.trade || message.deck || message.reminders || message.friend }">
          <UIChatFriendRequest v-if="message.friend" :message="message" />
          <UIChatTrade v-else-if="message.trade" :message="message" :own="message.from !== active" :other-name="shownName" />
          <UIChatOffer v-else-if="message.deck || message.reminders" :message="message" :own="message.from !== active" :other-name="shownName" />
          <p v-else-if="message.tape" class="chat__text"><UIChatTape :text="message.text" /></p>
          <p v-else class="chat__text"><GamesGameCommentText :text="message.text" /></p>
          <p class="chat__meta">
            <span v-if="message.state && message.state !== 'sending'" class="chat__failed">{{ failureText(message.state) }}</span>
            <span v-else-if="message.state">Sending…</span>
            <time :datetime="message.sentAt">{{ timeFormat.format(new Date(message.sentAt)) }}</time>
          </p>
        </div>
      </template>
    </div>

    <p v-if="commandError" class="chat__error" role="alert">{{ commandError }}</p>
    <form class="chat__form" @submit.prevent="submit">
      <UIChatField ref="field" v-model="draft" :other="name" :other-name="shownName" @submit="submit" />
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
import { withQuickTradeCard, startsQuickTrade } from '~/utils/quickTrade'
import type { StoredChatMessage } from '~/composables/useChat'
import { isUnlockFound } from '~/composables/useUnlocks'

// The name its dragged position is remembered under: the play table keeps one of its own.
withDefaults(defineProps<{ place?: string }>(), { place: 'chat' })

const { tabs, active, activeTab, open, unread, messages, focusRequests, cycle, close, reopen, send, changeNote } = useChat()
const { displayName } = usePlayerNames()
const { presenceOf, isAlone } = usePlayerPresence()
const { standings } = useLeagueState()
const { notifications } = useRealtimeNotifications()
const missivesCollapsed = useState('missives:collapsed', () => false)

const list = ref<HTMLElement | null>(null)
const field = ref<{ focus: (caret?: number) => void } | null>(null)

// The league's spelling of the name, which portraits go by.
const name = computed(() => standings.value.find(player => normalizeDeckIdentityKey(player.name) === active.value)?.name ?? activeTab.value?.name ?? '')
const shownName = computed(() => displayName(name.value))
const { tom } = useUnlocks()
// Fblthp is always there; Tom while he waits for the player tonight, or as their friend.
const presence = computed(() => {
  if (active.value === FBLTHP.key || active.value === SAMARA.key || active.value === DEADPOOL.key) return 'online'
  if (active.value === TOM.key) return tom.value ? 'online' : 'offline'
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
  get: () => drafts.value[active.value] ?? '',
  set: (value: string) => { drafts.value[active.value] = value },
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
  const command = parseChatCommand(draft.value)
  return command ? SEND_LABELS[command.name] ?? 'Show' : 'Send'
})
/** Why the command in the text field did not go through. */
const commandError = ref('')
watch([draft, active], () => { commandError.value = '' })

const noteElementId = (command: string) => `chat-note-${command}`

const SUDO = /^\s*@sudo\b/i

/** Runs `text` when it is a command, or looks like one; false for a message. */
function run(text: string) {
  // YOU HAVE NO POWER HERE (server/api/unlocks/theoden.post.ts): "@sudo" is no command and never sent.
  if (SUDO.test(text)) {
    commandError.value = 'You have no power here.'
    if (!isUnlockFound('theoden')) void $fetch('/api/unlocks/theoden', { method: 'POST' }).catch(() => undefined)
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
  const to = active.value
  busy.value = true
  const { done, error } = await runChatCommand(command, text, name.value)
  busy.value = false
  // Unless something else was typed, or another chat opened, meanwhile.
  if (done && drafts.value[to] === text) drafts.value[to] = ''
  if (active.value !== to) return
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
watch([open, active], () => {
  if (open.value) void refreshQuickTrades(messages.value)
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
  }))
}

function submit() {
  if (busy.value || run(draft.value)) return
  if (!send(draft.value)) return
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

watch([open, active], () => {
  following = true
  scrollToEnd()
}, { flush: 'post' })
watch(messages, () => following && scrollToEnd(), { flush: 'post' })
watch(focusRequests, () => field.value?.focus(), { flush: 'post' })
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

onMounted(() => {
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
