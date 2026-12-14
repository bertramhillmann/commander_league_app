<template>
  <!-- Where the cards being added came from. One for the whole app, above the scanner too. -->
  <Teleport to="body">
    <div
      v-if="question"
      class="source-prompt"
      role="dialog"
      aria-modal="true"
      aria-labelledby="source-prompt-title"
      @mousedown.self="cancel"
      @keydown.esc="cancel"
    >
      <form class="source-prompt__panel" @submit.prevent="confirm">
        <p class="source-prompt__eyebrow">{{ question.context || 'Cardpool' }}</p>
        <h2 id="source-prompt-title" class="source-prompt__title">
          Where {{ question.count === 1 ? 'does this card' : `do ${question.count ? `these ${question.count} cards` : 'these cards'}` }} come from?
        </h2>

        <p v-if="loading" class="source-prompt__note">Loading your Loosters…</p>
        <p v-else-if="loadError" class="source-prompt__error" role="alert">{{ loadError }}</p>

        <div class="source-prompt__options" role="radiogroup" aria-labelledby="source-prompt-title">
          <label
            v-for="option in visibleOptions"
            :key="option.kind"
            class="source-option"
            :class="{ 'source-option--active': kind === option.kind, 'source-option--disabled': option.disabled }"
          >
            <input
              v-model="kind"
              type="radio"
              name="card-source"
              class="source-option__radio"
              :value="option.kind"
              :disabled="option.disabled"
            />
            <span class="source-option__mark" aria-hidden="true">{{ option.mark }}</span>
            <span class="source-option__body">
              <span class="source-option__title">{{ option.title }}</span>
              <span class="source-option__text">{{ option.text }}</span>
            </span>
          </label>
        </div>

        <!-- Looster: which one. -->
        <label v-if="kind === 'looster' && options?.loosters.length" class="source-prompt__field">
          <span>Looster</span>
          <select v-model="purchaseId" class="source-prompt__input">
            <option v-for="looster in options.loosters" :key="looster.id" :value="looster.id">
              {{ looster.setName || looster.set.toUpperCase() || 'Looster' }}{{ looster.date ? ` · ${looster.date}` : '' }} · {{ looster.cards }} card{{ looster.cards === 1 ? '' : 's' }} so far
            </option>
          </select>
        </label>

        <!-- Draft, before scanning: the set, if the player knows it, makes the cards quicker to recognise. -->
        <label v-if="kind === 'draft' && question.askSet" class="source-prompt__field">
          <span>Set of the draft (optional: its cards are recognised faster)</span>
          <input
            v-model="draftSet"
            class="source-prompt__input"
            type="text"
            maxlength="6"
            autocapitalize="characters"
            autocomplete="off"
            spellcheck="false"
            placeholder="Set code, e.g. FDN"
          />
        </label>

        <!-- Starting set: the last cards of the display close it. -->
        <label v-if="kind === 'initial'" class="source-prompt__check">
          <input v-model="finalize" type="checkbox" />
          <span>
            These are the last cards of my booster display: finalize my starting set.
            <small>No more cards can be added as your starting set afterwards.</small>
          </span>
        </label>

        <p v-if="kind === 'irregular'" class="source-prompt__note source-prompt__note--warn">
          Irregular cards are flagged until an admin confirms them. Until then they cannot go into a deck.
        </p>

        <div class="source-prompt__actions">
          <button type="button" class="source-prompt__button" @click="cancel">Cancel</button>
          <button type="submit" class="source-prompt__button source-prompt__button--primary" :disabled="!canConfirm">
            {{ question.confirmLabel ?? 'Add cards' }}
          </button>
        </div>
      </form>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import type { CardSource } from '~/utils/cardpool'
import type { CardSourceOptions } from '~/utils/cardSourceOptions'

const { question } = useCardSourcePrompt()
useScrollLock(() => Boolean(question.value))
const { user } = useAuth()

const options = ref<CardSourceOptions | null>(null)
const loading = ref(false)
const loadError = ref('')
const kind = ref<CardSource | null>(null)
const purchaseId = ref('')
const finalize = ref(false)
const draftSet = ref('')

