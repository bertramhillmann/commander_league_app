<template>
  <nav class="top-menu" aria-label="Primary">
    <NuxtLink to="/dashboard" class="top-menu__brand" aria-label="LCL 2027 dashboard">
      <span class="top-menu__brand-mark">LCL</span>
      <span class="top-menu__brand-season">
        <span>2027</span>
        <span class="top-menu__brand-roman">MMXXVII</span>
      </span>
    </NuxtLink>

    <!-- Desktop nav links -->
    <div class="top-menu__links">
      <template v-for="item in items" :key="item.to">
      <!-- Players: hovering opens every player; a name opens their commanders, the button their cardpool. -->
      <div
        v-if="item.to === '/players'"
        class="top-menu__dropdown"
        @mouseenter="openPlayersMenu"
        @mouseleave="closePlayersMenuSoon"
        @focusin="openPlayersMenu"
        @focusout="onPlayersFocusOut"
        @keydown.esc="playersOpen = false"
      >
        <NuxtLink
          :to="item.to"
          class="top-menu__link"
          :class="{ 'top-menu__link--active': isActive(item) }"
          aria-haspopup="menu"
          :aria-expanded="playersOpen"
          @click="playersOpen = false"
        >
          {{ item.label }}
          <span class="top-menu__caret" aria-hidden="true">▾</span>
        </NuxtLink>
        <Transition name="players-pop">
          <div v-if="playersOpen && playerNames.length" class="players-menu" role="menu" aria-label="Players">
            <span class="players-menu__corner players-menu__corner--tl" aria-hidden="true" />
            <span class="players-menu__corner players-menu__corner--br" aria-hidden="true" />
            <ul class="players-menu__list">
              <li v-for="name in playerNames" :key="name" class="players-menu__row">
                <NuxtLink
                  :to="playerPath(name)"
                  class="players-menu__player"
                  :class="{ 'players-menu__player--active': isPlayerActive(name, 'commanders') }"
                  role="menuitem"
                  :title="`${displayName(name)}'s commanders`"
                  @click="playersOpen = false"
                >
                  <PlayersPlayerPortrait :name="name" :src="portrait(name)" :size="28" alt="" />
                  <span class="players-menu__name">{{ displayName(name) }}</span>
                </NuxtLink>
                <NuxtLink
                  :to="{ path: playerPath(name), query: { tab: 'cardpool' } }"
                  class="players-menu__cardpool"
                  :class="{ 'players-menu__cardpool--active': isPlayerActive(name, 'cardpool') }"
                  role="menuitem"
                  :title="`${displayName(name)}'s cardpool`"
                  :aria-label="`${displayName(name)}'s cardpool`"
                  @click="playersOpen = false"
                >
                  <svg viewBox="0 0 20 20" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.4"><rect x="6.5" y="4" width="9" height="13" /><path d="M4 14.5 V2.5 H12" /></g></svg>
                  Cardpool
                </NuxtLink>
              </li>
            </ul>
            <NuxtLink to="/players" class="players-menu__all" @click="playersOpen = false">
              All players <span aria-hidden="true">→</span>
            </NuxtLink>
          </div>
        </Transition>
      </div>
      <NuxtLink
        v-else
        :to="item.to"
        class="top-menu__link"
        :class="{ 'top-menu__link--active': isActive(item), 'top-menu__play': item.to === '/play' }"
      >
        <template v-if="item.to === '/play'">
          <UIPlayEmbers />
          <span class="top-menu__play-label">{{ item.label }}</span>
        </template>
        <template v-else>{{ item.label }}</template>
        <span
          v-if="item.to === '/trades' && openTradeCount > 0"
          class="top-menu__badge"
          :aria-label="`${openTradeCount} open trade${openTradeCount === 1 ? '' : 's'}`"
        >{{ openTradeCount }}</span>
      </NuxtLink>
      </template>
    </div>

    <!-- Desktop auth -->
    <div class="top-menu__auth">
      <!-- Player menu: My Commanders / Cardpool / Shop History / Open Trades -->
      <UIUserMenu v-if="user" />
      <NuxtLink
        v-if="isAdmin"
        to="/admin/createGame"
        class="top-menu__link"
        :class="{ 'top-menu__link--active': route.path === '/admin/createGame' }"
      >
        Create Game
      </NuxtLink>
      <button type="button" class="top-menu__logout" @click="signOut">Logout</button>
      <NuxtLink
        v-if="isAdmin"
        to="/admin/settings"
        class="top-menu__icon-link"
        :class="{ 'top-menu__icon-link--active': route.path === '/admin/settings' }"
        aria-label="Settings"
        title="Settings"
      >
        ⚙
      </NuxtLink>
    </div>

    <!-- Mobile: compact header row (avatar + name + hamburger) -->
    <div class="top-menu__mobile-bar">
      <NuxtLink v-if="user" :to="profileRoute" class="top-menu__user" :aria-label="`View ${shownName}'s profile`">
        <PlayersPlayerPortrait
          v-if="userImageUrl"
          :name="user"
          :src="userImageUrl"
          :size="38"
          class="top-menu__user-avatar"
        />
        <span class="top-menu__user-name">{{ shownName }}</span>
        <span v-if="mustChangePassword" class="top-menu__badge top-menu__badge--alert" aria-label="Password change required">!</span>
      </NuxtLink>
      <button
        type="button"
        class="top-menu__hamburger"
        :aria-expanded="menuOpen"
        aria-label="Toggle navigation"
        @click="menuOpen = !menuOpen"
      >
        <span class="top-menu__hamburger-line" :class="{ 'top-menu__hamburger-line--open-1': menuOpen }" />
        <span class="top-menu__hamburger-line" :class="{ 'top-menu__hamburger-line--open-2': menuOpen }" />
        <span class="top-menu__hamburger-line" :class="{ 'top-menu__hamburger-line--open-3': menuOpen }" />
      </button>
    </div>

    <!-- Mobile dropdown drawer (full-width, flex-basis 100%) -->
    <div v-show="menuOpen" class="top-menu__drawer">
      <NuxtLink
        v-for="item in items"
        :key="item.to"
        :to="item.to"
        class="top-menu__drawer-link"
        :class="{ 'top-menu__drawer-link--active': isActive(item), 'top-menu__play': item.to === '/play' }"
        @click="menuOpen = false"
      >
        {{ item.label }}
        <span
          v-if="item.to === '/trades' && openTradeCount > 0"
          class="top-menu__badge"
          :aria-label="`${openTradeCount} open trade${openTradeCount === 1 ? '' : 's'}`"
        >{{ openTradeCount }}</span>
      </NuxtLink>
      <template v-if="user">
        <div class="top-menu__drawer-divider" />
        <NuxtLink
          v-for="link in profileLinks"
          :key="link.tab"
          :to="link.tab === 'commanders' ? profileRoute : { path: profileRoute, query: { tab: link.tab } }"
          class="top-menu__drawer-link"
          :class="{ 'top-menu__drawer-link--active': route.path === profileRoute && (route.query.tab ?? 'commanders') === link.tab }"
          @click="menuOpen = false"
        >
          {{ link.label }}
        </NuxtLink>
        <p class="top-menu__drawer-label">
          My Open Trades
          <span v-if="openTradeCount > 0" class="top-menu__badge">{{ openTradeCount }}</span>
        </p>
        <p v-if="openTradeCount === 0" class="top-menu__drawer-empty">No open trades.</p>
        <button
          v-for="trade in openTrades"
          :key="trade.id"
          type="button"
          class="top-menu__drawer-trade"
          @click="() => { openTrade(trade.id); menuOpen = false }"
        >
          {{ tradeLabel(trade) }} <span aria-hidden="true">→</span>
        </button>
        <NuxtLink
          to="/account"
          class="top-menu__drawer-link"
          :class="{ 'top-menu__drawer-link--active': route.path === '/account' }"
          @click="menuOpen = false"
        >
          My account
          <span v-if="mustChangePassword" class="top-menu__badge top-menu__badge--alert">New password needed</span>
        </NuxtLink>
      </template>
      <NuxtLink
        v-if="isAdmin"
        to="/admin/createGame"
        class="top-menu__drawer-link"
        :class="{ 'top-menu__drawer-link--active': route.path === '/admin/createGame' }"
        @click="menuOpen = false"
      >
        Create Game
      </NuxtLink>
      <NuxtLink
        v-if="isAdmin"
        to="/admin/settings"
        class="top-menu__drawer-link"
        :class="{ 'top-menu__drawer-link--active': route.path === '/admin/settings' }"
        @click="menuOpen = false"
      >
        Settings
      </NuxtLink>
      <NuxtLink
        v-if="isAdmin"
        to="/admin/players"
        class="top-menu__drawer-link"
        :class="{ 'top-menu__drawer-link--active': route.path === '/admin/players' }"
        @click="menuOpen = false"
      >
        Players &amp; passwords
      </NuxtLink>
      <div class="top-menu__drawer-divider" />
      <button type="button" class="top-menu__drawer-logout" @click="() => { signOut(); menuOpen = false }">
        Logout
      </button>
    </div>
  </nav>
