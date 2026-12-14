<template>
  <div ref="root" class="user-menu">
    <button
      type="button"
      class="user-menu__trigger"
      :class="{ 'user-menu__trigger--open': open }"
      :aria-expanded="open"
      aria-haspopup="menu"
      aria-controls="user-menu-panel"
      :aria-label="`${shownName} — open player menu${mustChangePassword ? ' (password change required)' : ''}`"
      @click="open = !open"
    >
      <PlayersPlayerPortrait
        v-if="portraitUrl"
        :name="user ?? ''"
        :src="portraitUrl"
        :size="38"
        class="user-menu__avatar"
      />
      <span class="user-menu__name">{{ shownName }}</span>
      <span v-if="openTrades.length" class="user-menu__dot" :aria-label="`${openTrades.length} open trades`">{{ openTrades.length }}</span>
      <span v-if="mustChangePassword" class="user-menu__dot user-menu__dot--alert" aria-hidden="true">!</span>
      <span class="user-menu__chevron" aria-hidden="true">{{ open ? '▴' : '▾' }}</span>
    </button>

    <Transition name="user-menu-pop">
      <div v-if="open" id="user-menu-panel" class="user-menu__panel" role="menu" :aria-label="`${shownName}'s menu`">
        <span class="user-menu__corner user-menu__corner--tl" aria-hidden="true" />
        <span class="user-menu__corner user-menu__corner--br" aria-hidden="true" />

        <NuxtLink
          v-for="link in links"
          :key="link.tab"
          :to="link.to"
          class="user-menu__item"
          :class="{ 'user-menu__item--active': isActive(link.tab) }"
          role="menuitem"
          @click="open = false"
        >
          {{ link.label }}
        </NuxtLink>

        <button
          type="button"
          class="user-menu__item user-menu__item--toggle"
          :class="{ 'user-menu__item--expanded': tradesExpanded }"
          role="menuitem"
          :aria-expanded="tradesExpanded"
          aria-controls="user-menu-trades"
          @click="tradesExpanded = !tradesExpanded"
        >
          My Open Trades
          <span v-if="openTrades.length" class="user-menu__badge">{{ openTrades.length }}</span>
          <span class="user-menu__item-chevron" aria-hidden="true">{{ tradesExpanded ? '▴' : '▾' }}</span>
        </button>

        <div v-if="tradesExpanded" id="user-menu-trades" class="user-menu__trades">
          <p v-if="!openTrades.length" class="user-menu__empty">
            No open trades. Right-click a card in another player's cardpool to ask for it.
          </p>

          <ul v-else class="user-menu__list">
            <li v-for="trade in sortedTrades" :key="trade.id">
              <button type="button" class="menu-trade" @click="openFromMenu(trade.id)">
                <PlayersPlayerPortrait :name="counterpart(trade)" :src="portrait(counterpart(trade))" :size="32" alt="" />
                <span class="menu-trade__body">
                  <span class="menu-trade__title">
                    <span class="menu-trade__direction" aria-hidden="true">{{ isOutgoing(trade) ? '→' : '←' }}</span>
                    {{ isOutgoing(trade) ? `You asked ${displayName(trade.owner)}` : `${displayName(trade.requester)} asked you` }}
                  </span>
                  <span class="menu-trade__cards">
                    You get {{ cardsFor(trade).get }} · you give {{ cardsFor(trade).give }}
                  </span>
                </span>
                <span class="menu-trade__status" :class="`menu-trade__status--${statusOf(trade).tone}`">{{ statusOf(trade).label }}</span>
              </button>
            </li>
          </ul>

          <NuxtLink to="/trades" class="user-menu__all" @click="open = false">
            All trades <span aria-hidden="true">→</span>
          </NuxtLink>
        </div>

        <!-- Camera permission, for scanning cards into the cardpool. -->
        <button
          type="button"
          class="user-menu__item user-menu__camera"
          :class="`user-menu__camera--${cameraAccess}`"
          role="menuitem"
          :disabled="cameraRequesting || cameraAccess === 'granted' || cameraAccess === 'unsupported'"
          aria-describedby="user-menu-camera-hint"
          @click="requestCameraAccess"
        >
          <svg class="user-menu__camera-icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 8.5h3l1.6-2.5h6.8L17 8.5h3v10H4z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" />
            <circle cx="12" cy="13.2" r="3.4" fill="none" stroke="currentColor" stroke-width="1.5" />
          </svg>
          <span class="user-menu__camera-text">
            <span>{{ cameraRequesting ? 'Asking for camera…' : cameraLabel }}</span>
            <small id="user-menu-camera-hint" class="user-menu__camera-hint">{{ cameraHint }}</small>
          </span>
          <span v-if="cameraAccess === 'granted'" class="user-menu__camera-state" aria-hidden="true">✓</span>
        </button>

        <NuxtLink
          to="/account"
          class="user-menu__item user-menu__account"
          :class="{ 'user-menu__item--active': route.path === '/account' }"
          role="menuitem"
          @click="open = false"
        >
          My account
          <span v-if="mustChangePassword" class="user-menu__badge user-menu__badge--alert">New password needed</span>
        </NuxtLink>
      </div>
    </Transition>
  </div>
