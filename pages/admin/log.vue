<template>
  <UITopMenu />

  <div class="page page--admin-log">
    <div class="log-shell">
      <AdminNav />

      <header class="log-hero">
        <p class="log-hero__eyebrow">Admin Controls</p>
        <h1 class="log-hero__title">Cardpool Log</h1>
        <p class="log-hero__subtitle">
          Irregular cards players add, Event-Set boosters from league drafts and sealed events, cards past the size of a player's starting display, and cards they remove from their cardpools by hand.
          Every admin is notified as it happens. Hover a card to see it. Confirm a card to make it playable, or decline it to take it out of the player's cardpool. When an entry holds several open cards, you can decide them all at once.
        </p>
        <div v-if="alertState !== 'unsupported'" class="log-hero__alerts">
          <button v-if="alertState === 'default'" type="button" class="btn btn--muted" @click="enableAlerts">
            Turn on desktop alerts
          </button>
          <span v-else-if="alertState === 'granted'" class="log-hero__alert-note">Desktop alerts are on: new entries show while this site is in the background.</span>
          <span v-else class="log-hero__alert-note">Desktop alerts are blocked in this browser's site settings.</span>
        </div>
      </header>

      <section class="log-card" aria-label="Cardpool log">
        <div class="log-filters" role="group" aria-label="Show">
          <button
            v-for="option in kindOptions"
            :key="option.value"
            type="button"
            class="log-filters__button"
            :class="{ 'log-filters__button--active': kind === option.value }"
            :aria-pressed="kind === option.value"
            @click="kind = option.value"
          >
            {{ option.label }}
          </button>
        </div>

        <p v-if="actionMessage" class="form-msg" :class="`form-msg--${actionMessage.tone}`" role="status">{{ actionMessage.text }}</p>

        <p v-if="error" class="log-card__empty">Could not load the log. Reload the page to try again.</p>
        <p v-else-if="!entries.length && !loading" class="log-card__empty">Nothing logged yet.</p>

        <ol
          v-else
          class="log-list"
          @mouseover="onPreviewOver"
          @mousemove="onPreviewMove"
          @mouseleave="hidePreview"
          @focusin="onPreviewOver"
          @focusout="hidePreview"
        >
          <li v-for="entry in entries" :key="entry.id" class="log-entry" :class="`log-entry--${entry.kind === 'cards.removed' ? 'removed' : 'irregular'}`">
            <!-- Overshoot entries look like irregular ones: their extra copies are irregular until decided. -->
            <span class="log-entry__icon" aria-hidden="true">{{ entry.kind === 'cards.removed' ? '−' : '!' }}</span>
            <div class="log-entry__body">
              <p class="log-entry__head">
                <NuxtLink :to="`/players/${encodeURIComponent(entry.player)}?tab=cardpool`" class="log-entry__player">{{ displayName(entry.player) }}</NuxtLink>
                <span class="log-entry__kind">{{ ADMIN_LOG_KIND_LABELS[entry.kind] }}</span>
                <span v-if="entry.via" class="log-entry__via">via {{ ADMIN_LOG_VIA_LABELS[entry.via] }}</span>
                <time class="log-entry__time" :datetime="entry.createdAt" :title="new Date(entry.createdAt).toLocaleString()">{{ formatTime(entry.createdAt) }}</time>
              </p>
              <p v-if="entry.eventSet" class="log-entry__decks">
                Event-Set of {{ entry.eventSet.label }}: booster {{ entry.eventSet.booster }} of {{ entry.eventSet.boosters }}.
              </p>
              <p v-if="entry.display" class="log-entry__decks">
                Starting display {{ entry.display.setName || entry.display.set.toUpperCase() }}: {{ entry.display.boosters }} boosters, {{ entry.display.expectedCards }} cards. These copies came past that.
              </p>
              <ul class="log-entry__cards">
                <li v-for="card in entry.cards" :key="card.name" class="log-entry__card">
                  <span class="log-entry__card-name">
                    <span v-if="card.quantity > 1" class="log-entry__qty">{{ card.quantity }}×</span>
                    <a
                      :href="scryfallUrl(card.name)"
                      target="_blank"
                      rel="noopener"
                      class="log-entry__card-link"
                      :class="{ 'log-entry__card-link--unknown': cardData.get(cardNameKey(card.name)) === null }"
                      :data-preview-name="card.name"
                    >{{ card.name }}</a>
                  </span>

                  <template v-if="isReviewableLogKind(entry.kind)">
                    <span v-if="card.review" class="log-review" :class="`log-review--${card.review.status}`" :title="new Date(card.review.at).toLocaleString()">
                      {{ card.review.status === 'confirmed' ? '✓ Confirmed' : '× Declined' }} by {{ displayName(card.review.by) }}
                    </span>
                    <span v-else-if="card.irregularNow" class="log-entry__actions">
                      <button
                        type="button"
                        class="btn btn--confirm"
                        :disabled="Boolean(busyKey)"
                        @click="confirmCard(entry.player, card.name)"
                      >
                        {{ busyKey === actionKey(entry.player, card.name) ? 'Confirming…' : 'Confirm' }}
                      </button>
                      <button
                        type="button"
                        class="btn btn--ghost"
                        :disabled="Boolean(busyKey)"
                        @click="declining = { player: entry.player, cards: [{ name: card.name, copies: card.irregularNow }] }"
                      >
                        Decline
                      </button>
                    </span>
                    <span v-else class="log-review log-review--gone">No pending copy left</span>
                  </template>
                </li>
              </ul>
              <div v-if="openCards(entry).length > 1" class="log-entry__bulk">
                <span class="log-entry__bulk-label">{{ openCards(entry).length }} cards wait for a decision</span>
                <span class="log-entry__actions">
                  <button
                    type="button"
                    class="btn btn--confirm"
                    :disabled="Boolean(busyKey)"
                    @click="confirmAll(entry)"
                  >
                    {{ busyKey === bulkKey(entry) && !declining ? 'Confirming…' : `Confirm all ${openCards(entry).length}` }}
                  </button>
                  <button
                    type="button"
                    class="btn btn--ghost"
                    :disabled="Boolean(busyKey)"
                    @click="declining = { player: entry.player, cards: openCards(entry).map((card) => ({ name: card.name, copies: card.irregularNow ?? 0 })), key: bulkKey(entry) }"
                  >
                    Decline all {{ openCards(entry).length }}
                  </button>
                </span>
              </div>
              <p v-if="entry.decks?.length" class="log-entry__decks">Left {{ entry.decks.length === 1 ? 'the deck' : 'the decks' }} {{ entry.decks.join(', ') }}</p>
            </div>
          </li>
        </ol>

        <div v-if="more || loading" class="log-card__more">
          <button type="button" class="btn btn--muted" :disabled="loading" @click="loadMore">
            {{ loading ? 'Loading…' : 'Show older entries' }}
          </button>
        </div>
      </section>
    </div>

    <AdminDialog
      id="admin-log-decline"
      :open="Boolean(declining)"
      eyebrow="Please confirm"
      :title="declining && declining.cards.length > 1 ? `Decline ${declining.cards.length} cards?` : `Decline ${declining?.cards[0]?.name}?`"
      @close="busyKey || (declining = null)"
    >
      <p v-if="declining && declining.cards.length > 1" class="admin-dialog__note">
        The irregular copies of these cards leave {{ displayName(declining.player) }}'s cardpool:
        {{ describeLogCards(declining.cards.map((card) => ({ name: card.name, quantity: card.copies }))) }}.
        Confirmed copies stay. A card with no copy left also leaves their decks. {{ displayName(declining.player) }} is notified once.
      </p>
      <p v-else class="admin-dialog__note">
        {{ declining?.cards[0]?.copies === 1 ? 'The irregular copy' : `All ${declining?.cards[0]?.copies} irregular copies` }} of {{ declining?.cards[0]?.name }}
        leave {{ declining ? displayName(declining.player) : '' }}'s cardpool. Confirmed copies stay.
        If no copy is left, the card also leaves their decks. {{ declining ? displayName(declining.player) : '' }} is notified.
      </p>
      <template #actions>
        <button type="button" class="btn btn--muted" :disabled="Boolean(busyKey)" @click="declining = null">Cancel</button>
        <button type="button" class="btn btn--primary" :disabled="Boolean(busyKey)" @click="declineCard">
          {{ busyKey ? 'Declining…' : 'Decline and remove' }}
        </button>
      </template>
    </AdminDialog>

    <Teleport to="body">
      <img
        v-if="preview.url"
        :src="preview.url"
        alt=""
        class="log-preview"
        :style="{ left: `${preview.x}px`, top: `${preview.y}px` }"
      />
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import {
  ADMIN_LOG_KIND_LABELS,
  ADMIN_LOG_VIA_LABELS,
  describeLogCards,
  isReviewableLogKind,
  type AdminLogEntry,
  type AdminLogKind,
} from '~/utils/adminLog'
import { cardNameKey } from '~/utils/cardpool'
import { cardIdentifierKey, fetchCardsByIdentifiers, getCardImageUrl, type ScryfallCard } from '~/services/scryfallService'

