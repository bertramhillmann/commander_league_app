<template>
  <div class="page page--tickets">
    <UIOrnateHeading tag="h1" eyebrow="Season 2027" title="Tickets" :subtitle="subtitle" />

    <section class="tickets" aria-labelledby="tickets-title">
      <header class="tickets__head">
        <h2 id="tickets-title" class="tickets__title">
          Requests &amp; reports
          <span class="tickets__count">{{ shownTickets.length }}</span>
        </h2>

        <div class="tickets__filters">
          <label class="tickets__filter">
            <span class="tickets__filter-label">Search</span>
            <input v-model="search" type="search" class="tickets__filter-input" placeholder="Title, text or player…" autocomplete="off" />
          </label>
          <label class="tickets__filter">
            <span class="tickets__filter-label">Type</span>
            <select v-model="categoryFilter" class="tickets__filter-select">
              <option value="">All types</option>
              <option v-for="category in TICKET_CATEGORIES" :key="category" :value="category">{{ TICKET_CATEGORY_LABELS[category] }}</option>
            </select>
          </label>
          <div class="tickets__status-toggle" role="group" aria-label="Status">
            <button
              v-for="option in STATUS_OPTIONS"
              :key="option.value"
              type="button"
              class="tickets__status-option"
              :class="{ 'tickets__status-option--on': statusFilter === option.value }"
              :aria-pressed="statusFilter === option.value"
              @click="statusFilter = option.value"
            >
              {{ option.label }}
            </button>
          </div>
          <button type="button" class="tickets__new" @click="creating = true">
            <span aria-hidden="true">+</span> New ticket
          </button>
        </div>
      </header>

      <p v-if="pending && !tickets.length" class="tickets__empty">Unrolling the scrolls…</p>
      <p v-else-if="error" class="tickets__empty tickets__empty--error">Could not load the tickets.</p>
      <p v-else-if="!shownTickets.length" class="tickets__empty">{{ emptyText }}</p>

      <ol v-else class="tickets__list">
        <li
          v-for="(ticket, index) in shownTickets"
          :key="ticket.id"
          class="tickets__entry"
          :class="[`tickets__entry--${ticket.category}`, { 'tickets__entry--done': ticket.status === 'done' }]"
        >
          <UITimelineDate
            :date="ticket.createdAt"
            :repeat="sameDayAsPrevious(index)"
            :label="ticket.status === 'done' ? 'Done' : TICKET_CATEGORY_LABELS[ticket.category]"
          />

          <article
            class="ticket"
            :class="[`ticket--${ticket.category}`, `ticket--${ticket.status}`]"
            tabindex="0"
            role="button"
            :aria-label="`Open ticket: ${ticket.title}`"
            @click="openTicket(ticket.id)"
            @keydown.enter.self="openTicket(ticket.id)"
            @keydown.space.self.prevent="openTicket(ticket.id)"
          >
            <PlayersPlayerPortrait :name="ticket.author" :src="portrait(ticket.author)" :size="56" :muted="ticket.status === 'done'" class="ticket__portrait" />

            <div class="ticket__main">
              <header class="ticket__head">
                <span class="ticket__category">{{ TICKET_CATEGORY_LABELS[ticket.category] }}</span>
                <span v-if="ticket.status === 'done'" class="ticket__done">Done ✓</span>
                <span v-if="ticket.demo" class="ticket__demo" title="Seeded test data">Demo</span>
                <span class="ticket__by">by {{ isMe(ticket.author) ? 'you' : displayName(ticket.author) }}</span>
              </header>

              <p class="ticket__title">{{ ticket.title }}</p>
              <p v-if="ticket.description" class="ticket__excerpt">{{ ticket.description }}</p>

              <p v-if="ticket.status === 'done'" class="ticket__resolution">
                <span class="ticket__resolution-label">
                  Resolved{{ ticket.resolvedAt ? ` ${formatDate(ticket.resolvedAt)}` : '' }}{{ ticket.resolution ? ':' : '' }}
                </span>
                {{ ticket.resolution }}
              </p>
            </div>

            <button
              v-if="isAdmin"
              type="button"
              class="ticket__delete"
              :title="`Delete “${ticket.title}”`"
              :aria-label="`Delete ticket: ${ticket.title}`"
              :disabled="deleting === ticket.id"
              @click.stop="deleteTicket(ticket)"
              @keydown.stop
            >
              ×
            </button>
          </article>
        </li>
      </ol>
    </section>

    <TicketsNewTicketDialog :open="creating" @close="creating = false" @created="onCreated" />
    <TicketsTicketDialog :ticket="openedTicket" @close="closeTicket" @changed="onChanged" @deleted="onDeleted" />
  </div>
