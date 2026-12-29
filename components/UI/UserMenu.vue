<template>
  <div
    ref="root"
    class="user-menu"
    :class="{ 'user-menu--inline': inline }"
    @pointerenter="onPointerEnter"
    @pointerleave="onPointerLeave"
  >
    <button
      v-if="!inline"
      type="button"
      class="user-menu__trigger"
      :class="{ 'user-menu__trigger--open': open }"
      :aria-expanded="open"
      aria-haspopup="menu"
      :aria-controls="panelId"
      :aria-label="`${shownName} — open player menu${mustChangePassword ? ' (password change required)' : ''}`"
      @click="onTriggerClick"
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
      <div
        v-if="open || inline"
        :id="panelId"
        class="user-menu__panel"
        :role="inline ? undefined : 'menu'"
        :aria-label="`${shownName}'s menu`"
      >
        <template v-if="!inline">
          <span class="user-menu__corner user-menu__corner--tl" aria-hidden="true" />
          <span class="user-menu__corner user-menu__corner--br" aria-hidden="true" />
        </template>

        <NuxtLink
          v-for="link in links"
          :key="link.tab"
          :to="link.to"
          class="user-menu__item"
          :class="{ 'user-menu__item--active': isActive(link.tab) }"
          :role="itemRole"
          @click="close"
        >
          <svg class="user-menu__icon" viewBox="0 0 24 24" aria-hidden="true"><path :d="link.icon" /></svg>
          {{ link.label }}
        </NuxtLink>

        <button
          type="button"
          class="user-menu__item user-menu__item--toggle"
          :class="{ 'user-menu__item--expanded': tradesExpanded }"
          :role="itemRole"
          :aria-expanded="tradesExpanded"
          :aria-controls="tradesId"
          @click="tradesExpanded = !tradesExpanded"
        >
          <svg class="user-menu__icon" viewBox="0 0 24 24" aria-hidden="true"><path :d="ICONS.trades" /></svg>
          My Open Trades
          <span v-if="openTrades.length" class="user-menu__badge">{{ openTrades.length }}</span>
          <span class="user-menu__item-chevron" aria-hidden="true">{{ tradesExpanded ? '▴' : '▾' }}</span>
        </button>

        <div v-if="tradesExpanded" :id="tradesId" class="user-menu__trades">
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
                    You get {{ cardsFor(trade).get }}<template v-if="pointsFor(trade).get"> + <IconsLPointIcon :size="11" />{{ formatLoosterPoints(pointsFor(trade).get) }}</template>
                    · you give {{ cardsFor(trade).give }}<template v-if="pointsFor(trade).give"> + <IconsLPointIcon :size="11" />{{ formatLoosterPoints(pointsFor(trade).give) }}</template>
                  </span>
                </span>
                <span class="menu-trade__status" :class="`menu-trade__status--${statusOf(trade).tone}`">{{ statusOf(trade).label }}</span>
              </button>
            </li>
          </ul>

          <NuxtLink to="/trades" class="user-menu__all" @click="close">
            All trades <span aria-hidden="true">→</span>
          </NuxtLink>
        </div>

        <!-- Card scanner: once the camera is allowed on this device, straight into it. -->
        <template v-if="cameraAccess === 'granted'">
          <button
            type="button"
            class="user-menu__item user-menu__camera user-menu__camera--granted"
            :role="itemRole"
            @click="openScanner"
          >
            <svg class="user-menu__camera-icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M4 8.5h3l1.6-2.5h6.8L17 8.5h3v10H4z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" />
              <circle cx="12" cy="13.2" r="3.4" fill="none" stroke="currentColor" stroke-width="1.5" />
            </svg>
            <span class="user-menu__camera-text">
              <span>Scan Cards</span>
              <small class="user-menu__camera-hint">Scan cards into your cardpool</small>
            </span>
          </button>
          <button
            type="button"
            class="user-menu__item user-menu__camera user-menu__camera--granted"
            :role="itemRole"
            @click="startPaperTrade"
          >
            <svg class="user-menu__camera-icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M3.5 4h7v10h-7zM13.5 10h7v10h-7zM13.5 5.5h4V8M10.5 18.5h-4V16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" />
            </svg>
            <span class="user-menu__camera-text">
              <span>Paper Trade Cards</span>
              <small class="user-menu__camera-hint">Scan your cards to hand them to a player</small>
            </span>
          </button>
        </template>

        <!-- Until then: the camera permission (also on the account page). -->
        <button
          v-else
          type="button"
          class="user-menu__item user-menu__camera"
          :class="`user-menu__camera--${cameraAccess}`"
          :role="itemRole"
          :disabled="cameraRequesting || cameraAccess === 'unsupported'"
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
        </button>

        <NuxtLink
          to="/account"
          class="user-menu__item user-menu__account"
          :class="{ 'user-menu__item--active': route.path === '/account' }"
          :role="itemRole"
          @click="close"
        >
          <svg class="user-menu__icon" viewBox="0 0 24 24" aria-hidden="true"><path :d="ICONS.account" /></svg>
          My account
          <span v-if="mustChangePassword" class="user-menu__badge user-menu__badge--alert">New password needed</span>
        </NuxtLink>

        <button
          type="button"
          class="user-menu__item user-menu__logout"
          :role="itemRole"
          @click="signOut"
        >
          <svg class="user-menu__icon" viewBox="0 0 24 24" aria-hidden="true"><path :d="ICONS.logout" /></svg>
          Logout
        </button>
      </div>
    </Transition>
  </div>