</template>

<script setup lang="ts">
import { formatPlayerName } from '~/utils/playerNames'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import type { TradeRecord } from '~/utils/cardpool'

const route = useRoute()
const { user, displayName: ownDisplayName, isAdmin, mustChangePassword, logout } = useAuth()
const { displayName } = usePlayerNames()
const shownName = computed(() => ownDisplayName.value || user.value || '')

const menuOpen = ref(false)

const profileRoute = computed(() =>
  user.value ? `/players/${encodeURIComponent(formatPlayerName(user.value))}` : '/players',
)

// Close drawer on route change
watch(() => route.path, () => { menuOpen.value = false })

const playerImages = import.meta.glob('../../assets/img/*.png', { eager: true, import: 'default' }) as Record<string, string>

const userImageUrl = computed(() => {
  if (!user.value) return null
  const key = `../../assets/img/${user.value.toLowerCase()}.png`
  return playerImages[key] ?? null
})

const items = [
  { label: 'Dashboard', to: '/dashboard', match: ['/dashboard'] },
  { label: 'Play a game', to: '/play', match: ['/play', '/mmr-pod-finder'] },
  { label: 'Games', to: '/gameList', match: ['/games', '/gameList'] },
  { label: 'Players', to: '/players', match: ['/players'] },
  { label: 'Commanders', to: '/commanders/pairings', match: ['/commanders', '/commanders/pairings'] },
  { label: 'Statistics', to: '/statistics', match: ['/statistics'] },
  { label: 'Shop', to: '/shop', match: ['/shop'] },
  { label: 'Trades', to: '/trades', match: ['/trades'] },
] as const

