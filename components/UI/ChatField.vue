<template>
  <!-- The chat's text field. An @ at its start offers the commands. In a quick trade ("@trade: …") its
       [brackets] offer the cards of the player's own cardpool, and after "vs." those of the other
       player's; "@deck: [" offers the player's decks, "@want: [" the cards they can put on their
       wantlist and "@ticket: [" the types of ticket.
       In a quick game ("@game: …") its @ offers the players who are online. -->
  <div class="chat-field">
    <div v-if="open || note" class="chat-field__menu">
      <p class="chat-field__side">{{ sideLabel }}</p>
      <ul v-if="open" :id="listId" class="chat-field__options" role="listbox" :aria-label="sideLabel">
        <li
          v-for="(option, index) in options"
          :id="`${listId}-${index}`"
          :key="option.value"
          role="option"
          class="chat-field__option"
          :class="{ 'chat-field__option--active': index === highlighted }"
          :aria-selected="index === highlighted"
          @mousedown.prevent="pick(option)"
          @mousemove="highlighted = index"
        >
          <IconsLPointIcon v-if="option.points" :size="13" />{{ option.label }}
          <small v-if="option.hint" class="chat-field__hint">{{ option.hint }}</small>
        </li>
      </ul>
      <p v-else class="chat-field__note" role="status">{{ note }}</p>
    </div>
    <textarea
      ref="field"
      class="chat-field__input"
      rows="2"
      :value="modelValue"
      :maxlength="MAX_CHAT_LENGTH"
      :placeholder="`Write to ${otherName}`"
      :aria-label="`Message to ${otherName}`"
      role="combobox"
      aria-autocomplete="list"
      :aria-expanded="open"
      :aria-controls="open ? listId : undefined"
      :aria-activedescendant="open ? `${listId}-${highlighted}` : undefined"
      @input="onInput"
      @click="readToken"
      @keyup="onKeyup"
      @keydown="onKeydown"
      @blur="token = null"
    />
  </div>
</template>

<script setup lang="ts">
import { deckDisplayName, isTradableCard, type CardpoolResponse } from '~/utils/cardpool'
import { MAX_CHAT_LENGTH } from '~/utils/chat'
import { chatCommands, commandBracketToken, commandInsert, commandToken } from '~/utils/chatCommands'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import { parseQuickGame, quickGameToken, startsQuickGame } from '~/utils/quickGame'
import { cardSuggestions, isQuickTradePoints, quickTradeSuggestions, quickTradeToken, startsQuickTrade, type QuickTradeToken } from '~/utils/quickTrade'
import { TICKET_CATEGORIES, TICKET_CATEGORY_LABELS } from '~/utils/tickets'
import type { WantableCards } from '~/utils/wantlist'

const props = defineProps<{
  modelValue: string
  /** Internal name of the other player. */
  other: string
  /** Their display name. */
  otherName: string
  /** Text only: the @ offers no commands (a chat many write in, such as the play table's public chat). */
  plain?: boolean
}>()
const emit = defineEmits<{ 'update:modelValue': [value: string], submit: [] }>()

const MAX_OPTIONS = 6

const { user, isAdmin } = useAuth()
const tablePod = useTablePod()
const { cardpoolChange } = useRealtimeNotifications()

const listId = `${useId()}-options`
const field = ref<HTMLTextAreaElement | null>(null)
/** `caret`: where to put it, for a text just written into the field. */
function focus(caret?: number) {
  field.value?.focus()
  if (caret !== undefined) field.value?.setSelectionRange(caret, caret)
  readToken()
}
defineExpose({ focus })

// ── The two cardpools, loaded once a quick trade is being written ────────────

/** Names of the tradable cards; null until loaded. */
const pools = reactive<Record<QuickTradeToken['side'], string[] | null>>({ gives: null, gets: null })
const requests = { gives: 0, gets: 0 }

const trading = computed(() => startsQuickTrade(props.modelValue))
const poolOwner = (side: QuickTradeToken['side']) => (side === 'gives' ? user.value ?? '' : props.other)