</template>

<script setup lang="ts">
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import { formatLoosterPoints } from '~/utils/loosterPoints'
import { formatPlayerName } from '~/utils/playerNames'
import type { TradeRecord } from '~/utils/cardpool'

type ProfileTab = 'commanders' | 'cardpool' | 'shop'

const route = useRoute()
const { user, displayName: ownDisplayName, mustChangePassword, logout } = useAuth()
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

const { openCardImport } = useCardImport()
const { openPaperTrade } = usePaperTrade()

const props = defineProps<{
  /** Render the panel in place, always open, without the trigger (the mobile drawer). */
  inline?: boolean
}>()
const emit = defineEmits<{ close: [] }>()

const open = ref(false)
// Expanded by default in the desktop dropdown; collapsed in the mobile drawer (inline), where room is short.
// Reset to that default every time the menu opens.
const tradesExpanded = ref(!props.inline)
/** Opened by hovering with a mouse: then the page behind may still scroll. */
const hoverOpened = ref(false)

const panelId = useId()
const tradesId = useId()
const itemRole = computed(() => (props.inline ? undefined : 'menuitem'))

// A menu opened by a tap or click holds the page behind it still.
useScrollLock(() => open.value && !hoverOpened.value)

/** A link or action was chosen: close the dropdown, or tell the drawer to. */
function close() {
  open.value = false
  emit('close')
}

function openScanner() {
  close()
  void openCardImport()
}

function startPaperTrade() {
  close()
  void openPaperTrade()
}

async function signOut() {
  close()
  await logout()
  await navigateTo('/login')
}
const root = ref<HTMLElement | null>(null)

const profilePath = computed(() =>
  user.value ? `/players/${encodeURIComponent(formatPlayerName(user.value))}` : '/players',
)

/** Path data for 24×24 line icons, drawn like the main menu's (crown and trade arrows are the same). */
const ICONS = {
  commanders: 'M3 8l4.5 4L12 5l4.5 7L21 8l-2 10H5z',
  cardpool: 'M9 3.5h9.5V17M5.5 7h9.5v13.5H5.5z',
  shop: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6M9 16h3',
  trades: 'M4 8h14l-3.5-3.5M20 16H6l3.5 3.5',
  account: 'M12 12a4 4 0 1 0 0-8a4 4 0 1 0 0 8zM4.5 20.5c0-4 3.4-6.5 7.5-6.5s7.5 2.5 7.5 6.5',
  logout: 'M14 4H5v16h9M10 12h10.5M17 8.5l3.5 3.5-3.5 3.5',
}

