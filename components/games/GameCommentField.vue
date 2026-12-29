<template>
  <div class="comment-field">
    <label :for="fieldId" class="comment-field__label">{{ label }}</label>
    <div class="comment-field__box">
      <ul v-if="open" :id="listId" class="comment-field__options" role="listbox" :aria-label="token!.kind === 'card' ? 'Cards' : 'Players'">
        <li
          v-for="(option, index) in options"
          :id="`${listId}-${index}`"
          :key="option.value"
          role="option"
          class="comment-field__option"
          :class="{ 'comment-field__option--active': index === active }"
          :aria-selected="index === active"
          @mousedown.prevent="pick(option)"
          @mousemove="active = index"
        >{{ option.label }}</li>
      </ul>
      <textarea
        :id="fieldId"
        ref="field"
        class="comment-field__input"
        :value="modelValue"
        :rows="rows"
        :maxlength="GAME_COMMENT_MAX"
        :disabled="disabled"
        :placeholder="placeholder"
        role="combobox"
        aria-autocomplete="list"
        :aria-expanded="open"
        :aria-controls="open ? listId : undefined"
        :aria-activedescendant="open ? `${listId}-${active}` : undefined"
        :aria-describedby="`${fieldId}-hint`"
        @input="onInput"
        @click="readToken"
        @keyup="onKeyup"
        @keydown="onKeydown"
        @focus="ensureRoster"
        @blur="token = null"
      />
    </div>
    <p :id="`${fieldId}-hint`" class="comment-field__hint">
      <span><kbd>@</kbd> names a player, <kbd>[</kbd> a card.</span>
      <span v-if="modelValue.length > GAME_COMMENT_MAX - 100">{{ modelValue.length }} / {{ GAME_COMMENT_MAX }}</span>
    </p>
  </div>
</template>

<script setup lang="ts">
import { GAME_COMMENT_MAX } from '~/utils/gameComments'

/**
 * Text field for a game comment: "@" offers players, "[" cards.
 * The value is the text as typed; useGameComments().toStoredComment() turns it into what is saved.
 */
const props = withDefaults(defineProps<{
  modelValue: string
  /** Internal names of the game's players: offered first. */
  players: string[]
  /** Card names to offer right away, before anything is typed (the game's commanders). */
  cards?: string[]
  label?: string
  placeholder?: string
  rows?: number
  disabled?: boolean
}>(), {
  cards: () => [],
  label: 'Comment (optional)',
  placeholder: 'What happened? E.g. @Franz killed the whole table with [Craterhoof Behemoth]',
  rows: 2,
  disabled: false,
})

const emit = defineEmits<{ 'update:modelValue': [value: string] }>()

const MAX_OPTIONS = 6

const { ensureRoster, mentionable } = useGameComments()

const fieldId = useId()
const listId = `${fieldId}-options`
const field = ref<HTMLTextAreaElement | null>(null)

/** The "@…" or "[…" the caret stands in: from start (its sign included) to the caret. */
const token = ref<{ kind: 'player' | 'card', query: string, start: number, end: number } | null>(null)
const active = ref(0)

function readToken() {
  const element = field.value
  if (!element || element.selectionStart !== element.selectionEnd) {
    token.value = null
    return
  }
  const end = element.selectionStart
  const before = element.value.slice(0, end)
  const card = /\[([^[\]\n]{0,80})$/.exec(before)
  const player = card ? null : /(?:^|[^\p{L}\p{N}_])@([^@[\]\n]{0,40})$/u.exec(before)
  const query = card?.[1] ?? player?.[1]
  const next = query === undefined ? null : { kind: card ? 'card' as const : 'player' as const, query, start: end - query.length - 1, end }
  if (next?.query !== token.value?.query || next?.kind !== token.value?.kind) active.value = 0
  token.value = next
}

function onInput(event: Event) {
  emit('update:modelValue', (event.target as HTMLTextAreaElement).value)
  readToken()
}

// ── Suggestions ──────────────────────────────────────────────────────────────

/** Card names from the catalog for the current "[…". */
const cardNames = ref<string[]>([])
let searchTimer: ReturnType<typeof setTimeout> | undefined
let searchRequest = 0

watch(() => (token.value?.kind === 'card' ? token.value.query.trim() : ''), (query) => {
  clearTimeout(searchTimer)
  const request = ++searchRequest
  if (query.length < 2) {
    cardNames.value = []
    return
  }
  searchTimer = setTimeout(async () => {
    const result = await $fetch<{ names: string[] }>('/api/card-catalog/autocomplete', { query: { q: query } }).catch(() => null)
    if (request === searchRequest) cardNames.value = result?.names ?? []
  }, 180)
})
onBeforeUnmount(() => clearTimeout(searchTimer))

const options = computed<Array<{ value: string, label: string }>>(() => {
  const current = token.value
  if (!current) return []
  const query = current.query.trim().toLowerCase()
  if (current.kind === 'player') {
    return mentionable(props.players)
      .filter((player) => [player.displayName, player.name].some((name) => name.toLowerCase().startsWith(query)))
      .slice(0, MAX_OPTIONS)
      .map((player) => ({ value: player.displayName, label: player.displayName }))
  }
  const own = props.cards.filter((name) => name.toLowerCase().includes(query))
  return [...new Set([...own, ...cardNames.value])].slice(0, MAX_OPTIONS).map((name) => ({ value: name, label: name }))
})
const open = computed(() => options.value.length > 0 && !props.disabled)

function pick(option: { value: string }) {
  const current = token.value
  const element = field.value
  if (!current || !element) return
  const text = element.value
  let rest = text.slice(current.end)
  // A bracket already closed by hand is not closed twice.
  if (current.kind === 'card' && rest.startsWith(']')) rest = rest.slice(1)
  const inserted = current.kind === 'card' ? `[${option.value}]` : `@${option.value}`
  const spaced = /^[\s.,;:!?)]/.test(rest) ? inserted : `${inserted} `
  const value = text.slice(0, current.start) + spaced + rest
  if (value.length > GAME_COMMENT_MAX) return
  emit('update:modelValue', value)
  token.value = null
  const caret = current.start + spaced.length
  void nextTick(() => {
    element.focus()
    element.setSelectionRange(caret, caret)
  })
}

function onKeydown(event: KeyboardEvent) {
  if (!open.value) return
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault()
    const step = event.key === 'ArrowDown' ? 1 : -1
    active.value = (active.value + step + options.value.length) % options.value.length
  } else if (event.key === 'Enter' || event.key === 'Tab') {
    event.preventDefault()
    pick(options.value[active.value] ?? options.value[0]!)
  } else if (event.key === 'Escape') {
    // Closes only the suggestions, not the panel around the field.
    event.preventDefault()
    event.stopPropagation()
    token.value = null
  }
}