async function loadPool(side: QuickTradeToken['side']) {
  const request = ++requests[side]
  const name = poolOwner(side)
  if (!name) return
  const response = await $fetch<CardpoolResponse>(`/api/players/${encodeURIComponent(name)}/cardpool`).catch(() => null)
  if (!response || request !== requests[side]) return
  pools[side] = response.cards
    .filter((card) => !card.unlimited && card.quantity > 0 && isTradableCard(card.name))
    .map((card) => card.name)
}

watch([user, () => props.other, trading], ([name, other], [previousName, previousOther]) => {
  for (const side of ['gives', 'gets'] as const) {
    if (side === 'gives' ? name !== previousName : other !== previousOther) {
      requests[side]++
      pools[side] = null
    }
    if (trading.value && !pools[side]) void loadPool(side)
  }
}, { immediate: true })

// Cards came or went meanwhile (a trade, a Looster …).
watch(() => cardpoolChange.value.seq, () => {
  for (const side of ['gives', 'gets'] as const) {
    if (normalizeDeckIdentityKey(poolOwner(side)) !== cardpoolChange.value.playerKey) continue
    if (trading.value) void loadPool(side)
    else pools[side] = null
  }
})

// ── Suggestions ──────────────────────────────────────────────────────────────

type OtherToken = { query: string, start: number, end: number, side: 'players' | 'commands' | 'deck' | 'want' | 'ticket' }
type Option = { value: string, label: string, hint?: string, points?: boolean }

/** The player's own decks, for "@deck: [": by the commander they are listed under, which tells them apart. */
const decks = ref<Option[] | null>(null)
let decksRequest = 0
const sharing = computed(() => /^\s*@deck\s*:/i.test(props.modelValue))
watch([user, sharing], async ([name, active], [previousName]) => {
  if (name !== previousName) decks.value = null
  if (!active || !name) return
  const request = ++decksRequest
  const response = await $fetch<CardpoolResponse>(`/api/players/${encodeURIComponent(name)}/cardpool`).catch(() => null)
  if (!response || request !== decksRequest) return
  decks.value = (response.decks ?? []).filter((deck) => deck.cards.length).map((deck) => ({
    value: deck.commanderName,
    label: deck.commanderName,
    ...(deckDisplayName(deck) !== deck.commanderName ? { hint: deckDisplayName(deck) } : {}),
  }))
}, { immediate: true })

/** For "@want: [": the cards other players own, and those of the opened sets with the set's name; null until loaded. */
const wantable = shallowRef<Map<string, string> | null>(null)
let wantableRequest = 0
const wantlist = useWantlist()
const wanting = computed(() => /^\s*@want\s*:/i.test(props.modelValue))
watch([user, wanting], async ([name, active], [previousName]) => {
  if (name !== previousName) wantable.value = null
  if (!active || !name) return
  void wantlist.ensure()
  const request = ++wantableRequest
  const response = await $fetch<WantableCards>('/api/wantlist/cards').catch(() => null)
  if (!response || request !== wantableRequest) return
  const cards = new Map(response.sets.flatMap((set) => set.cards.map((card) => [card, set.name] as const)))
  for (const card of response.owned) cards.set(card, '')
  wantable.value = cards
}, { immediate: true })

const { taggable, onlinePlayers } = useQuickGame()
const { ensureRoster } = useGameComments()
// So that a player who is not online is told apart from a name nobody has.
watch(() => startsQuickGame(props.modelValue), (gaming) => gaming && void ensureRoster(), { immediate: true })

/** The open bracket, the @ or the command the caret stands in. */
const token = ref<QuickTradeToken | OtherToken | null>(null)
const highlighted = ref(0)

