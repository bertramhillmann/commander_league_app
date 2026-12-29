<template>
  <!-- The chat's text field. In a quick trade ("trade: …") its [brackets] offer the cards of the
       player's own cardpool, and after "vs." those of the other player's. -->
  <div class="chat-field">
    <div v-if="open || note" class="chat-field__menu">
      <p class="chat-field__side">{{ sideLabel }}</p>
      <ul v-if="open" :id="listId" class="chat-field__options" role="listbox" :aria-label="sideLabel">
        <li
          v-for="(option, index) in options"
          :id="`${listId}-${index}`"
          :key="option"
          role="option"
          class="chat-field__option"
          :class="{ 'chat-field__option--active': index === highlighted }"
          :aria-selected="index === highlighted"
          @mousedown.prevent="pick(option)"
          @mousemove="highlighted = index"
        >
          <template v-if="isQuickTradePoints(option)"><IconsLPointIcon :size="13" />{{ option }} L-Points</template>
          <template v-else>{{ option }}</template>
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
import { isTradableCard, type CardpoolResponse } from '~/utils/cardpool'
import { MAX_CHAT_LENGTH } from '~/utils/chat'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import { isQuickTradePoints, quickTradeSuggestions, quickTradeToken, startsQuickTrade, type QuickTradeToken } from '~/utils/quickTrade'

const props = defineProps<{
  modelValue: string
  /** Internal name of the other player. */
  other: string
  /** Their display name. */
  otherName: string
}>()
const emit = defineEmits<{ 'update:modelValue': [value: string], submit: [] }>()

const MAX_OPTIONS = 6

const { user } = useAuth()
const { cardpoolChange } = useRealtimeNotifications()

const listId = `${useId()}-options`
const field = ref<HTMLTextAreaElement | null>(null)
defineExpose({ focus: () => field.value?.focus() })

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

/** The open bracket the caret stands in. */
const token = ref<QuickTradeToken | null>(null)
const highlighted = ref(0)

const options = computed(() => (token.value ? quickTradeSuggestions(token.value.query, pools[token.value.side] ?? [], MAX_OPTIONS) : []))
const open = computed(() => options.value.length > 0)
const sideLabel = computed(() => (token.value?.side === 'gets' ? `You get from ${props.otherName}` : 'You give'))
const note = computed(() => {
  const current = token.value
  if (!current?.query.trim() || open.value) return ''
  if (!pools[current.side]) return 'Loading cards…'
  return current.side === 'gives' ? 'Not in your cardpool' : `Not in ${props.otherName}'s cardpool`
})

function readToken() {
  const element = field.value
  const next = element && element.selectionStart === element.selectionEnd
    ? quickTradeToken(element.value, element.selectionStart)
    : null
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

function pick(option: string) {
  const current = token.value
  const element = field.value
  if (!current || !element) return
  let rest = element.value.slice(current.end)
  // A bracket already closed by hand is not closed twice.
  if (rest.startsWith(']')) rest = rest.slice(1)
  const inserted = /^[\s.,;+&]/.test(rest) ? `[${option}]` : `[${option}] `
  const value = element.value.slice(0, current.start) + inserted + rest
  if (value.length > MAX_CHAT_LENGTH) return
  emit('update:modelValue', value)
  token.value = null
  const caret = current.start + inserted.length
  void nextTick(() => {
    element.focus()
    element.setSelectionRange(caret, caret)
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