</template>

<script setup lang="ts">
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import { formatPlayerName } from '~/utils/playerNames'
import type { TradeRecord } from '~/utils/cardpool'

type ProfileTab = 'commanders' | 'cardpool' | 'shop'

const route = useRoute()
const { user, displayName: ownDisplayName, mustChangePassword } = useAuth()
const { displayName } = usePlayerNames()
const shownName = computed(() => ownDisplayName.value || user.value || '')
const { openTrades } = useOpenTrades()
const { openTrade, lastChanged } = useTradeDialog()
const {
  access: cameraAccess,
  requesting: cameraRequesting,
  label: cameraLabel,
  hint: cameraHint,
  refresh: refreshCameraAccess,
  requestAccess: requestCameraAccess,
} = useCameraAccess()

const open = ref(false)
const tradesExpanded = ref(false)
const root = ref<HTMLElement | null>(null)

const profilePath = computed(() =>
  user.value ? `/players/${encodeURIComponent(formatPlayerName(user.value))}` : '/players',
)

const links = computed(() => [
  { tab: 'commanders' as ProfileTab, label: 'My Commanders', to: profilePath.value },
  { tab: 'cardpool' as ProfileTab, label: 'My Cardpool', to: { path: profilePath.value, query: { tab: 'cardpool' } } },
  { tab: 'shop' as ProfileTab, label: 'My Shop History', to: { path: profilePath.value, query: { tab: 'shop' } } },
])

function isActive(tab: ProfileTab) {
  if (route.path !== profilePath.value) return false
  const current = typeof route.query.tab === 'string' ? route.query.tab : 'commanders'
  return current === tab
}

const playerPortraits = import.meta.glob('../../assets/img/*.png', { eager: true, import: 'default' }) as Record<string, string>

function portrait(name: string) {
  return playerPortraits[`../../assets/img/${name.toLowerCase()}.png`] ?? null
}

const portraitUrl = computed(() => (user.value ? portrait(user.value) : null))

// The dialog changed a trade: keep the list in step without waiting for a refetch.
watch(lastChanged, (changed) => {
  if (!changed) return
  const rest = openTrades.value.filter((trade) => trade.id !== changed.id)
  openTrades.value = changed.status === 'open' ? [changed, ...rest] : rest
})

const byRecent = (left: TradeRecord, right: TradeRecord) => (right.updatedAt ?? '').localeCompare(left.updatedAt ?? '')
const sortedTrades = computed(() => [...openTrades.value].sort(byRecent))

function openFromMenu(id: string) {
  open.value = false
  openTrade(id)
}

// ── Close on outside click, Escape and page change ───────────────────────────

function onDocumentPointer(event: PointerEvent) {
  if (root.value && !root.value.contains(event.target as Node)) open.value = false
}

function onKey(event: KeyboardEvent) {
  if (event.key === 'Escape') open.value = false
}

watch(open, (isOpen) => {
  if (!import.meta.client) return
  if (isOpen) {
    refreshCameraAccess()
    document.addEventListener('pointerdown', onDocumentPointer)
    document.addEventListener('keydown', onKey)
  } else {
    tradesExpanded.value = false
    document.removeEventListener('pointerdown', onDocumentPointer)
    document.removeEventListener('keydown', onKey)
  }
})