const options = computed<Option[]>(() => {
  const current = token.value
  if (!current) return []
  if (current.side === 'players') {
    const query = current.query.trim().toLowerCase()
    // Once each: not who is tagged already.
    const tagged = new Set(parseQuickGame(props.modelValue, taggable.value).players)
    return onlinePlayers.value
      .filter((player) => !tagged.has(player.name) && [player.displayName, player.name].some((name) => name.toLowerCase().startsWith(query)))
      .slice(0, MAX_OPTIONS)
      .map((player) => ({ value: player.displayName, label: player.displayName }))
  }
  if (current.side === 'commands') {
    return chatCommands(isAdmin.value, Boolean(tablePod.value))
      .filter((command) => command.name.startsWith(current.query))
      // The one written in full first: "@ticket" before "@tickets".
      .sort((left, right) => Number(right.name === current.query) - Number(left.name === current.query))
      .map((command) => ({ value: commandInsert(command), label: `@${command.name}`, hint: command.hint }))
  }
  if (current.side === 'want') {
    const cards = wantable.value
    if (!cards) return []
    return cardSuggestions(current.query, [...cards.keys()].filter((card) => !wantlist.has(card)), MAX_OPTIONS)
      .map((value) => ({ value, label: value, ...(cards.get(value) ? { hint: cards.get(value) } : {}) }))
  }
  if (current.side === 'deck' || current.side === 'ticket') {
    const query = current.query.trim().toLowerCase()
    const all: Option[] = current.side === 'deck' ? decks.value ?? [] : TICKET_CATEGORIES.map((value) => ({ value, label: value, hint: TICKET_CATEGORY_LABELS[value] }))
    return all.filter((option) => `${option.label} ${option.hint ?? ''}`.toLowerCase().includes(query)).slice(0, MAX_OPTIONS)
  }
  return quickTradeSuggestions(current.query, pools[current.side] ?? [], MAX_OPTIONS)
    .map((value) => (isQuickTradePoints(value) ? { value, label: `${value} L-Points`, points: true } : { value, label: value }))
})
const open = computed(() => options.value.length > 0)
const sideLabel = computed(() => {
  switch (token.value?.side) {
    case 'players': return 'Online players'
    case 'commands': return 'Commands'
    case 'deck': return 'Your decks'
    case 'want': return 'Cards to want'
    case 'ticket': return 'Type of ticket'
  }
  return token.value?.side === 'gets' ? `You get from ${props.otherName}` : 'You give'
})
const note = computed(() => {
  const current = token.value
  if (!current || open.value) return ''
  if (current.side === 'players') return current.query.trim() ? 'Nobody online by that name' : 'Nobody else is online and free'
  if (current.side === 'commands') return ''
  if (current.side === 'ticket') return 'No such type'
  if (current.side === 'deck') return decks.value ? 'No such deck of yours' : 'Loading decks…'
  if (!current.query.trim()) return ''
  if (current.side === 'want') return !wantable.value ? 'Loading cards…' : wantlist.has(current.query) ? 'On your wantlist already' : 'Nobody owns it, and it is in no opened set'
  if (!pools[current.side]) return 'Loading cards…'
  return current.side === 'gives' ? 'Not in your cardpool' : `Not in ${props.otherName}'s cardpool`
})

function readToken() {
  const element = field.value
  let next: typeof token.value = null
  if (element && !props.plain && element.selectionStart === element.selectionEnd) {
    const { value, selectionStart: caret } = element
    const command = commandToken(value, caret)
    const bracket = commandBracketToken(value, caret)
    const player = quickGameToken(value, caret, taggable.value)
    if (command) next = { ...command, side: 'commands' }
    else if (bracket) next = { query: bracket.query, start: bracket.start, end: bracket.end, side: bracket.of }
    else next = player ? { ...player, side: 'players' } : quickTradeToken(value, caret)
  }
  if (next?.query !== token.value?.query || next?.start !== token.value?.start) highlighted.value = 0
  token.value = next
}

// Another chat's draft, or the message was sent.
watch(() => props.modelValue, (value) => {
  if (value !== field.value?.value) token.value = null
})

function onInput(event: Event) {
  emit('update:modelValue', (event.target as HTMLTextAreaElement).value)
  readToken()
}

