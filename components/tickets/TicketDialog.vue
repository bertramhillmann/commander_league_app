<template>
  <TicketsTicketFrame :open="Boolean(ticket)" labelledby="ticket-dialog-title" @close="$emit('close')">
    <article v-if="ticket" class="ticket-dialog" :class="{ 'ticket-dialog--done': ticket.status === 'done' }">
      <header class="ticket-dialog__head">
        <p class="ticket-dialog__chips">
          <span class="ticket-dialog__category" :class="`ticket-dialog__category--${ticket.category}`">
            {{ TICKET_CATEGORY_LABELS[ticket.category] }}
          </span>
          <span class="ticket-dialog__status" :class="`ticket-dialog__status--${ticket.status}`">
            {{ ticket.status === 'done' ? 'Done ✓' : 'Open' }}
          </span>
          <span v-if="ticket.demo" class="ticket-dialog__demo" title="Seeded test data">Demo</span>
        </p>
        <h2 id="ticket-dialog-title" class="ticket-dialog__title">{{ ticket.title }}</h2>
        <p class="ticket-dialog__meta">
          Filed by <strong>{{ displayName(ticket.author) }}</strong> on {{ formatDate(ticket.createdAt) }}
        </p>
      </header>

      <section class="ticket-dialog__section">
        <h3 class="ticket-dialog__label">Description</h3>
        <p v-if="ticket.description" class="ticket-dialog__text">{{ ticket.description }}</p>
        <p v-else class="ticket-dialog__empty">No description given.</p>
      </section>

      <!-- What the admins did about it. -->
      <section v-if="!isAdmin && (ticket.resolution || ticket.status === 'done')" class="ticket-dialog__section ticket-dialog__resolution">
        <h3 class="ticket-dialog__label">
          Resolution
          <span v-if="ticket.status === 'done' && ticket.resolvedAt" class="ticket-dialog__label-note">
            · {{ ticket.resolvedBy ? `${displayName(ticket.resolvedBy)}, ` : '' }}{{ formatDate(ticket.resolvedAt) }}
          </span>
        </h3>
        <p v-if="ticket.resolution" class="ticket-dialog__text">{{ ticket.resolution }}</p>
        <p v-else class="ticket-dialog__empty">Marked as done without a note.</p>
      </section>

      <!-- Admins: the note, done / reopen, delete. -->
      <section v-if="isAdmin" class="ticket-dialog__section ticket-dialog__admin">
        <h3 class="ticket-dialog__label">
          Admin note · what was done, how and where
          <span v-if="ticket.status === 'done' && ticket.resolvedAt" class="ticket-dialog__label-note">
            · done {{ ticket.resolvedBy ? `by ${displayName(ticket.resolvedBy)} ` : '' }}{{ formatDate(ticket.resolvedAt) }}
          </span>
        </h3>
        <textarea
          v-model="note"
          class="ticket-dialog__note"
          rows="5"
          :maxlength="TICKET_RESOLUTION_MAX_LENGTH"
          placeholder="e.g. Added a filter to the shop page (pages/shop.vue). Live since 27 Dec."
        />

        <p v-if="error" class="ticket-dialog__error" role="alert">{{ error }}</p>

        <div class="ticket-dialog__actions">
          <button type="button" class="ticket-dialog__delete" :disabled="busy" @click="remove">Delete ticket</button>
          <span class="ticket-dialog__actions-main">
            <button v-if="noteChanged" type="button" class="ticket-dialog__save" :disabled="busy" @click="save({})">
              Save note
            </button>
            <button v-if="ticket.status === 'done'" type="button" class="ticket-dialog__reopen" :disabled="busy" @click="save({ status: 'open' })">
              Reopen
            </button>
            <button v-else type="button" class="ticket-dialog__done" :disabled="busy" @click="save({ status: 'done' })">
              Mark as done
            </button>
          </span>
        </div>
      </section>
    </article>
  </TicketsTicketFrame>
</template>

<script setup lang="ts">
import { TICKET_CATEGORY_LABELS, TICKET_RESOLUTION_MAX_LENGTH, type TicketRecord, type TicketStatus } from '~/utils/tickets'

const props = defineProps<{ ticket: TicketRecord | null }>()
const emit = defineEmits<{ close: [], changed: [ticket: TicketRecord], deleted: [id: string] }>()

const { isAdmin } = useAuth()
const { displayName } = usePlayerNames()
const { askConfirm } = useConfirmDialog()

const note = ref('')
const busy = ref(false)
const error = ref('')

// The note field follows the ticket shown.
watch(() => props.ticket?.id, () => {
  note.value = props.ticket?.resolution ?? ''
  error.value = ''
}, { immediate: true })

const noteChanged = computed(() => note.value.trim() !== (props.ticket?.resolution ?? '').trim())

/** Saves the note (always sent along) and, if given, a new status. */
async function save(change: { status?: TicketStatus }) {
  const ticket = props.ticket
  if (!ticket || busy.value) return
  busy.value = true
  error.value = ''
  try {
    const response = await $fetch<{ ticket: TicketRecord }>(`/api/tickets/${encodeURIComponent(ticket.id)}`, {
      method: 'PUT',
      body: { ...change, resolution: note.value },
    })
    note.value = response.ticket.resolution ?? ''
    emit('changed', response.ticket)
  } catch (failure: any) {
    error.value = failure?.data?.statusMessage ?? 'That did not work. Please try again.'
  } finally {
    busy.value = false
  }
}