type LogPage = { entries: AdminLogEntry[], more: boolean }

definePageMeta({ middleware: [] })
useHead({ title: 'Cardpool Log · Admin' })

const { refreshSession, isAdmin } = useAuth()
await refreshSession()
if (!isAdmin.value) await navigateTo('/login')

const { displayName, ensureLoaded } = usePlayerNames()
await ensureLoaded()

const kindOptions: Array<{ value: AdminLogKind | '', label: string }> = [
  { value: '', label: 'Everything' },
  { value: 'cards.irregular-added', label: ADMIN_LOG_KIND_LABELS['cards.irregular-added'] },
  { value: 'cards.event-set-added', label: ADMIN_LOG_KIND_LABELS['cards.event-set-added'] },
  { value: 'cards.initial-overshoot', label: ADMIN_LOG_KIND_LABELS['cards.initial-overshoot'] },
  { value: 'cards.removed', label: ADMIN_LOG_KIND_LABELS['cards.removed'] },
]
const kind = ref<AdminLogKind | ''>('')
const entries = ref<AdminLogEntry[]>([])
const more = ref(false)
const loading = ref(false)
const error = ref(false)
let request = 0

async function load(append: boolean) {
  const current = ++request
  loading.value = true
  error.value = false
  try {
    const before = append ? entries.value[entries.value.length - 1]?.id : undefined
    const page = await $fetch<LogPage>('/api/admin/log', {
      query: { ...(kind.value ? { kind: kind.value } : {}), ...(before ? { before } : {}) },
    })
    if (current !== request) return
    entries.value = append ? [...entries.value, ...page.entries] : page.entries
    more.value = page.more
  } catch (failure: any) {
    if (current !== request) return
    error.value = true
    if (failure?.statusCode === 403 || failure?.statusCode === 401) {
      await refreshSession()
      if (!isAdmin.value) await navigateTo('/login')
    }
  } finally {
    if (current === request) loading.value = false
  }
}