watch(question, async (current) => {
  if (!current) return
  kind.value = null
  finalize.value = false
  draftSet.value = ''
  loadError.value = ''
  if (!user.value) return
  loading.value = true
  try {
    options.value = await $fetch<CardSourceOptions>(`/api/players/${encodeURIComponent(user.value)}/card-sources`)
    purchaseId.value = options.value.loosters[0]?.id ?? ''
  } catch (error: any) {
    loadError.value = error?.data?.statusMessage ?? 'Could not load your Loosters.'
  } finally {
    loading.value = false
  }
})

const visibleOptions = computed(() => {
  const loosters = options.value?.loosters.length ?? 0
  const initial = options.value?.initialSet
  return [
    {
      kind: 'looster' as const,
      mark: '✦',
      title: 'Looster',
      text: loosters ? 'Opened from a Looster you bought in the shop.' : 'You have no Looster yet: buy one in the shop first.',
      disabled: !loosters,
    },
    { kind: 'draft' as const, mark: '⇶', title: 'Draft', text: 'Picked at a league draft.', disabled: false },
    // Only while the starting set is not finalized.
    ...(initial?.open
      ? [{
          kind: 'initial' as const,
          mark: '◈',
          title: 'Initial set',
          text: initial.setName ? `Your starting booster display (${initial.setName}).` : 'The booster display you start the league with.',
          disabled: false,
        }]
      : []),
    {
      kind: 'irregular' as const,
      mark: '!',
      title: 'Irregular',
      text: 'From anywhere else. An admin has to confirm the cards.',
      disabled: false,
    },
  ]
})

const canConfirm = computed(() => {
  if (!kind.value || loading.value) return false
  return kind.value !== 'looster' || Boolean(purchaseId.value)
})

/** The set the cards come from, when the source tells it: the Looster's, the starting set's, or the one typed for a draft. */
function chosenSet(): { set: string, setName?: string } | null {
  if (kind.value === 'looster') {
    const looster = options.value?.loosters.find((entry) => entry.id === purchaseId.value)
    return looster?.set ? { set: looster.set, ...(looster.setName ? { setName: looster.setName } : {}) } : null
  }
  if (kind.value === 'initial') {
    const initial = options.value?.initialSet
    return initial?.set ? { set: initial.set, ...(initial.setName ? { setName: initial.setName } : {}) } : null
  }
  if (kind.value === 'draft' && question.value?.askSet) {
    const code = draftSet.value.trim().toLowerCase()
    return /^[a-z0-9]{2,6}$/.test(code) ? { set: code } : null
  }
  return null
}

function confirm() {
  if (!question.value || !kind.value || !canConfirm.value) return
  question.value.resolve({
    kind: kind.value,
    ...(kind.value === 'looster' ? { purchaseId: purchaseId.value } : {}),
    ...(kind.value === 'initial' && finalize.value ? { finalize: true } : {}),
    ...(chosenSet() ?? {}),
  })
}

function cancel() {
  question.value?.resolve(null)
}
</script>

<style lang="scss" scoped>
// Above the card scanner (10001) and the cardpool dialogs.
.source-prompt {
  position: fixed;
  inset: 0;
  z-index: 10050;
  display: grid;
  place-items: center;
  padding: $spacing-4;
  overflow-y: auto;
  background: rgba(3, 3, 3, 0.8);
  backdrop-filter: blur(6px);
  -webkit-backdrop-filter: blur(6px);
}