</template>

<script setup lang="ts">
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import {
  TICKET_CATEGORIES,
  TICKET_CATEGORY_LABELS,
  type TicketCategory,
  type TicketRecord,
} from '~/utils/tickets'

useHead({ title: 'Tickets' })

const { user, isAdmin } = useAuth()
const { displayName } = usePlayerNames()
const { askConfirm } = useConfirmDialog()
const route = useRoute()
const router = useRouter()

// Forwards the session cookie during SSR.
const requestFetch = import.meta.server ? useRequestFetch() : $fetch
const { data, pending, error } = await useAsyncData(
  'tickets:all',
  () => requestFetch<{ tickets: TicketRecord[] }>('/api/tickets'),
)
const tickets = computed(() => data.value?.tickets ?? [])

function replaceTickets(list: TicketRecord[]) {
  data.value = { tickets: list }
}

// ── Filters ──────────────────────────────────────────────────────────────────

const STATUS_OPTIONS = [
  { value: '', label: 'All' },
  { value: 'open', label: 'Open' },
  { value: 'done', label: 'Done' },
] as const

const search = ref('')
const categoryFilter = ref<TicketCategory | ''>('')
const statusFilter = ref<'' | 'open' | 'done'>('')

/** Lower case, without accents or punctuation. */
function searchText(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f'’]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

const shownTickets = computed(() => {
  const words = searchText(search.value).split(' ').filter(Boolean)
  return tickets.value.filter((ticket) => {
    if (categoryFilter.value && ticket.category !== categoryFilter.value) return false
    if (statusFilter.value && ticket.status !== statusFilter.value) return false
    if (!words.length) return true
    const text = searchText([ticket.title, ticket.description, ticket.resolution ?? '', ticket.author, displayName(ticket.author)].join(' '))
    return words.every((word) => text.includes(word))
  })
})

const emptyText = computed(() => {
  if (!tickets.value.length) return 'No tickets yet. Found a bug or have an idea? File the first one.'
  return 'No tickets match these filters.'
})

const subtitle = computed(() => {
  const open = tickets.value.filter((ticket) => ticket.status === 'open').length
  const done = tickets.value.length - open
  return `${open} open · ${done} done. Feature requests, bugs and rule questions for the admins.`
})

// ── Opening, filing, changing ────────────────────────────────────────────────

const creating = ref(false)
const openedId = ref<string | null>(null)
const openedTicket = computed(() => tickets.value.find((ticket) => ticket.id === openedId.value) ?? null)

// /tickets?ticket=<id> opens that ticket, so it can be linked.
function openTicket(id: string) {
  openedId.value = id
  if (route.query.ticket !== id) void router.replace({ query: { ...route.query, ticket: id } })
}

function closeTicket() {
  openedId.value = null
  if (route.query.ticket) {
    const { ticket: _ticket, ...rest } = route.query
    void router.replace({ query: rest })
  }
}

function openLinkedTicket() {
  if (typeof route.query.ticket === 'string' && route.query.ticket) openedId.value = route.query.ticket
}
onMounted(openLinkedTicket)
// A link to a ticket followed while this page is open already (the task list in the chat).
watch(() => route.query.ticket, openLinkedTicket)

// Decided in the admin popup, over this page.
const { decisions } = useAdminPopup()
watch(decisions, () => void refreshNuxtData('tickets:all'))

function onCreated(ticket: TicketRecord) {
  creating.value = false
  replaceTickets([ticket, ...tickets.value])
  // Show the new ticket even when the filters would hide it.
  search.value = ''
  categoryFilter.value = ''
  statusFilter.value = ''
}

function onChanged(changed: TicketRecord) {
  replaceTickets(tickets.value.map((ticket) => (ticket.id === changed.id ? changed : ticket)))
}

function onDeleted(id: string) {
  if (openedId.value === id) closeTicket()
  replaceTickets(tickets.value.filter((ticket) => ticket.id !== id))
}

const deleting = ref<string | null>(null)

async function deleteTicket(ticket: TicketRecord) {
  const confirmed = await askConfirm({
    title: `Delete “${ticket.title}”?`,
    message: 'The ticket disappears from the timeline for everyone. This cannot be undone.',
    confirmLabel: 'Delete',
  })
  if (!confirmed) return
  deleting.value = ticket.id
  try {
    await $fetch(`/api/tickets/${encodeURIComponent(ticket.id)}`, { method: 'DELETE' })
    onDeleted(ticket.id)
  } catch (failure: any) {
    await askConfirm({
      eyebrow: 'Something went wrong',
      title: 'The ticket could not be deleted',
      message: failure?.data?.statusMessage ?? 'Please try again.',
      confirmLabel: 'OK',
    })
  } finally {
    deleting.value = null
  }
}

// ── Display ──────────────────────────────────────────────────────────────────

function isMe(name: string) {
  return normalizeDeckIdentityKey(name) === normalizeDeckIdentityKey(user.value ?? '')
}

const playerPortraits = import.meta.glob('../assets/img/*.webp', { eager: true, import: 'default' }) as Record<string, string>

function portrait(name: string) {
  return playerPortraits[`../assets/img/${name.toLowerCase()}.webp`] ?? null
}

const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
function formatDate(value?: string) {
  return value ? dateFormat.format(new Date(value)) : '—'
}

/** Filed on the same day as the ticket above it: the timeline shows that day once. */
function sameDayAsPrevious(index: number) {
  const previous = shownTickets.value[index - 1]
  return Boolean(previous) && formatDate(previous!.createdAt) === formatDate(shownTickets.value[index]!.createdAt)
}
</script>

<style lang="scss" scoped>
@use '~/components/tickets/ticket-tones' as *;

.tickets {
  max-width: 1100px;
  margin: 0 auto $spacing-12;
}

.tickets__head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: $spacing-3;
  margin-bottom: $spacing-4;
  padding-bottom: $spacing-2;
  border-bottom: 1px solid rgba($color-accent, 0.18);
}