function loadMore() {
  void load(true)
}

watch(kind, () => void load(false))

// New entries arrive as notifications: show them here too.
const { notifications } = useRealtimeNotifications()
watch(() => notifications.value.filter((item) => item.type === 'admin.log').length, (count, previous) => {
  if (count > (previous ?? 0)) void load(false)
})

// Decided in the admin popup, over this page.
const { decisions } = useAdminPopup()
watch(decisions, () => void load(false))

// System notifications for new entries while the site is in the background (see useRealtimeNotifications).
const alertState = ref<NotificationPermission | 'unsupported'>('unsupported')
async function enableAlerts() {
  if (typeof Notification === 'undefined') return
  alertState.value = await Notification.requestPermission()
}

onMounted(() => {
  void load(false)
  alertState.value = typeof Notification === 'undefined' ? 'unsupported' : Notification.permission
})

// ── Card data and the hover preview ──────────────────────────────────────────

/** Card data by card name key: null when Scryfall has no such card. */
const cardData = ref(new Map<string, ScryfallCard | null>())

watch(entries, async (current) => {
  const wanted = [...new Map(current.flatMap((entry) => entry.cards)
    .map((card) => [cardNameKey(card.name), card.name])).entries()]
    .filter(([key]) => !cardData.value.has(key))
  if (!wanted.length) return
  const loaded = await fetchCardsByIdentifiers(wanted.map(([, name]) => ({ name }))).catch(() => new Map<string, ScryfallCard | null>())
  const next = new Map(cardData.value)
  for (const [key, name] of wanted) next.set(key, loaded.get(cardIdentifierKey({ name })) ?? null)
  cardData.value = next
})

