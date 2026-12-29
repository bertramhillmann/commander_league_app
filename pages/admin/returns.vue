<template>
  <UITopMenu />

  <div class="page page--admin-returns">
    <div class="returns-shell">
      <AdminNav />

      <header class="returns-hero">
        <p class="returns-hero__eyebrow">Admin Controls</p>
        <h1 class="returns-hero__title">Returns</h1>
        <p class="returns-hero__subtitle">
          Players ask here to return a purchase from their shop history. Confirming refunds its L-Points and takes back what it brought:
          a bought card leaves the cardpool (and the player's decks, with its last copy), an upgrade takes a game changer / combo slot from every deck.
          A Looster can only be returned while no cards came out of it. Denying keeps the purchase. Either way the player is notified.
        </p>
      </header>

      <p v-if="actionMessage" class="form-msg" :class="`form-msg--${actionMessage.tone}`" role="status">{{ actionMessage.text }}</p>

      <section class="returns-card" aria-labelledby="returns-open-title">
        <h2 id="returns-open-title" class="returns-card__title">
          Open requests <span class="returns-card__count">{{ pending.length }}</span>
        </h2>

        <p v-if="error" class="returns-card__empty">Could not load the returns. Reload the page to try again.</p>
        <p v-else-if="loading && !loaded" class="returns-card__empty">Loading…</p>
        <p v-else-if="!pending.length" class="returns-card__empty">No return waits for a decision.</p>

        <ol v-else class="returns-list">
          <li v-for="entry in pending" :key="entry.id" class="return-entry">
            <span class="return-entry__icon" aria-hidden="true">↩</span>
            <div class="return-entry__body">
              <p class="return-entry__head">
                <NuxtLink :to="playerLink(entry.player)" class="return-entry__player">{{ displayName(entry.player) }}</NuxtLink>
                <span class="return-entry__item">{{ entry.purchase.name }}</span>
                <span v-if="entry.purchase.setName || entry.purchase.set" class="return-entry__set">
                  {{ entry.purchase.setName || entry.purchase.set.toUpperCase() }}
                </span>
                <time class="return-entry__time" :datetime="entry.requestedAt" :title="new Date(entry.requestedAt).toLocaleString()">
                  asked {{ formatTime(entry.requestedAt) }}
                </time>
              </p>
              <p class="return-entry__meta">
                <IconsLPointIcon :size="12" />{{ fmt(entry.purchase.cost) }} L-Pts<template v-if="entry.purchase.priceEuro > 0"> · {{ formatEuro(entry.purchase.priceEuro) }}</template>
                · bought {{ entry.purchase.date || 'on an unknown date' }}
              </p>
              <p class="return-entry__effect">If confirmed: {{ describeReturnEffect(entry.purchase, displayName(entry.player)) }}</p>
              <p v-if="entry.blocker" class="return-entry__blocker">{{ entry.blocker }} It cannot be confirmed as things stand.</p>
              <p v-if="entry.status === 'processing'" class="return-entry__blocker">Another admin is confirming it right now.</p>

              <div class="return-entry__actions">
                <button
                  type="button"
                  class="btn btn--confirm"
                  :disabled="Boolean(busyId) || Boolean(entry.blocker) || entry.status !== 'pending'"
                  @click="deciding = { entry, action: 'confirm' }"
                >
                  Confirm and refund
                </button>
                <button
                  type="button"
                  class="btn btn--ghost"
                  :disabled="Boolean(busyId) || entry.status !== 'pending'"
                  @click="openDeny(entry)"
                >
                  Deny
                </button>
              </div>
            </div>
          </li>
        </ol>
      </section>

      <section v-if="decided.length" class="returns-card" aria-labelledby="returns-decided-title">
        <h2 id="returns-decided-title" class="returns-card__title">Decided</h2>
        <ol class="returns-list">
          <li v-for="entry in decided" :key="entry.id" class="return-entry" :class="`return-entry--${entry.status}`">
            <span class="return-entry__icon" aria-hidden="true">{{ entry.status === 'confirmed' ? '✓' : '×' }}</span>
            <div class="return-entry__body">
              <p class="return-entry__head">
                <NuxtLink :to="playerLink(entry.player)" class="return-entry__player">{{ displayName(entry.player) }}</NuxtLink>
                <span class="return-entry__item">{{ entry.purchase.name }}</span>
                <span class="return-review" :class="`return-review--${entry.status}`">
                  {{ entry.status === 'confirmed' ? 'Refunded' : 'Denied' }}<template v-if="entry.decidedBy"> by {{ displayName(entry.decidedBy) }}</template>
                </span>
                <time v-if="entry.decidedAt" class="return-entry__time" :datetime="entry.decidedAt" :title="new Date(entry.decidedAt).toLocaleString()">
                  {{ formatTime(entry.decidedAt) }}
                </time>
              </p>
              <p class="return-entry__meta">
                <IconsLPointIcon :size="12" />{{ fmt(entry.purchase.cost) }} L-Pts · bought {{ entry.purchase.date || 'on an unknown date' }}
              </p>
              <p v-if="entry.note" class="return-entry__meta">“{{ entry.note }}”</p>
              <p v-if="entry.decks?.length" class="return-entry__meta">Left {{ entry.decks.length === 1 ? 'the deck' : 'the decks' }} {{ entry.decks.join(', ') }}</p>
            </div>
          </li>
        </ol>
      </section>
    </div>

    <AdminDialog
      id="admin-return-decide"
      :open="Boolean(deciding)"
      eyebrow="Please confirm"
      :title="deciding?.action === 'confirm' ? `Refund ${deciding.entry.purchase.name}?` : `Deny the return of ${deciding?.entry.purchase.name}?`"
      @close="busyId || (deciding = null)"
    >
      <template v-if="deciding?.action === 'confirm'">
        <p class="admin-dialog__note">
          {{ describeReturnEffect(deciding.entry.purchase, displayName(deciding.entry.player)) }}
          {{ displayName(deciding.entry.player) }} is notified.
        </p>
      </template>
      <template v-else-if="deciding">
        <p class="admin-dialog__note">
          The purchase stays in {{ displayName(deciding.entry.player) }}'s shop history, and they cannot ask again. They are notified.
        </p>
        <label class="deny-note">
          <span class="deny-note__label">Reason (optional, the player sees it)</span>
          <textarea v-model="denyNote" class="deny-note__input" rows="3" :maxlength="MAX_RETURN_NOTE_LENGTH" />
        </label>
      </template>
      <template #actions>
        <button type="button" class="btn btn--muted" :disabled="Boolean(busyId)" @click="deciding = null">Cancel</button>
        <button type="button" class="btn btn--primary" :disabled="Boolean(busyId)" @click="decide">
          <template v-if="deciding?.action === 'confirm'">{{ busyId ? 'Refunding…' : 'Confirm and refund' }}</template>
          <template v-else>{{ busyId ? 'Denying…' : 'Deny return' }}</template>
        </button>
      </template>
    </AdminDialog>
  </div>
</template>

<script setup lang="ts">
import { formatEuro } from '~/utils/prizePoolDebt'
import { describeReturnEffect, MAX_RETURN_NOTE_LENGTH, type ShopReturnEntry } from '~/utils/shopReturns'

definePageMeta({ middleware: [] })
useHead({ title: 'Returns · Admin' })

const { refreshSession, isAdmin } = useAuth()
await refreshSession()
if (!isAdmin.value) await navigateTo('/login')

const { displayName, ensureLoaded } = usePlayerNames()
await ensureLoaded()

const pending = ref<ShopReturnEntry[]>([])
const decided = ref<ShopReturnEntry[]>([])
const loading = ref(false)
const loaded = ref(false)
const error = ref(false)
let request = 0

async function load() {
  const current = ++request
  loading.value = true
  error.value = false
  try {
    const result = await $fetch<{ pending: ShopReturnEntry[], decided: ShopReturnEntry[] }>('/api/admin/returns')
    if (current !== request) return
    pending.value = result.pending
    decided.value = result.decided
    loaded.value = true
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

onMounted(() => void load())

// New requests arrive as notifications: show them here too.
const { notifications } = useRealtimeNotifications()
watch(() => notifications.value.filter((item) => item.type === 'shop.return-requested').length, (count, previous) => {
  if (count > (previous ?? 0)) void load()
})

// Decided in the admin popup, over this page.
const { decisions } = useAdminPopup()
watch(decisions, () => void load())

// ── Deciding ────────────────────────────────────────────────────────────────

const deciding = ref<{ entry: ShopReturnEntry, action: 'confirm' | 'deny' } | null>(null)
const denyNote = ref('')
const busyId = ref('')
const actionMessage = ref<{ tone: 'success' | 'error', text: string } | null>(null)

function openDeny(entry: ShopReturnEntry) {
  denyNote.value = ''
  deciding.value = { entry, action: 'deny' }
}

async function decide() {
  const target = deciding.value
  if (!target || busyId.value) return
  busyId.value = target.entry.id
  actionMessage.value = null
  const name = displayName(target.entry.player)
  try {
    await $fetch(`/api/admin/returns/${encodeURIComponent(target.entry.id)}/${target.action}`, {
      method: 'POST',
      ...(target.action === 'deny' ? { body: { note: denyNote.value } } : {}),
    })
    actionMessage.value = {
      tone: 'success',
      text: target.action === 'confirm'
        ? `Returned ${target.entry.purchase.name}: ${name} got ${fmt(target.entry.purchase.cost)} L-Points back.`
        : `Denied ${name}'s return of ${target.entry.purchase.name}.`,
    }
  } catch (failure: any) {
    actionMessage.value = { tone: 'error', text: failure?.data?.statusMessage ?? 'That did not work. Try again.' }
  } finally {
    busyId.value = ''
    deciding.value = null
    void load()
  }
}

// ── Formatting ──────────────────────────────────────────────────────────────

function playerLink(player: string) {
  return `/players/${encodeURIComponent(player)}?tab=shop`
}

function fmt(value: number) {
  return Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/\.?0+$/, '')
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
$denied-color: #e0605a;

.returns-shell {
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

.returns-hero,
.returns-card {
  background: rgba($color-bg-card, 0.58);
  backdrop-filter: blur(10px);
  box-shadow: $shadow-md;
}

.returns-hero {
  padding: $spacing-6;
}

.returns-hero__eyebrow {
  margin: 0 0 $spacing-2;
  font-size: 11px;
  font-weight: $font-weight-semibold;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: rgba($color-primary-light, 0.8);
}

.returns-hero__title {
  margin: 0;
  color: $color-accent;
}

.returns-hero__subtitle {
  max-width: 720px;
  margin: $spacing-2 0 0;
  color: $color-text-muted;
}

.returns-card {
  display: flex;
  flex-direction: column;
  gap: $spacing-3;
  padding: $spacing-4;
}

.returns-card__title {
  margin: 0;
  font-size: $font-size-lg;
}

.returns-card__count {
  margin-left: $spacing-2;
  color: $color-text-muted;
  font-size: $font-size-sm;
}

.returns-card__empty {
  color: $color-text-muted;
}

.returns-list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.return-entry {
  display: flex;
  gap: $spacing-3;
  padding: $spacing-3 0;
  border-bottom: 1px solid $border-color;

  &:last-child {
    border-bottom: 0;
  }
}

.return-entry__icon {
  flex: none;
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border: 1px solid rgba($color-warning, 0.6);
  color: $color-warning;
  font-weight: $font-weight-semibold;

  .return-entry--confirmed & {
    border-color: rgba($color-success, 0.6);
    color: $color-success;
  }

  .return-entry--denied & {
    border-color: rgba($denied-color, 0.6);
    color: $denied-color;
  }
}

.return-entry__body {
  flex: 1;
  min-width: 0;
}

.return-entry__head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px $spacing-3;
  margin: 0;
}

.return-entry__player {
  color: $color-accent;
  font-family: $font-family-ui;
  font-weight: $font-weight-semibold;
  text-decoration: none;

  &:hover,
  &:focus-visible {
    text-decoration: underline;
  }
}

.return-entry__item {
  color: $color-text;
  font-weight: $font-weight-semibold;
}

.return-entry__set {
  @include ui-label(0.62rem);
  color: $color-text-muted;
}

.return-entry__time {
  margin-left: auto;
  color: $color-text-muted;
  font-size: $font-size-xs;
  white-space: nowrap;
}

.return-entry__meta,
.return-entry__effect {
  margin: $spacing-1 0 0;
  color: $color-text-muted;
  font-size: $font-size-sm;
}

.return-entry__blocker {
  margin: $spacing-1 0 0;
  color: $color-warning;
  font-size: $font-size-sm;
}

.return-entry__actions {
  display: flex;
  flex-wrap: wrap;
  gap: $spacing-2;
  margin-top: $spacing-2;
}

.return-review {
  @include ui-label(0.6rem);
  white-space: nowrap;

  &--confirmed {
    color: $color-success;
  }

  &--denied {
    color: $denied-color;
  }
}

.deny-note {
  display: flex;
  flex-direction: column;
  gap: $spacing-1;
  margin-top: $spacing-3;
}

.deny-note__label {
  @include ui-label(0.62rem);
  color: $color-text-muted;
}

.deny-note__input {
  width: 100%;
  padding: $spacing-2;
  border: 1px solid $border-color-strong;
  background: rgba($color-bg-elevated, 0.68);
  color: $color-text;
  font: inherit;
  font-size: $font-size-sm;
  resize: vertical;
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

.btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.form-msg {
  margin: 0;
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
</style>