watch(() => route.fullPath, () => { open.value = false })

onBeforeUnmount(() => {
  if (!import.meta.client) return
  document.removeEventListener('pointerdown', onDocumentPointer)
  document.removeEventListener('keydown', onKey)
})

// ── Who is who ───────────────────────────────────────────────────────────────

function isOutgoing(trade: TradeRecord) {
  return normalizeDeckIdentityKey(trade.requester) === normalizeDeckIdentityKey(user.value ?? '')
}

function counterpart(trade: TradeRecord) {
  return isOutgoing(trade) ? trade.owner : trade.requester
}

/** requestedCards go from owner to requester, offeredCards the other way. */
function cardsFor(trade: TradeRecord) {
  const outgoing = isOutgoing(trade)
  return {
    get: (outgoing ? trade.requestedCards : trade.offeredCards).length,
    give: (outgoing ? trade.offeredCards : trade.requestedCards).length,
  }
}

function statusOf(trade: TradeRecord) {
  const outgoing = isOutgoing(trade)
  const me = outgoing ? trade.requesterConfirmed : trade.ownerConfirmed
  const them = outgoing ? trade.ownerConfirmed : trade.requesterConfirmed
  if (them && !me) return { label: 'Your turn', tone: 'turn' }
  if (me && !them) return { label: 'Waiting', tone: 'open' }
  return { label: 'Open', tone: 'open' }
}
</script>

<style lang="scss" scoped>
.user-menu {
  position: relative;
  display: inline-flex;
  align-items: center;
}

.user-menu__trigger {
  appearance: none;
  display: inline-flex;
  align-items: center;
  gap: $spacing-2;
  padding: 4px 8px 4px 4px;
  border: 1px solid transparent;
  background: transparent;
  color: inherit;
  cursor: pointer;
  transition: border-color $transition-fast, background $transition-fast;

  &:hover,
  &--open {
    border-color: rgba($color-accent, 0.35);
    background: rgba($color-accent, 0.06);
  }

  &:focus-visible {
    outline: 1px solid $color-accent;
    outline-offset: 2px;
  }
}

.user-menu__avatar {
  flex-shrink: 0;
}

.user-menu__name {
  color: $color-accent;
  @include ui-label(0.8rem);
}

// Password change required: warns on the trigger, like the open-trades count.
.user-menu__dot--alert,
.user-menu__badge--alert {
  background: $color-warning;
}

.user-menu__badge--alert {
  margin-left: auto;
  padding: 0 7px;
  letter-spacing: 0.04em;
}

.user-menu__account {
  margin-top: 2px;
  border-top: 1px solid $border-color;
}

.user-menu__chevron {
  font-size: 0.6rem;
  color: rgba($color-accent, 0.7);
}

// Open trade count on the trigger, so it is visible while the menu is closed.
.user-menu__dot,
.user-menu__badge {
  display: inline-grid;
  place-items: center;
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  border-radius: $border-radius-full;
  background: $color-accent;
  color: $color-text-inverse;
  font-family: $font-family-ui;
  font-size: 0.66rem;
  font-weight: $font-weight-bold;
  letter-spacing: 0;
  line-height: 1;
}

// ── Panel ────────────────────────────────────────────────────────────────────