function scryfallUrl(name: string) {
  return cardData.value.get(cardNameKey(name))?.scryfall_uri
    ?? `https://scryfall.com/search?q=${encodeURIComponent(`!"${name}"`)}`
}

const preview = reactive({ url: '', x: 0, y: 0 })
const PREVIEW_WIDTH = 260
const PREVIEW_HEIGHT = Math.round(PREVIEW_WIDTH * 88 / 63)

function placePreview(x: number, y: number) {
  const right = x + 20
  preview.x = right + PREVIEW_WIDTH > window.innerWidth ? Math.max(8, x - 20 - PREVIEW_WIDTH) : right
  preview.y = Math.min(Math.max(y - PREVIEW_HEIGHT / 2, 8), Math.max(window.innerHeight - PREVIEW_HEIGHT - 8, 8))
}

function onPreviewOver(event: MouseEvent | FocusEvent) {
  const target = (event.target as HTMLElement | null)?.closest<HTMLElement>('[data-preview-name]')
  const card = target ? cardData.value.get(cardNameKey(target.dataset.previewName ?? '')) : null
  preview.url = (card && getCardImageUrl(card, 'normal')) || ''
  if (!preview.url || !target) return
  if (event instanceof MouseEvent) {
    placePreview(event.clientX, event.clientY)
  } else {
    const box = target.getBoundingClientRect()
    placePreview(box.right, box.top + box.height / 2)
  }
}

function onPreviewMove(event: MouseEvent) {
  if (preview.url) placePreview(event.clientX, event.clientY)
}

function hidePreview() {
  preview.url = ''
}

// ── Confirming and declining irregular cards ─────────────────────────────────

type ReviewResult = { cards: Array<{ name: string, copies: number }>, skipped: string[] }

const busyKey = ref('')
/** The cards about to be declined: one card, or every open card of an entry (with that entry's key). */
const declining = ref<{ player: string, cards: Array<{ name: string, copies: number }>, key?: string } | null>(null)
const actionMessage = ref<{ tone: 'success' | 'error', text: string } | null>(null)
const { user } = useAuth()

const actionKey = (player: string, card: string) => `${player}\n${cardNameKey(card)}`
const bulkKey = (entry: AdminLogEntry) => `entry\n${entry.id}`

/** An entry's cards that still wait for a decision. */
function openCards(entry: AdminLogEntry) {
  if (!isReviewableLogKind(entry.kind)) return []
  return entry.cards.filter((card) => !card.review && card.irregularNow)
}

/** The decision shows on every open irregular entry of those cards, as the server records it. */
function markReviewed(player: string, cards: string[], status: 'confirmed' | 'declined') {
  const keys = new Set(cards.map(cardNameKey))
  const at = new Date().toISOString()
  entries.value = entries.value.map((entry) => {
    if (!isReviewableLogKind(entry.kind) || entry.player !== player) return entry
    if (!entry.cards.some((item) => keys.has(cardNameKey(item.name)))) return entry
    return {
      ...entry,
      cards: entry.cards.map((item) => !keys.has(cardNameKey(item.name)) ? item : {
        ...item,
        irregularNow: 0,
        review: item.review ?? { status, by: user.value ?? '', at },
      }),
    }
  })
}

function successText(player: string, cards: string[], status: 'confirmed' | 'declined') {
  const name = displayName(player)
  if (cards.length === 1) {
    return status === 'confirmed'
      ? `Confirmed ${cards[0]} for ${name}. It can go into decks now.`
      : `Declined ${cards[0]}: it left ${name}'s cardpool.`
  }
  return status === 'confirmed'
    ? `Confirmed ${cards.length} cards for ${name}. They can go into decks now.`
    : `Declined ${cards.length} cards: they left ${name}'s cardpool.`
}