const profileLinks = [
  { tab: 'commanders', label: 'My Commanders' },
  { tab: 'cardpool', label: 'My Cardpool' },
  { tab: 'shop', label: 'My Shop History' },
] as const

// Open trades the player takes part in, as a small count next to "Trades".
const { openCount: openTradeCount, openTrades } = useOpenTrades()
if (import.meta.client) watchOpenTrades()
const { openTrade } = useTradeDialog()

function tradeLabel(trade: TradeRecord) {
  const asked = normalizeDeckIdentityKey(trade.requester) === normalizeDeckIdentityKey(user.value ?? '')
  return asked ? `You asked ${displayName(trade.owner)}` : `${displayName(trade.requester)} asked you`
}

function isActive(item: (typeof items)[number]) {
  const path = route.path
  const matchLen = (i: (typeof items)[number]) =>
    i.match.reduce((best, prefix) => {
      if (path === prefix || path.startsWith(`${prefix}/`)) return Math.max(best, prefix.length)
      return best
    }, 0)
  const myLen = matchLen(item)
  if (myLen === 0) return false
  return (items as readonly (typeof items)[number][]).every((other) => matchLen(other) <= myLen)
}

// ── Players dropdown ─────────────────────────────────────────────────────────

const { standings } = useLeagueState()
const playerNames = computed(() => standings.value.map((player) => player.name).sort((left, right) => left.localeCompare(right)))
const playersOpen = ref(false)
let playersCloseTimer: ReturnType<typeof setTimeout> | undefined

function openPlayersMenu() {
  clearTimeout(playersCloseTimer)
  playersOpen.value = true
}

/** A short grace period, so the pointer can cross the gap into the menu. */
function closePlayersMenuSoon() {
  clearTimeout(playersCloseTimer)
  playersCloseTimer = setTimeout(() => (playersOpen.value = false), 180)
}

function onPlayersFocusOut(event: FocusEvent) {
  const next = event.relatedTarget as Node | null
  if (!next || !(event.currentTarget as Node).contains(next)) closePlayersMenuSoon()
}