.source-prompt__panel {
  display: flex;
  flex-direction: column;
  gap: $spacing-3;
  width: min(520px, 100%);
  padding: $spacing-6;
  border: 1px solid rgba($color-accent, 0.35);
  background:
    radial-gradient(120% 60% at 50% 0%, rgba($color-accent, 0.07), transparent 60%),
    linear-gradient(180deg, #14110e, #0a0908 50%);
  box-shadow: 0 2rem 5rem rgba(0, 0, 0, 0.7), inset 0 0 0 4px rgba(10, 9, 8, 0.9), inset 0 0 0 5px rgba($color-accent, 0.12);
  color: $color-text;

  @media (max-width: 480px) {
    padding: $spacing-4;
  }
}

.source-prompt__eyebrow {
  @include ui-label(0.66rem);
  letter-spacing: 0.26em;
  color: $color-accent;
}

.source-prompt__title {
  margin-top: -$spacing-2;
  font-size: $font-size-xl;
}

.source-prompt__note {
  color: $color-text-muted;
  font-size: $font-size-sm;

  &--warn {
    padding: $spacing-2 $spacing-3;
    border-left: 3px solid $color-warning;
    background: rgba($color-warning, 0.08);
    color: $color-text;
  }
}

.source-prompt__error {
  color: $color-danger;
  font-size: $font-size-sm;
}

.source-prompt__options {
  display: flex;
  flex-direction: column;
  gap: $spacing-2;
}

.source-option {
  position: relative;
  display: flex;
  align-items: center;
  gap: $spacing-3;
  padding: $spacing-3;
  border: 1px solid $border-color-strong;
  background: rgba(3, 3, 3, 0.6);
  cursor: pointer;
  transition: border-color $transition-fast, background $transition-fast;

  &:hover,
  &:focus-within {
    border-color: rgba($color-accent, 0.6);
  }

  &--active {
    border-color: $color-accent;
    background: rgba($color-accent, 0.08);
  }

  &--disabled {
    cursor: not-allowed;
    opacity: 0.5;

    &:hover {
      border-color: $border-color-strong;
    }
  }
}

.source-option__radio {
  position: absolute;
  opacity: 0;
  pointer-events: none;
}

.source-option__mark {
  display: grid;
  flex-shrink: 0;
  place-items: center;
  width: 34px;
  height: 34px;
  border: 1px solid rgba($color-accent, 0.4);
  color: $color-accent;
  font-weight: $font-weight-bold;

  .source-option--active & {
    background: $color-accent;
    color: $color-text-inverse;
  }
}

.source-option__body {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.source-option__title {
  font-family: $font-family-ui;
  font-weight: $font-weight-semibold;
}

.source-option__text {
  color: $color-text-muted;
  font-size: $font-size-xs;
}

.source-prompt__field {
  display: flex;
  flex-direction: column;
  gap: 4px;

  > span {
    @include ui-label(0.62rem);
    color: $color-text-muted;
  }
}

.source-prompt__input {
  width: 100%;
  padding: 9px 12px;
  border: 1px solid rgba($color-accent, 0.3);
  background: rgba(3, 3, 3, 0.85);
  color: $color-text;
  font: inherit;
  font-size: $font-size-sm;

  &:focus {
    outline: none;
    border-color: $color-accent;
  }
}

.source-prompt__check {
  display: flex;
  align-items: flex-start;
  gap: $spacing-2;
  font-size: $font-size-sm;
  cursor: pointer;

  input {
    margin-top: 3px;
    accent-color: $color-accent;
  }

  small {
    display: block;
    color: $color-text-muted;
    font-size: $font-size-xs;
  }
}

.source-prompt__actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: $spacing-3;
}

.source-prompt__button {
  padding: 9px 18px;
  border: 1px solid $border-color-strong;
  background: rgba(3, 3, 3, 0.7);
  color: $color-text;
  font-family: $font-family-ui;
  font-size: $font-size-sm;
  font-weight: $font-weight-semibold;
  cursor: pointer;

  &:hover:not(:disabled),
  &:focus-visible {
    border-color: $color-accent;
    color: $color-accent;
  }

  &:disabled {
    cursor: not-allowed;
    opacity: 0.5;
  }

  &--primary {
    border-color: $color-accent;
    background: $color-accent;
    color: $color-text-inverse;

    &:hover:not(:disabled),
    &:focus-visible {
      background: $color-accent-light;
      color: $color-text-inverse;
    }
  }
}
</style>