async function reviewCards(player: string, cards: string[], status: 'confirmed' | 'declined', key: string) {
  if (busyKey.value || !cards.length) return
  busyKey.value = key
  actionMessage.value = null
  try {
    const action = status === 'confirmed' ? 'confirm' : 'decline'
    const body = cards.length === 1 ? { cardName: cards[0] } : { cardNames: cards }
    const result = await $fetch<ReviewResult>(`/api/players/${encodeURIComponent(player)}/cardpool/${action}`, { method: 'POST', body })
    const decided = result.cards?.map((card) => card.name) ?? cards
    markReviewed(player, decided, status)
    const skipped = result.skipped?.length
      ? ` ${result.skipped.length === 1 ? `${result.skipped[0]} had` : `${result.skipped.length} cards had`} no irregular copy left.`
      : ''
    actionMessage.value = { tone: 'success', text: successText(player, decided, status) + skipped }
    // Someone else decided some of them meanwhile, or the player removed them: show the current state.
    if (result.skipped?.length) void load(false)
  } catch (failure: any) {
    actionMessage.value = { tone: 'error', text: failure?.data?.statusMessage ?? 'That did not work. Try again.' }
    if (failure?.statusCode === 400) void load(false)
  } finally {
    busyKey.value = ''
  }
}

function confirmCard(player: string, card: string) {
  void reviewCards(player, [card], 'confirmed', actionKey(player, card))
}

function confirmAll(entry: AdminLogEntry) {
  void reviewCards(entry.player, openCards(entry).map((card) => card.name), 'confirmed', bulkKey(entry))
}

async function declineCard() {
  const target = declining.value
  if (!target) return
  const names = target.cards.map((card) => card.name)
  await reviewCards(target.player, names, 'declined', target.key ?? actionKey(target.player, names[0] ?? ''))
  declining.value = null
}

function formatTime(value: string) {
  const date = new Date(value)
  const sameDay = date.toDateString() === new Date().toDateString()
  return sameDay
    ? date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
    : date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
}
</script>

<style lang="scss" scoped>
$removed-color: #e0605a;

.log-shell {
  max-width: 1100px;
  margin: 0 auto;
  padding: $spacing-6 $spacing-6 $spacing-12;
  display: flex;
  flex-direction: column;
  gap: $spacing-6;

  @media (max-width: 760px) {
    padding-inline: $spacing-3;
  }
}

.log-hero,
.log-card {
  background: rgba($color-bg-card, 0.58);
  backdrop-filter: blur(10px);
  box-shadow: $shadow-md;
}

.log-hero {
  padding: $spacing-6;
}

.log-hero__eyebrow {
  margin: 0 0 $spacing-2;
  font-size: 11px;
  font-weight: $font-weight-semibold;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: rgba($color-primary-light, 0.8);
}

.log-hero__title {
  margin: 0;
  color: $color-accent;
}

.log-hero__subtitle {
  max-width: 720px;
  margin: $spacing-2 0 0;
  color: $color-text-muted;
}

.log-hero__alerts {
  margin-top: $spacing-4;
}

.log-hero__alert-note {
  color: $color-text-muted;
  font-size: $font-size-sm;
}

.log-card {
  display: flex;
  flex-direction: column;
  gap: $spacing-4;
  padding: $spacing-4;
}

.log-card__empty {
  color: $color-text-muted;
}

.log-card__more {
  display: flex;
  justify-content: center;
}

.log-filters {
  display: flex;
  flex-wrap: wrap;
  gap: $spacing-2;
}

.log-filters__button {
  padding: 4px 12px;
  border: 1px solid $border-color-strong;
  background: transparent;
  color: $color-text-muted;
  cursor: pointer;
  @include ui-label(0.65rem);
  transition: color $transition-fast, border-color $transition-fast, background $transition-fast;

  &:hover,
  &:focus-visible {
    color: $color-text;
    outline: none;
  }

  &--active {
    border-color: rgba($color-accent, 0.7);
    background: rgba($color-accent, 0.1);
    color: $color-accent;
  }
}

.log-list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.log-entry {
  display: flex;
  gap: $spacing-3;
  padding: $spacing-3 0;
  border-bottom: 1px solid $border-color;

  &:last-child {
    border-bottom: 0;
  }
}