.user-menu__panel {
  position: absolute;
  top: calc(100% + 8px);
  right: 0;
  z-index: 50;
  display: flex;
  flex-direction: column;
  width: min(24rem, calc(100vw - 2rem));
  padding: $spacing-2 0;
  border: 1px solid rgba($color-accent, 0.3);
  background:
    radial-gradient(120% 60% at 50% 0%, rgba($color-accent, 0.07), transparent 65%),
    linear-gradient(180deg, #15120f, #0a0908);
  box-shadow:
    0 1.2rem 3rem rgba(0, 0, 0, 0.7),
    inset 0 0 0 3px rgba(10, 9, 8, 0.9),
    inset 0 0 0 4px rgba($color-accent, 0.1);
  color: $color-text;
}

.user-menu__corner {
  position: absolute;
  width: 14px;
  height: 14px;
  border: 0 solid rgba($color-accent, 0.7);
  pointer-events: none;

  &--tl { top: 5px; left: 5px; border-top-width: 1px; border-left-width: 1px; }
  &--br { right: 5px; bottom: 5px; border-right-width: 1px; border-bottom-width: 1px; }
}

.user-menu__item {
  appearance: none;
  display: flex;
  align-items: center;
  gap: $spacing-2;
  width: 100%;
  padding: 10px $spacing-4;
  border: 0;
  border-left: 2px solid transparent;
  background: none;
  color: $color-text-muted;
  text-align: left;
  text-decoration: none;
  cursor: pointer;
  @include ui-label(0.74rem);
  transition: color $transition-fast, background $transition-fast, border-color $transition-fast;

  &:hover,
  &:focus-visible {
    color: $color-text;
    background: rgba($color-primary, 0.12);
    border-left-color: $color-primary-light;
    outline: none;
  }

  &--active {
    color: $color-accent;
    border-left-color: $color-accent;
  }

  &--expanded {
    color: $color-text;
  }
}

.user-menu__item-chevron {
  margin-left: auto;
  font-size: 0.6rem;
}

.user-menu__trades {
  margin: 2px 0 0;
  border-top: 1px solid $border-color;
}

.user-menu__empty {
  padding: $spacing-3 $spacing-4;
  color: $color-text-muted;
  font-size: $font-size-sm;
}

.user-menu__list {
  max-height: min(50vh, 22rem);
  overflow-y: auto;
  padding: $spacing-1 0;
  list-style: none;
}

.menu-trade {
  appearance: none;
  display: grid;
  grid-template-columns: 32px minmax(0, 1fr) auto;
  align-items: center;
  gap: $spacing-3;
  width: 100%;
  padding: $spacing-2 $spacing-4;
  border: 0;
  border-left: 2px solid transparent;
  background: none;
  color: inherit;
  text-align: left;
  cursor: pointer;
  transition: background $transition-fast, border-color $transition-fast;

  &:hover,
  &:focus-visible {
    background: rgba($color-primary, 0.12);
    border-left-color: $color-primary-light;
    outline: none;
  }
}

.menu-trade__body {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.menu-trade__title {
  overflow: hidden;
  font-family: $font-family-ui;
  font-size: $font-size-sm;
  font-weight: $font-weight-semibold;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.menu-trade__direction {
  color: $color-text-muted;
}

.menu-trade__cards {
  color: $color-text-muted;
  font-size: $font-size-xs;
}

.menu-trade__status {
  padding: 2px 8px;
  border: 1px solid $border-color-strong;
  color: $color-text-muted;
  white-space: nowrap;
  @include ui-label(0.6rem);

  &--turn {
    border-color: rgba($color-accent, 0.7);
    color: $color-accent;
    background: rgba($color-accent, 0.08);
  }
}

.user-menu__all {
  display: block;
  padding: $spacing-2 $spacing-4 $spacing-1;
  border-top: 1px solid $border-color;
  color: $color-accent;
  text-align: right;
  text-decoration: none;
  @include ui-label(0.66rem);

  &:hover {
    color: $color-accent-light;
  }
}

// ── Camera permission ────────────────────────────────────────────────────────

.user-menu__camera {
  margin-top: 2px;
  border-top: 1px solid $border-color;

  &:disabled {
    cursor: default;

    &:hover {
      background: none;
      border-left-color: transparent;
      color: $color-text-muted;
    }
  }

  &--granted .user-menu__camera-icon,
  &--granted .user-menu__camera-state {
    color: $color-accent;
  }

  &--denied .user-menu__camera-icon {
    color: $color-danger;
  }
}

.user-menu__camera-icon {
  flex-shrink: 0;
  width: 20px;
  height: 20px;
}

.user-menu__camera-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.user-menu__camera-hint {
  color: $color-text-muted;
  font-family: $font-family-base;
  font-size: $font-size-xs;
  font-weight: normal;
  letter-spacing: 0;
  text-transform: none;
}

.user-menu__camera-state {
  margin-left: auto;
}

.user-menu-pop-enter-active,
.user-menu-pop-leave-active {
  transition: opacity 140ms ease, transform 140ms ease;
}

.user-menu-pop-enter-from,
.user-menu-pop-leave-to {
  opacity: 0;
  transform: translateY(-4px);
}
</style>