const links = computed(() => [
  { tab: 'commanders' as ProfileTab, label: 'My Commanders', icon: ICONS.commanders, to: profilePath.value },
  { tab: 'cardpool' as ProfileTab, label: 'My Cardpool', icon: ICONS.cardpool, to: { path: profilePath.value, query: { tab: 'cardpool' } } },
  { tab: 'shop' as ProfileTab, label: 'My Shop History', icon: ICONS.shop, to: { path: profilePath.value, query: { tab: 'shop' } } },
])

function isActive(tab: ProfileTab) {
  if (route.path !== profilePath.value) return false
  const current = typeof route.query.tab === 'string' ? route.query.tab : 'commanders'
  return current === tab
}

const playerPortraits = import.meta.glob('../../assets/img/*.webp', { eager: true, import: 'default' }) as Record<string, string>

function portrait(name: string) {
  return playerPortraits[`../../assets/img/${name.toLowerCase()}.webp`] ?? null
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
  close()
  openTrade(id)
}

// ── Open on hover (mouse), click still toggles (touch, keyboard) ─────────────

let closeTimer: ReturnType<typeof setTimeout> | undefined
/** Opened by hovering: the click that usually follows should not close it again. */
let openedByHover = false

function onPointerEnter(event: PointerEvent) {
  if (props.inline || event.pointerType !== 'mouse') return
  clearTimeout(closeTimer)
  if (!open.value) {
    open.value = true
    openedByHover = true
    hoverOpened.value = true
  }
}

/** A short grace period, so the pointer can cross the gap into the panel. */
function onPointerLeave(event: PointerEvent) {
  if (props.inline || event.pointerType !== 'mouse') return
  clearTimeout(closeTimer)
  closeTimer = setTimeout(() => (open.value = false), 180)
}

function onTriggerClick() {
  if (openedByHover && open.value) {
    openedByHover = false
    return
  }
  open.value = !open.value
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
    openedByHover = false
    hoverOpened.value = false
    tradesExpanded.value = !props.inline
    document.removeEventListener('pointerdown', onDocumentPointer)
    document.removeEventListener('keydown', onKey)
  }
})

watch(() => route.fullPath, () => { open.value = false })

// Known before the menu opens, so it shows the right camera entry right away.
onMounted(() => void refreshCameraAccess())

onBeforeUnmount(() => {
  clearTimeout(closeTimer)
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

function pointsFor(trade: TradeRecord) {
  const outgoing = isOutgoing(trade)
  return {
    get: outgoing ? trade.requestedPoints : trade.offeredPoints,
    give: outgoing ? trade.offeredPoints : trade.requestedPoints,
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

.user-menu__account,
.user-menu__logout {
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
  font-weight: $font-weight-normal;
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

  // Invisible bridge over the gap above, so hovering into the panel keeps it open.
  &::before {
    content: '';
    position: absolute;
    left: 0;
    right: 0;
    bottom: 100%;
    height: 9px;
  }
}

// In the mobile drawer: the same entries, laid flat into the drawer.
.user-menu--inline {
  display: block;
  width: 100%;

  .user-menu__panel {
    position: static;
    width: 100%;
    padding: 0;
    border: 0;
    background: none;
    box-shadow: none;

    &::before {
      display: none;
    }
  }

  .user-menu__item {
    padding: 10px $spacing-3;
    font-size: $font-size-sm;
  }

  .menu-trade {
    padding: $spacing-2 $spacing-3;
  }

  .user-menu__list {
    max-height: none;
  }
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

// Signing out stands apart from the other entries with a faint red. After .user-menu__item, to override it.
.user-menu__logout {
  color: color-mix(in srgb, $color-danger 60%, $color-text);
  background: rgba($color-danger, 0.07);

  &:hover,
  &:focus-visible {
    background: rgba($color-danger, 0.18);
    border-left-color: $color-danger;
  }
}

.user-menu__icon {
  flex-shrink: 0;
  width: 20px;
  height: 20px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.6;
  stroke-linecap: round;
  stroke-linejoin: round;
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

  &--granted .user-menu__camera-icon {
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