watch(() => route.fullPath, () => (playersOpen.value = false))
onBeforeUnmount(() => clearTimeout(playersCloseTimer))

function playerPath(name: string) {
  return `/players/${encodeURIComponent(name)}`
}

function portrait(name: string) {
  return playerImages[`../../assets/img/${name.toLowerCase()}.png`] ?? null
}

function isPlayerActive(name: string, tab: 'commanders' | 'cardpool') {
  if (decodeURIComponent(route.path) !== playerPath(name) && route.path !== playerPath(name)) return false
  return (typeof route.query.tab === 'string' ? route.query.tab : 'commanders') === tab
}

async function signOut() {
  await logout()
  await navigateTo('/login')
}
</script>

<style lang="scss" scoped>
// "Play" call to action: a compact gilt-edged plate, sized like the Logout button.
.top-menu .top-menu__play {
  border: 1px solid rgba($color-primary-light, 0.55);
  background: linear-gradient(180deg, rgba($color-primary, 0.32), rgba($color-primary-dark, 0.32));
  color: $color-accent-light;
  box-shadow: inset 0 1px 0 rgba($color-accent-light, 0.12);
  transition: color $transition-fast, background $transition-fast, border-color $transition-fast, box-shadow $transition-fast;
}

.top-menu .top-menu__link.top-menu__play {
  align-self: center;
  min-height: 0;
  margin: 0 8px;
  padding: 6px 14px;
  font-size: 0.72rem;
  line-height: normal; // same box as the <button> Logout

  // No underline: the plate itself carries the active state.
  &::after {
    display: none;
  }

  // A tongue of fire running round the border: smouldering tail, hot orange head.
  &::before {
    content: '';
    position: absolute;
    inset: -1px;
    z-index: 2;
    padding: 1px;
    background: conic-gradient(
      from var(--play-shimmer-angle),
      transparent 0deg,
      transparent 160deg,
      rgba($color-primary-dark, 0.6) 230deg,
      rgba($color-primary, 0.9) 290deg,
      $color-primary-light 330deg,
      #f48034 352deg,
      transparent 360deg
    );
    -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
    -webkit-mask-composite: xor;
    mask: linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0);
    animation: play-shimmer 2.6s linear infinite;
    pointer-events: none;
  }
}

// The plate itself smoulders: a red glow that throbs unevenly, like a forge.
.top-menu .top-menu__link.top-menu__play {
  animation: play-smoulder 2.4s ease-in-out infinite;
}

.top-menu__play-label {
  position: relative;
  z-index: 1;
  text-shadow: 0 0 6px rgba(0, 0, 0, 0.8);
}

@property --play-shimmer-angle {
  syntax: '<angle>';
  inherits: false;
  initial-value: 0deg;
}

@keyframes play-shimmer {
  to { --play-shimmer-angle: 360deg; }
}