function pick(option: Option) {
  const current = token.value
  const element = field.value
  if (!current || !element) return
  let rest = element.value.slice(current.end)
  // A bracket already closed by hand is not closed twice.
  const inBrackets = current.side !== 'players' && current.side !== 'commands'
  if (inBrackets && rest.startsWith(']')) rest = rest.slice(1)
  const name = inBrackets ? `[${option.value}]` : current.side === 'players' ? `@${option.value}` : option.value
  const inserted = current.side === 'commands' || /^[\s.,;+&]/.test(rest) ? name : `${name} `
  const value = element.value.slice(0, current.start) + inserted + rest
  if (value.length > MAX_CHAT_LENGTH) return
  emit('update:modelValue', value)
  token.value = null
  const caret = current.start + inserted.length
  void nextTick(() => {
    element.focus()
    element.setSelectionRange(caret, caret)
    readToken()
    // On with the next thing it asks for, but the menu does not open for what was just picked.
    if (token.value?.side === 'commands') token.value = null
  })
}

function onKeydown(event: KeyboardEvent) {
  // Enter that finishes a composed character (IME) neither picks nor sends.
  if (event.isComposing) return
  const plainEnter = event.key === 'Enter' && !event.shiftKey && !event.ctrlKey && !event.altKey && !event.metaKey
  if (open.value) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const step = event.key === 'ArrowDown' ? 1 : -1
      highlighted.value = (highlighted.value + step + options.value.length) % options.value.length
      void nextTick(() => document.getElementById(`${listId}-${highlighted.value}`)?.scrollIntoView({ block: 'nearest' }))
      return
    }
    if (plainEnter || (event.key === 'Tab' && !event.shiftKey)) {
      event.preventDefault()
      pick(options.value[highlighted.value] ?? options.value[0]!)
      return
    }
  }
  if (event.key === 'Escape' && token.value) {
    // Closes only the suggestions, not what is around the chat.
    event.preventDefault()
    event.stopPropagation()
    token.value = null
    return
  }
  if (plainEnter) {
    event.preventDefault()
    emit('submit')
  }
}

/** The caret moved without typing. */
function onKeyup(event: KeyboardEvent) {
  if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) readToken()
}
</script>

<style lang="scss" scoped>
.chat-field {
  position: relative;
  display: flex;
  flex: 1;
  min-width: 0;
}

.chat-field__input {
  width: 100%;
  min-width: 0;
  padding: 6px 8px;
  border: 1px solid $border-color-strong;
  background: rgba(0, 0, 0, 0.4);
  color: $color-text;
  font: inherit;
  font-size: $font-size-sm;
  line-height: 1.4;
  resize: none;

  &:focus {
    border-color: $color-accent;
    outline: none;
  }
}

// Opens upwards, over the messages.
.chat-field__menu {
  position: absolute;
  bottom: calc(100% + 4px);
  left: 0;
  z-index: 5;
  width: 100%;
  padding: 4px;
  border: 1px solid rgba($color-accent, 0.4);
  background: rgba(10, 9, 8, 0.98);
  box-shadow: 0 12px 30px -8px rgba(0, 0, 0, 0.9);
}

.chat-field__side {
  padding: 3px 10px;
  color: $color-accent;
  @include ui-label(0.6rem);
}

.chat-field__options {
  max-height: 15rem;
  overflow-y: auto;
  scrollbar-width: thin;
  scrollbar-color: rgba($color-accent, 0.3) transparent;
  margin: 0;
  padding: 0;
  list-style: none;
}

.chat-field__option {
  padding: 5px 10px;
  color: $color-text;
  font-size: $font-size-sm;
  cursor: var(--cursor-pointer, pointer);

  &--active {
    background: rgba($color-accent, 0.16);
    color: $color-accent-light;
  }
}

.chat-field__hint {
  margin-left: 6px;
  color: $color-text-muted;
  font-size: $font-size-xs;
}

.chat-field__note {
  padding: 5px 10px;
  color: $color-text-muted;
  font-size: $font-size-sm;
}

// Phones zoom into smaller text fields.
@media (max-width: $breakpoint-lg) {
  .chat-field__input {
    font-size: 1rem;
  }
}
</style>