.log-entry__icon {
  flex: none;
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border: 1px solid rgba($color-warning, 0.6);
  color: $color-warning;
  font-weight: $font-weight-semibold;

  .log-entry--removed & {
    border-color: rgba($removed-color, 0.6);
    color: $removed-color;
  }
}

.log-entry__body {
  flex: 1;
  min-width: 0;
}

.log-entry__head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px $spacing-3;
  margin: 0;
}

.log-entry__player {
  color: $color-accent;
  font-family: $font-family-ui;
  font-weight: $font-weight-semibold;
  text-decoration: none;

  &:hover,
  &:focus-visible {
    text-decoration: underline;
  }
}

.log-entry__kind {
  @include ui-label(0.62rem);
  color: $color-warning;

  .log-entry--removed & {
    color: $removed-color;
  }
}

.log-entry__via {
  color: $color-text-muted;
  font-size: $font-size-xs;
}

.log-entry__time {
  margin-left: auto;
  color: $color-text-muted;
  font-size: $font-size-xs;
  white-space: nowrap;
}

.log-entry__cards {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: $spacing-2 0 0;
  padding: 0;
  list-style: none;
  color: $color-text;
  font-size: $font-size-sm;
}

.log-entry__card {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px $spacing-3;
  min-height: 32px;
}

.log-entry__card-name {
  min-width: 0;
}

.log-entry__card-link {
  color: $color-text;
  text-decoration: underline;
  text-decoration-color: rgba($color-accent, 0.4);
  text-underline-offset: 3px;

  &:hover,
  &:focus-visible {
    color: $color-accent;
    text-decoration-color: $color-accent;
    outline: none;
  }

  // Scryfall knows no such card (the reason to look closely).
  &--unknown {
    text-decoration-style: dashed;
    text-decoration-color: rgba($removed-color, 0.7);
  }
}

.log-entry__actions {
  display: inline-flex;
  gap: $spacing-2;
}

.log-entry__bulk {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px $spacing-3;
  margin-top: $spacing-2;
  padding-top: $spacing-2;
  border-top: 1px dashed $border-color;
}

.log-entry__bulk-label {
  @include ui-label(0.6rem);
  color: $color-text-muted;
}

.log-review {
  @include ui-label(0.6rem);
  white-space: nowrap;

  &--confirmed {
    color: $color-success;
  }

  &--declined {
    color: $removed-color;
  }

  &--gone {
    color: $color-text-muted;
  }
}

.log-preview {
  position: fixed;
  z-index: 1400;
  width: 260px;
  aspect-ratio: 63 / 88;
  border-radius: 13px;
  box-shadow: 0 18px 48px rgba(0, 0, 0, 0.6);
  pointer-events: none;
}

.log-entry__qty {
  color: $color-text-muted;
}

.log-entry__decks {
  margin: $spacing-1 0 0;
  color: $color-text-muted;
  font-size: $font-size-xs;
}

.btn {
  appearance: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 8px 14px;
  border: 1px solid transparent;
  border-radius: $border-radius-md;
  font: inherit;
  font-size: $font-size-sm;
  font-weight: $font-weight-semibold;
  white-space: nowrap;
  cursor: pointer;
}

.btn--muted {
  background: rgba($color-bg-elevated, 0.68);
  border-color: rgba($border-color, 0.75);
  color: $color-text-muted;
}

.btn--confirm {
  padding: 5px 12px;
  background: rgba($color-success, 0.14);
  border-color: rgba($color-success, 0.5);
  color: $color-success;
}

.btn--ghost {
  padding: 5px 12px;
  background: transparent;
  border-color: rgba($color-danger, 0.45);
  color: $color-danger;
}

.btn--primary {
  background: $color-primary;
  border-color: rgba($color-primary-light, 0.4);
  color: $color-text;
}

.form-msg {
  padding: $spacing-3 $spacing-4;
  font-size: $font-size-sm;
  font-weight: $font-weight-semibold;
}

.form-msg--success {
  border: 1px solid rgba($color-success, 0.3);
  background: rgba($color-success, 0.12);
  color: $color-success;
}

.form-msg--error {
  border: 1px solid rgba($color-danger, 0.3);
  background: rgba($color-danger, 0.12);
  color: $color-danger;
}

.btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}
</style>