@keyframes play-smoulder {
  0%, 100% {
    box-shadow: inset 0 0 6px rgba($color-primary-light, 0.25), 0 0 6px rgba($color-primary, 0.3);
  }
  30% {
    box-shadow: inset 0 0 10px rgba($color-primary-light, 0.45), 0 0 14px rgba($color-primary-light, 0.45);
  }
  45% {
    box-shadow: inset 0 0 7px rgba($color-primary-light, 0.3), 0 0 8px rgba($color-primary, 0.35);
  }
  70% {
    box-shadow: inset 0 0 12px rgba(#f48034, 0.35), 0 0 16px rgba($color-primary-light, 0.5);
  }
}

@media (prefers-reduced-motion: reduce) {
  .top-menu .top-menu__link.top-menu__play,
  .top-menu .top-menu__link.top-menu__play::before {
    animation: none;
  }
}

.top-menu .top-menu__play:hover,
.top-menu .top-menu__play:is(.top-menu__link--active, .top-menu__drawer-link--active) {
  border-color: #f48034;
  background: linear-gradient(180deg, rgba($color-primary-light, 0.45), rgba($color-primary, 0.45));
  color: $color-text;
  box-shadow:
    inset 0 1px 0 rgba($color-accent-light, 0.18),
    0 0 12px rgba($color-primary-light, 0.35);
}

.top-menu {
  position: sticky;
  top: 0;
  z-index: 40;
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: $spacing-4;
  padding: $spacing-2 $spacing-6 0;
  min-height: 66px;
  margin-bottom: $spacing-6;
  background:
    linear-gradient(180deg, rgba(14, 13, 12, 0.97), rgba(11, 10, 9, 0.97));
  border-bottom: 1px solid rgba($color-accent, 0.18);
  box-shadow: 0 10px 24px -12px rgba(0, 0, 0, 0.9);
}

// ── Brand ─────────────────────────────────────────────────────────────────────

.top-menu__brand {
  display: inline-flex;
  align-items: center;
  gap: $spacing-3;
  color: $color-text;
  text-decoration: none;
  white-space: nowrap;

  &:hover {
    color: $color-text;

    .top-menu__brand-mark {
      color: $color-primary-light;
    }
  }
}

.top-menu__brand-mark {
  font-family: $font-family-display;
  font-size: 1.55rem;
  line-height: 1;
  letter-spacing: 0.04em;
  color: $color-text;
  transition: color $transition-fast;
}

.top-menu__brand-season {
  display: inline-flex;
  flex-direction: column;
  gap: 2px;
  @include ui-label(0.62rem);
  line-height: 1;
  color: $color-accent;
  letter-spacing: 0.28em;
}

.top-menu__brand-roman {
  font-size: 0.5rem;
  letter-spacing: 0.22em;
  color: rgba($color-accent, 0.6);
}

// ── Links ─────────────────────────────────────────────────────────────────────

.top-menu__links {
  display: flex;
  justify-content: center;
  flex-wrap: wrap;
  align-self: stretch;
  gap: 0;
}

.top-menu__link {
  position: relative;
  display: inline-flex;
  align-items: center;
  padding: 0 14px;
  min-height: 58px;
  color: $color-text-muted;
  text-decoration: none;
  @include ui-label(0.8rem);
  transition: color $transition-fast, background $transition-fast;

  &::after {
    content: '';
    position: absolute;
    left: 0;
    right: 0;
    bottom: -1px;
    height: 2px;
    background: $color-primary-light;
    transform: scaleX(0);
    transition: transform $transition-base;
  }

  &:hover {
    color: $color-text;
    background: linear-gradient(180deg, transparent, rgba($color-primary, 0.08));
  }

  &--active {
    color: $color-accent;
    background: linear-gradient(180deg, transparent 30%, rgba($color-primary, 0.16));

    &::after {
      transform: scaleX(1);
      box-shadow: 0 0 10px rgba($color-primary-light, 0.6);
    }
  }
}

// ── Players dropdown ──────────────────────────────────────────────────────────

.top-menu__dropdown {
  position: relative;
  display: flex;
}

.top-menu__caret {
  margin-left: 5px;
  font-size: 0.6rem;
  opacity: 0.6;
  transition: transform $transition-fast;

  [aria-expanded='true'] > & {
    transform: rotate(180deg);
  }
}

.players-menu {
  position: absolute;
  top: 100%;
  left: 50%;
  z-index: 50;
  width: min(20rem, calc(100vw - 2rem));
  padding: $spacing-2 0 0;
  border: 1px solid rgba($color-accent, 0.3);
  background:
    radial-gradient(120% 60% at 50% 0%, rgba($color-accent, 0.07), transparent 65%),
    linear-gradient(180deg, #15120f, #0a0908);
  box-shadow:
    0 1.2rem 3rem rgba(0, 0, 0, 0.7),
    inset 0 0 0 3px rgba(10, 9, 8, 0.9),
    inset 0 0 0 4px rgba($color-accent, 0.1);
  color: $color-text;
  transform: translateX(-50%);
}

.players-menu__corner {
  position: absolute;
  width: 14px;
  height: 14px;
  border: 0 solid rgba($color-accent, 0.7);
  pointer-events: none;

  &--tl { top: 5px; left: 5px; border-top-width: 1px; border-left-width: 1px; }
  &--br { right: 5px; bottom: 5px; border-right-width: 1px; border-bottom-width: 1px; }
}

// Long rosters scroll; the scrollbar stays clear of the corner brackets.
.players-menu__list {
  max-height: min(60vh, 28rem);
  margin: 0 10px 0 0;
  padding: 0;
  overflow-y: auto;
  list-style: none;
  scrollbar-width: thin;
  scrollbar-color: rgba($color-accent, 0.3) transparent;
}

.players-menu__row {
  display: flex;
  align-items: center;
  gap: $spacing-2;
  padding-right: $spacing-2;
  border-left: 2px solid transparent;
  transition: background $transition-fast, border-color $transition-fast;

  &:hover,
  &:focus-within {
    background: rgba($color-primary, 0.12);
    border-left-color: $color-primary-light;
  }
}

.players-menu__player {
  display: flex;
  flex: 1;
  align-items: center;
  gap: $spacing-3;
  min-width: 0;
  padding: 6px $spacing-2 6px $spacing-4;
  color: $color-text-muted;
  text-decoration: none;
  @include ui-label(0.74rem);
  transition: color $transition-fast;

  &:hover,
  &:focus-visible {
    color: $color-text;
    outline: none;
  }

  &--active {
    color: $color-accent;
  }
}

.players-menu__name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.players-menu__cardpool {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: 5px;
  padding: 4px 8px;
  border: 1px solid rgba($color-accent, 0.3);
  color: $color-text-muted;
  text-decoration: none;
  @include ui-label(0.6rem);
  transition: color $transition-fast, border-color $transition-fast, background $transition-fast;

  svg {
    width: 13px;
    height: 13px;
  }

  &:hover,
  &:focus-visible,
  &--active {
    border-color: $color-accent;
    background: rgba($color-accent, 0.1);
    color: $color-accent;
    outline: none;
  }
}

.players-menu__all {
  display: block;
  margin-top: $spacing-1;
  padding: 8px $spacing-4 10px;
  border-top: 1px solid $border-color;
  color: $color-accent;
  text-decoration: none;
  @include ui-label(0.66rem);

  &:hover {
    color: $color-accent-light;
  }
}

.players-pop-enter-active,
.players-pop-leave-active {
  transition: opacity $transition-fast, transform $transition-fast;
}

.players-pop-enter-from,
.players-pop-leave-to {
  opacity: 0;
  transform: translate(-50%, -4px);
}

// Open trades count next to the "Trades" link.
.top-menu__badge {
  display: inline-grid;
  place-items: center;
  min-width: 18px;
  height: 18px;
  margin-left: 6px;
  padding: 0 5px;
  border-radius: $border-radius-full;
  background: $color-accent;
  color: $color-text-inverse;
  font-family: $font-family-ui;
  font-size: 0.66rem;
  font-weight: $font-weight-bold;
  letter-spacing: 0;
  line-height: 1;
  box-shadow: 0 0 0 2px rgba(0, 0, 0, 0.6);
}

// Password change required (admin reset): same pill, warning colour.
.top-menu__badge--alert {
  background: $color-warning;
}

// ── Auth ──────────────────────────────────────────────────────────────────────

.top-menu__auth {
  display: inline-flex;
  align-items: center;
  align-self: stretch;
  gap: $spacing-3;
}

.top-menu__auth .top-menu__link {
  padding: 0 10px;
}

.top-menu__user {
  display: inline-flex;
  align-items: center;
  gap: $spacing-2;
  color: inherit;
  text-decoration: none;
  transition: opacity $transition-fast;

  &:hover {
    opacity: 0.85;
  }
}

.top-menu__user-avatar {
  flex-shrink: 0;
}

.top-menu__user-name {
  color: $color-accent;
  @include ui-label(0.8rem);
}

.top-menu__logout {
  appearance: none;
  display: inline-flex;
  align-items: center;
  padding: 6px 12px;
  border: 1px solid rgba($border-color-strong, 0.8);
  background: transparent;
  color: $color-text-muted;
  @include ui-label(0.72rem);
  cursor: pointer;
  transition: color $transition-fast, border-color $transition-fast, background $transition-fast;

  &:hover {
    color: $color-text;
    border-color: rgba($color-primary-light, 0.7);
    background: rgba($color-primary, 0.14);
  }
}

.top-menu__icon-link {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  color: $color-text-muted;
  text-decoration: none;
  font-size: 17px;
  line-height: 1;
  transition: color $transition-fast, border-color $transition-fast, transform $transition-base;

  &:hover {
    color: $color-accent;
    border-color: rgba($color-accent, 0.5);
    transform: rotate(45deg);
  }

  &--active {
    color: $color-accent;
    border-color: rgba($color-accent, 0.7);
    background: rgba($color-accent, 0.08);
  }
}

// ── Mobile hamburger (hidden on desktop) ──────────────────────────────────────

.top-menu__mobile-bar {
  display: none;
}

.top-menu__hamburger {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 5px;
  padding: 8px;
  background: transparent;
  border: 1px solid rgba($border-color-strong, 0.8);
  cursor: pointer;
}

.top-menu__hamburger-line {
  display: block;
  width: 20px;
  height: 2px;
  background: $color-text-muted;
  transition: transform $transition-fast, opacity $transition-fast;

  &--open-1 { transform: translateY(7px) rotate(45deg); }
  &--open-2 { opacity: 0; }
  &--open-3 { transform: translateY(-7px) rotate(-45deg); }
}

.top-menu__drawer {
  display: none; // only shown on mobile via media query below
}

// ── Narrow desktop: brand collapses to the mark ───────────────────────────────

@media (max-width: 1180px) {
  .top-menu__brand-season {
    display: none;
  }

  .top-menu__link {
    padding: 0 10px;
  }
}

// ── Tablet: stack and shrink links ────────────────────────────────────────────

@media (max-width: 960px) {
  .top-menu {
    padding: $spacing-2 $spacing-4;
    gap: $spacing-1 $spacing-3;
    justify-content: center;
  }

  .top-menu__links {
    order: 3;
    width: 100%;
  }

  .top-menu__link {
    min-height: 40px;
    padding: 0 8px;
    font-size: 0.7rem;
  }
}

// ── Mobile: hamburger menu ────────────────────────────────────────────────────

@media (max-width: 540px) {
  .top-menu {
    flex-wrap: wrap;
    justify-content: space-between;
    padding: $spacing-2 $spacing-3;
    gap: 0;
    min-height: 0;
  }

  .top-menu__brand {
    display: none;
  }

  .top-menu__links,
  .top-menu__auth {
    display: none;
  }

  .top-menu__drawer-label {
    display: flex;
    align-items: center;
    padding: 10px $spacing-3 4px;
    color: $color-accent;
    @include ui-label($font-size-xs);
  }

  .top-menu__drawer-empty {
    padding: 2px $spacing-3 6px;
    color: $color-text-muted;
    font-size: $font-size-sm;
  }

  .top-menu__drawer-trade {
    appearance: none;
    display: block;
    width: 100%;
    padding: 8px $spacing-3 8px $spacing-6;
    border: 0;
    border-left: 2px solid transparent;
    background: transparent;
    color: $color-text-muted;
    font-family: $font-family-ui;
    font-size: $font-size-sm;
    text-align: left;
    cursor: pointer;
    transition: color $transition-fast, background $transition-fast;

    &:hover {
      color: $color-text;
      background: rgba($color-primary, 0.08);
    }
  }

  .top-menu__mobile-bar {
    display: flex;
    width: 100%;
    align-items: center;
    justify-content: space-between;
    gap: $spacing-2;
  }

  .top-menu__drawer {
    display: flex;
    flex-direction: column;
    width: 100%;
    padding: $spacing-2 0;
    border-top: 1px solid rgba($color-accent, 0.18);
    margin-top: $spacing-2;
    gap: 2px;
  }

  .top-menu__drawer-link {
    display: block;
    padding: 10px $spacing-3;
    border-left: 2px solid transparent;
    color: $color-text-muted;
    text-decoration: none;
    @include ui-label($font-size-sm);
    transition: color $transition-fast, background $transition-fast, border-color $transition-fast;

    &:hover {
      color: $color-text;
      background: rgba($color-primary, 0.08);
    }

    &--active {
      color: $color-accent;
      border-left-color: $color-primary-light;
      background: rgba($color-primary, 0.14);
    }
  }

  .top-menu__drawer-divider {
    height: 1px;
    background: linear-gradient(90deg, rgba($color-accent, 0.3), transparent);
    margin: $spacing-1 0;
  }

  .top-menu__drawer-logout {
    appearance: none;
    display: block;
    width: 100%;
    text-align: left;
    padding: 10px $spacing-3;
    border: 0;
    background: transparent;
    color: $color-text-muted;
    @include ui-label($font-size-sm);
    cursor: pointer;
    transition: color $transition-fast, background $transition-fast;

    &:hover {
      color: $color-text;
      background: rgba($color-primary, 0.08);
    }
  }
}
</style>