.tickets__title {
  display: inline-flex;
  align-items: center;
  gap: $spacing-3;
  font-size: $font-size-xl;
}

.tickets__count {
  min-width: 26px;
  padding: 1px 8px;
  border-radius: $border-radius-full;
  background: rgba(255, 255, 255, 0.06);
  font-family: $font-family-ui;
  font-size: $font-size-sm;
  color: $color-text-muted;
  text-align: center;
}

.tickets__filters {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: $spacing-3 $spacing-4;
}

.tickets__filter {
  display: inline-flex;
  align-items: center;
  gap: $spacing-2;
}

.tickets__filter-label {
  @include ui-label(0.62rem);
  color: $color-text-muted;
}

.tickets__filter-select,
.tickets__filter-input {
  min-width: 10rem;
  padding: 6px 10px;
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

.tickets__status-toggle {
  @include sort-toggle-group;
}

.tickets__status-option {
  @include sort-toggle;

  &--on {
    @include sort-toggle-active;
  }
}

.tickets__new {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 7px 14px;
  @include button-major(0.7rem, 0.16em);

  span {
    font-size: 1rem;
    line-height: 1;
  }
}

.tickets__empty {
  padding: $spacing-6;
  border: 1px dashed $border-color;
  color: $color-text-muted;
  font-size: $font-size-sm;
  text-align: center;

  &--error {
    color: #e0605a;
  }
}

// One timeline, newest first: the day each ticket was filed.
.tickets__list {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: $spacing-3;
  list-style: none;

  &::before {
    content: '';
    position: absolute;
    top: $timeline-node-y;
    bottom: 0;
    left: $timeline-spine-x;
    width: 1px;
    background: linear-gradient(180deg, rgba($color-accent, 0.45), rgba($color-accent, 0.04));
  }
}

.tickets__entry {
  position: relative;
  display: grid;
  grid-template-columns: $timeline-date-width minmax(0, 1fr);
  gap: $spacing-4;

  // The diamond in the category's colour; green once the ticket is done.
  &--feature { --timeline-tone: #9a6cf0; }
  &--bug     { --timeline-tone: #e0605a; }
  &--rule    { --timeline-tone: #4cc3ff; }
  &--balance { --timeline-tone: #d08a2e; }
  &--other   { --timeline-tone: #8e877c; }
  &--done    { --timeline-tone: #{$ticket-done-tone}; }
}

// ── One ticket ───────────────────────────────────────────────────────────────

.ticket {
  --tone: #{$color-accent};
  position: relative;
  display: grid;
  grid-template-columns: 56px minmax(0, 1fr) auto;
  gap: $spacing-4;
  padding: $spacing-4;
  border: 1px solid $border-color;
  border-left: 3px solid color-mix(in srgb, var(--tone) 75%, transparent);
  background: #0b0908;
  cursor: pointer;
  transition: border-color $transition-fast, background $transition-fast, box-shadow $transition-fast;

  @include ticket-category-tones;

  &:hover,
  &:focus-visible {
    outline: none;
    border-color: color-mix(in srgb, var(--tone) 45%, $border-color);
    background: #100d0b;
    box-shadow: 0 0 0 1px color-mix(in srgb, var(--tone) 20%, transparent), 0 10px 24px -16px color-mix(in srgb, var(--tone) 60%, transparent);
  }

  // Done: a green edge and a faint green wash, so finished work stands out in the timeline.
  &--done {
    --tone: #{$ticket-done-tone};
    border-color: rgba($ticket-done-tone, 0.28);
    background:
      linear-gradient(90deg, rgba($ticket-done-tone, 0.09), rgba($ticket-done-tone, 0.015) 55%),
      #090a07;

    .ticket__title {
      color: color-mix(in srgb, $ticket-done-tone 35%, $color-text);
    }
  }
}

.ticket__portrait {
  align-self: start;
}

.ticket__main {
  display: flex;
  flex-direction: column;
  gap: $spacing-2;
  min-width: 0;
}

.ticket__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px $spacing-3;
}

.ticket__category,
.ticket__done,
.ticket__demo {
  padding: 1px 8px;
  border-radius: $border-radius-full;
  @include ui-label(0.6rem);
  letter-spacing: 0.14em;
}

.ticket__category {
  border: 1px solid color-mix(in srgb, var(--tone) 50%, transparent);
  color: var(--tone);

  // Done: the category steps back, the green Done chip leads.
  .ticket--done & {
    border-color: $border-color;
    color: $color-text-muted;
  }
}

.ticket__done {
  background: rgba($ticket-done-tone, 0.18);
  color: $ticket-done-tone;
}

.ticket__demo {
  border: 1px dashed $border-color-strong;
  color: $color-text-muted;
}

.ticket__by {
  margin-left: auto;
  font-size: $font-size-xs;
  color: $color-text-muted;
}

.ticket__title {
  font-family: $font-family-ui;
  font-size: $font-size-base;
  font-weight: $font-weight-semibold;
  color: $color-text;
  overflow-wrap: anywhere;
}

.ticket__excerpt,
.ticket__resolution {
  display: -webkit-box;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  font-size: $font-size-sm;
  line-height: 1.5;
  white-space: pre-line;
  overflow-wrap: anywhere;
}

.ticket__excerpt {
  color: $color-text-muted;
}

.ticket__resolution {
  padding: $spacing-2 $spacing-3;
  border-left: 2px solid $ticket-done-tone;
  background: rgba($ticket-done-tone, 0.07);
  color: $color-text;
}

.ticket__resolution-label {
  @include ui-label(0.6rem);
  letter-spacing: 0.12em;
  color: $ticket-done-tone;
}

.ticket__delete {
  align-self: start;
  width: 28px;
  height: 28px;
  border: 1px solid transparent;
  background: transparent;
  color: $color-text-muted;
  font-size: 1.25rem;
  line-height: 1;
  cursor: pointer;
  opacity: 0.55;
  transition: opacity $transition-fast, color $transition-fast, border-color $transition-fast;

  .ticket:hover &,
  &:focus-visible {
    opacity: 1;
  }

  &:hover,
  &:focus-visible {
    color: #e0605a;
    border-color: rgba(#e0605a, 0.5);
  }

  &:disabled {
    cursor: wait;
  }
}

@media (max-width: $breakpoint-md) {
  .tickets__filters {
    width: 100%;
  }

  .tickets__filter {
    flex: 1 1 100%;
  }

  .tickets__filter-label {
    flex: 0 0 3.5rem;
  }

  .tickets__filter-select,
  .tickets__filter-input {
    flex: 1;
    width: auto;
    min-width: 0;
  }

  .tickets__new {
    margin-left: auto;
  }

  .tickets__list::before {
    display: none;
  }

  .tickets__entry {
    grid-template-columns: 1fr;
    gap: $spacing-1;
  }

  .ticket {
    grid-template-columns: 40px minmax(0, 1fr) auto;
    gap: $spacing-3;
    padding: $spacing-3;
  }

  .ticket__portrait {
    --portrait-size: 40px !important;
  }

  .ticket__by {
    margin-left: 0;
    flex-basis: 100%;
  }
}
</style>