async function remove() {
  const ticket = props.ticket
  if (!ticket || busy.value) return
  const confirmed = await askConfirm({
    title: `Delete “${ticket.title}”?`,
    message: 'The ticket disappears from the timeline for everyone. This cannot be undone.',
    confirmLabel: 'Delete',
  })
  if (!confirmed) return
  busy.value = true
  error.value = ''
  try {
    await $fetch(`/api/tickets/${encodeURIComponent(ticket.id)}`, { method: 'DELETE' })
    emit('deleted', ticket.id)
  } catch (failure: any) {
    error.value = failure?.data?.statusMessage ?? 'The ticket could not be deleted.'
  } finally {
    busy.value = false
  }
}

const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
function formatDate(value?: string) {
  return value ? dateFormat.format(new Date(value)) : '—'
}
</script>

<style lang="scss" scoped>
@use './ticket-tones' as *;

$faulty-color: #e0605a;

.ticket-dialog {
  display: flex;
  flex-direction: column;
  gap: $spacing-6;
}

.ticket-dialog__head {
  display: flex;
  flex-direction: column;
  gap: $spacing-2;
  padding-bottom: $spacing-4;
  border-bottom: 1px solid rgba($color-accent, 0.18);
}

.ticket-dialog__chips {
  display: flex;
  flex-wrap: wrap;
  gap: $spacing-2;
}

.ticket-dialog__category,
.ticket-dialog__status,
.ticket-dialog__demo {
  padding: 1px 8px;
  border-radius: $border-radius-full;
  @include ui-label(0.6rem);
  letter-spacing: 0.14em;
}

.ticket-dialog__category {
  --tone: #{$color-accent};
  border: 1px solid color-mix(in srgb, var(--tone) 50%, transparent);
  color: var(--tone);

  @include ticket-category-tones;
}

.ticket-dialog__status {
  &--open {
    background: rgba($color-accent, 0.14);
    color: $color-accent;
  }

  &--done {
    background: rgba($ticket-done-tone, 0.16);
    color: $ticket-done-tone;
  }
}

.ticket-dialog__demo {
  border: 1px dashed $border-color-strong;
  color: $color-text-muted;
}

.ticket-dialog__title {
  font-size: $font-size-2xl;
  line-height: 1.2;
  overflow-wrap: anywhere;
}

.ticket-dialog__meta {
  font-size: $font-size-sm;
  color: $color-text-muted;

  strong {
    color: $color-text;
    font-weight: $font-weight-semibold;
  }
}

.ticket-dialog__label {
  margin-bottom: $spacing-2;
  @include ui-label(0.62rem);
  letter-spacing: 0.16em;
  color: $color-text-muted;
}

.ticket-dialog__label-note {
  letter-spacing: 0.06em;
  text-transform: none;
}

.ticket-dialog__text {
  line-height: 1.6;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.ticket-dialog__empty {
  font-size: $font-size-sm;
  font-style: italic;
  color: $color-text-muted;
}

// The resolution reads as the answer: a green-edged plate.
.ticket-dialog__resolution {
  padding: $spacing-4;
  border-left: 3px solid $ticket-done-tone;
  background: rgba($ticket-done-tone, 0.06);

  .ticket-dialog__label {
    color: $ticket-done-tone;
  }
}

.ticket-dialog__admin {
  padding: $spacing-4;
  border: 1px dashed rgba($color-accent, 0.3);
  background: rgba(0, 0, 0, 0.25);

  .ticket-dialog--done & {
    border: 1px solid rgba($ticket-done-tone, 0.35);
    border-left: 3px solid $ticket-done-tone;
  }
}

.ticket-dialog__note {
  width: 100%;
  padding: 8px 10px;
  border: 1px solid $border-color-strong;
  border-radius: 0;
  background: rgba(3, 3, 3, 0.85);
  color: $color-text;
  font: inherit;
  font-size: $font-size-sm;
  line-height: 1.5;
  resize: vertical;

  &:focus {
    outline: none;
    border-color: $color-accent;
  }
}

.ticket-dialog__error {
  margin-top: $spacing-2;
  font-size: $font-size-sm;
  color: $faulty-color;
}

.ticket-dialog__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: $spacing-3;
  margin-top: $spacing-3;
}

.ticket-dialog__actions-main {
  display: inline-flex;
  flex-wrap: wrap;
  gap: $spacing-2;
  margin-left: auto;
}

.ticket-dialog__done {
  padding: 7px 16px;
  border: 1px solid rgba($ticket-done-tone, 0.7);
  background: linear-gradient(180deg, #3f5a31, #26371d);
  color: #d6f0c4;
  @include ui-label(0.68rem);
  cursor: pointer;
  transition: filter $transition-fast;

  &:hover:not(:disabled),
  &:focus-visible {
    filter: brightness(1.2);
  }
}

.ticket-dialog__save {
  padding: 7px 14px;
  @include button-minor(0.66rem);
}

.ticket-dialog__reopen,
.ticket-dialog__delete {
  padding: 7px 14px;
  border: 1px solid $border-color;
  background: transparent;
  color: $color-text-muted;
  @include ui-label(0.66rem);
  cursor: pointer;
  transition: color $transition-fast, border-color $transition-fast;

  &:hover:not(:disabled),
  &:focus-visible {
    color: $color-text;
    border-color: $border-color-strong;
  }
}

.ticket-dialog__delete {
  border-color: rgba($faulty-color, 0.35);
  color: rgba($faulty-color, 0.85);

  &:hover:not(:disabled),
  &:focus-visible {
    color: $faulty-color;
    border-color: $faulty-color;
  }
}

.ticket-dialog button:disabled {
  opacity: 0.55;
  cursor: wait;
}
</style>