/** The caret moved without typing. */
function onKeyup(event: KeyboardEvent) {
  if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) readToken()
}
</script>

<style lang="scss" scoped>
.comment-field {
  display: grid;
  gap: 4px;
  width: 100%;
  text-align: left;
}

.comment-field__label {
  @include ui-label(0.6rem);
  color: $color-text-muted;
}

.comment-field__box {
  position: relative;
}

.comment-field__input {
  display: block;
  width: 100%;
  min-height: 3.2rem;
  padding: 8px 10px;
  border: 1px solid rgba($color-accent, 0.22);
  border-radius: $border-radius-md;
  background: $color-bg-sunken;
  color: $color-text;
  font: inherit;
  font-size: $font-size-sm;
  line-height: 1.5;
  resize: vertical;

  &::placeholder { color: rgba($color-text-muted, 0.7); }

  &:focus {
    outline: none;
    border-color: $color-accent;
  }

  &:disabled { opacity: 0.5; }
}

// Opens upwards: the buttons below the field stay in reach.
.comment-field__options {
  position: absolute;
  bottom: calc(100% + 4px);
  left: 0;
  z-index: 5;
  min-width: min(100%, 14rem);
  max-width: 100%;
  margin: 0;
  padding: 4px;
  border: 1px solid rgba($color-accent, 0.4);
  background: rgba(10, 9, 8, 0.98);
  box-shadow: 0 12px 30px -8px rgba(0, 0, 0, 0.9);
  list-style: none;
}

.comment-field__option {
  padding: 5px 10px;
  color: $color-text;
  font-size: $font-size-sm;
  cursor: var(--cursor-pointer, pointer);

  &--active {
    background: rgba($color-accent, 0.16);
    color: $color-accent-light;
  }
}

.comment-field__hint {
  display: flex;
  justify-content: space-between;
  gap: $spacing-2;
  color: $color-text-muted;
  font-size: $font-size-xs;

  kbd {
    padding: 0 4px;
    border: 1px solid rgba($color-accent, 0.3);
    border-radius: 3px;
    font-family: $font-family-ui;
  }
}
</style>
