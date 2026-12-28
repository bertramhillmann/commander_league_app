<template>
  <TicketsTicketFrame :open="open" labelledby="new-ticket-title" @close="$emit('close')">
    <form class="new-ticket" @submit.prevent="submit">
      <p class="new-ticket__eyebrow">New ticket</p>
      <h2 id="new-ticket-title" class="new-ticket__title">What's on your mind?</h2>

      <fieldset class="new-ticket__categories">
        <legend class="new-ticket__label">Category</legend>
        <label
          v-for="option in TICKET_CATEGORIES"
          :key="option"
          class="new-ticket__category"
          :class="[`new-ticket__category--${option}`, { 'new-ticket__category--on': category === option }]"
        >
          <input v-model="category" type="radio" name="ticket-category" :value="option" class="new-ticket__radio" />
          {{ TICKET_CATEGORY_LABELS[option] }}
        </label>
      </fieldset>
      <p class="new-ticket__hint">{{ TICKET_CATEGORY_HINTS[category] }}</p>

      <label class="new-ticket__field">
        <span class="new-ticket__label">Title</span>
        <input
          ref="titleInput"
          v-model="title"
          type="text"
          class="new-ticket__input"
          :maxlength="TICKET_TITLE_MAX_LENGTH"
          placeholder="A short summary"
          required
        />
      </label>

      <label class="new-ticket__field">
        <span class="new-ticket__label">
          Description
          <span class="new-ticket__count">{{ description.length }} / {{ TICKET_DESCRIPTION_MAX_LENGTH }}</span>
        </span>
        <textarea
          v-model="description"
          class="new-ticket__input new-ticket__textarea"
          rows="7"
          :maxlength="TICKET_DESCRIPTION_MAX_LENGTH"
          placeholder="Details, steps to reproduce, the page it happened on …"
        />
      </label>

      <p v-if="error" class="new-ticket__error" role="alert">{{ error }}</p>

      <div class="new-ticket__actions">
        <button type="button" class="new-ticket__cancel" @click="$emit('close')">Cancel</button>
        <button type="submit" class="new-ticket__submit" :disabled="sending || !title.trim()">
          {{ sending ? 'Sending…' : 'Submit ticket' }}
        </button>
      </div>
    </form>
  </TicketsTicketFrame>
</template>

<script setup lang="ts">
import {
  TICKET_CATEGORIES,
  TICKET_CATEGORY_HINTS,
  TICKET_CATEGORY_LABELS,
  TICKET_DESCRIPTION_MAX_LENGTH,
  TICKET_TITLE_MAX_LENGTH,
  type TicketCategory,
  type TicketRecord,
} from '~/utils/tickets'

const props = defineProps<{ open: boolean }>()
const emit = defineEmits<{ close: [], created: [ticket: TicketRecord] }>()

const category = ref<TicketCategory>('feature')
const title = ref('')
const description = ref('')
const sending = ref(false)
const error = ref('')
const titleInput = ref<HTMLInputElement>()

// A fresh form each time it opens, the cursor in the title.
watch(() => props.open, async (open) => {
  if (!open) return
  category.value = 'feature'
  title.value = ''
  description.value = ''
  error.value = ''
  await nextTick()
  titleInput.value?.focus()
})

async function submit() {
  if (sending.value || !title.value.trim()) return
  sending.value = true
  error.value = ''
  try {
    const response = await $fetch<{ ticket: TicketRecord }>('/api/tickets', {
      method: 'POST',
      body: { category: category.value, title: title.value, description: description.value },
    })
    emit('created', response.ticket)
  } catch (failure: any) {
    error.value = failure?.data?.statusMessage ?? 'The ticket could not be sent. Please try again.'
  } finally {
    sending.value = false
  }
}
</script>

<style lang="scss" scoped>
@use './ticket-tones' as *;

.new-ticket {
  display: flex;
  flex-direction: column;
  gap: $spacing-4;
}

.new-ticket__eyebrow {
  @include ui-label(0.68rem);
  letter-spacing: 0.3em;
  color: $color-accent;
  text-align: center;
}

.new-ticket__title {
  margin-top: -$spacing-2;
  font-size: $font-size-2xl;
  text-align: center;
}

.new-ticket__label {
  display: flex;
  justify-content: space-between;
  margin-bottom: $spacing-2;
  @include ui-label(0.62rem);
  letter-spacing: 0.16em;
  color: $color-text-muted;
}

.new-ticket__count {
  letter-spacing: 0.05em;
  font-variant-numeric: tabular-nums;
}

.new-ticket__categories {
  display: flex;
  flex-wrap: wrap;
  gap: $spacing-2;
  margin: 0;
  padding: 0;
  border: 0;

  .new-ticket__label {
    width: 100%;
  }
}

.new-ticket__category {
  --tone: #{$color-accent};
  padding: 5px 12px;
  border: 1px solid color-mix(in srgb, var(--tone) 35%, transparent);
  border-radius: $border-radius-full;
  color: $color-text-muted;
  font-size: $font-size-sm;
  cursor: pointer;
  transition: color $transition-fast, border-color $transition-fast, background $transition-fast;

  @include ticket-category-tones;

  &:hover,
  &:focus-within {
    color: $color-text;
    border-color: var(--tone);
  }

  &--on {
    border-color: var(--tone);
    background: color-mix(in srgb, var(--tone) 16%, transparent);
    color: var(--tone);
  }
}

.new-ticket__radio {
  position: absolute;
  opacity: 0;
  pointer-events: none;
}

.new-ticket__hint {
  margin-top: -$spacing-2;
  font-size: $font-size-sm;
  font-style: italic;
  color: $color-text-muted;
}

.new-ticket__field {
  display: block;
}

.new-ticket__input {
  width: 100%;
  padding: 8px 10px;
  border: 1px solid $border-color-strong;
  border-radius: 0;
  background: rgba(3, 3, 3, 0.85);
  color: $color-text;
  font: inherit;
  font-size: $font-size-sm;

  &:focus {
    outline: none;
    border-color: $color-accent;
  }
}

.new-ticket__textarea {
  resize: vertical;
  min-height: 8rem;
  line-height: 1.5;
}

.new-ticket__error {
  font-size: $font-size-sm;
  color: #e0605a;
}

.new-ticket__actions {
  display: flex;
  justify-content: flex-end;
  gap: $spacing-3;
}

.new-ticket__submit {
  padding: 8px 18px;
  @include button-major(0.72rem);
}

.new-ticket__cancel {
  padding: 8px 14px;
  border: 1px solid $border-color;
  background: transparent;
  color: $color-text-muted;
  @include ui-label(0.66rem);
  cursor: pointer;

  &:hover,
  &:focus-visible {
    color: $color-text;
    border-color: $border-color-strong;
  }
}
</style>
