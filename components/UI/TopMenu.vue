<template>
  <nav ref="menuEl" class="top-menu" data-top-bar aria-label="Primary">
    <NuxtLink to="/dashboard" class="top-menu__brand" aria-label="LCL 2027 dashboard">
      <span class="top-menu__brand-mark">LCL</span>
      <span class="top-menu__brand-season">
        <span>2027</span>
        <span class="top-menu__brand-roman">MMXXVII</span>
      </span>
    </NuxtLink>

    <!-- Desktop nav links -->
    <div class="top-menu__links">
      <!-- Players are in the widget at the right edge (UIPlayersWidget). -->
      <template v-for="(item, index) in desktopItems" :key="item.to">
      <!-- Now and then, a cake (THERE IS NO CAKE, composables/unlocks/useCake). -->
      <div v-if="index === slotIn(desktopItems.length)" class="top-menu__item">
        <button type="button" class="top-menu__link top-menu__cake" aria-label="Cake" title="Cake" @click="eatCake">
          <svg class="menu-icon" viewBox="0 0 24 24" aria-hidden="true"><path :d="CAKE_ICON" /></svg>
        </button>
      </div>
      <div
        class="top-menu__item"
        @pointerenter="onItemEnter($event, item)"
        @pointerleave="onItemLeave"
        @focusin="onItemFocus($event, item)"
        @focusout="onItemBlur"
      >
        <NuxtLink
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
          <span
            v-if="item.to === '/trades' && unexchangedCount > 0"
            class="top-menu__badge top-menu__badge--exchange"
            :aria-label="unexchangedLabel"
            :title="unexchangedLabel"
          >{{ unexchangedCount }}</span>
          <span
            v-if="item.to === '/shop' && witnessCount > 0"
            class="top-menu__badge top-menu__badge--exchange"
            :aria-label="witnessLabel"
            :title="witnessLabel"
          >{{ witnessCount }}</span>
        </NuxtLink>
        <!-- Hovering "Cardpool" offers the player's own one; the link itself still opens /cardpool. -->
        <Transition name="submenu-pop">
          <div v-if="item.to === '/cardpool' && user && cardpoolMenuOpen" class="top-menu__submenu">
            <NuxtLink
              :to="ownCardpoolRoute"
              class="top-menu__submenu-link"
              :class="{ 'top-menu__submenu-link--active': isOwnCardpool }"
              @click="cardpoolMenuOpen = false"
            >
              <svg class="menu-icon" viewBox="0 0 24 24" aria-hidden="true"><path :d="item.icon" /></svg>
              My Cardpool
            </NuxtLink>
          </div>
        </Transition>
      </div>
      </template>
    </div>

    <!-- Desktop auth -->
    <div class="top-menu__auth">
      <!-- Loosters the player could open now; only while there are any, and only on desktop. -->
      <NuxtLink
        v-if="user && openableLoosters > 0"
        to="/shop"
        class="top-menu__loosters"
        :aria-label="loostersLabel"
      >
        <IconsLoosterIcon :size="17" animated />{{ openableLoosters }}
        <UIHoverTip title="Loosters">{{ loostersLabel }}</UIHoverTip>
      </NuxtLink>
      <NuxtLink
        v-if="user && lPointBalance !== null"
        to="/shop"
        class="top-menu__balance"
        :aria-label="balanceLabel"
      >
        <IconsLPointIcon :size="14" />{{ formatLoosterPoints(lPointBalance) }}
        <UIHoverTip title="Your balance">{{ formatLoosterPoints(lPointBalance) }} L-Points</UIHoverTip>
      </NuxtLink>
      <!-- Player menu: My Commanders / Cardpool / Shop History / Open Trades -->
      <UIUserMenu v-if="user" />
      <!-- Settings, Dates, Shop and the other admin pages live behind one entry, switched by the admin nav. -->
      <NuxtLink
        v-if="isAdmin"
        :to="adminItem.to"
        class="top-menu__link"
        :class="{ 'top-menu__link--active': isActive(adminItem) }"
        :aria-label="adminItem.label"
        :title="adminItem.label"
      >
        <svg class="menu-icon" viewBox="0 0 24 24" aria-hidden="true"><path :d="adminItem.icon" /></svg>
      </NuxtLink>
      <!-- Logout lives in the player menu; shown here only when there is no player menu. -->
      <button v-if="!user" type="button" class="top-menu__logout" @click="signOut">Logout</button>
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
      <NuxtLink
        v-if="user && lPointBalance !== null"
        to="/shop"
        class="top-menu__balance"
        :aria-label="balanceLabel"
      >
        <IconsLPointIcon :size="14" />{{ formatLoosterPoints(lPointBalance) }}
        <UIHoverTip title="Your balance">{{ formatLoosterPoints(lPointBalance) }} L-Points</UIHoverTip>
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

    <!-- Mobile drawer: the player's own menu and the main menu side by side.
         A sideways swipe (either way) or the rails switch between them. -->
    <Transition name="drawer-drop">
      <div
        v-if="menuOpen"
        class="top-menu__drawer"
        @touchstart="onSwipeStart"
        @touchmove="onSwipeMove"
        @touchend="onSwipeEnd"
        @touchcancel="onSwipeCancel"
      >
        <div ref="stage" class="drawer-stage" :class="{ 'drawer-stage--settling': settling }">
          <!-- 1 · The user menu, with the main menu's icons as a rail on the right. -->
          <section
            v-if="user"
            class="drawer-pane drawer-pane--user"
            :style="paneStyle('user')"
            :inert="pane !== 'user'"
            aria-label="Your menu"
          >
            <div class="drawer-pane__body">
              <UIUserMenu inline @close="menuOpen = false" />
            </div>
            <nav class="drawer-rail drawer-rail--right" aria-label="Main menu">
              <button type="button" class="drawer-rail__switch" aria-label="Show the main menu" @click="slideTo('main', -1)">
                <span aria-hidden="true">‹</span>
              </button>
              <NuxtLink
                v-for="item in navItems"
                :key="item.to"
                :to="item.to"
                class="drawer-rail__icon"
                :class="{ 'drawer-rail__icon--active': isActive(item) }"
                :aria-label="item.label"
                :title="item.label"
                @click="menuOpen = false"
              >
                <svg class="menu-icon" viewBox="0 0 24 24" aria-hidden="true"><path :d="item.icon" /></svg>
                <span
                  v-if="item.to === '/trades' && (openTradeCount > 0 || unexchangedCount > 0)"
                  class="drawer-rail__dot"
                  :class="{ 'drawer-rail__dot--exchange': unexchangedCount > 0 }"
                  aria-hidden="true"
                />
                <span
                  v-if="item.to === '/shop' && witnessCount > 0"
                  class="drawer-rail__dot drawer-rail__dot--exchange"
                  aria-hidden="true"
                />
              </NuxtLink>
            </nav>
          </section>

          <!-- 2 · The main menu, with the player's portrait as the way back. -->
          <section
            class="drawer-pane drawer-pane--main"
            :style="paneStyle('main')"
            :inert="pane !== 'main'"
            aria-label="Main menu"
          >
            <div v-if="user" class="drawer-rail drawer-rail--left">
              <button type="button" class="drawer-rail__back" :aria-label="`Back to ${shownName}'s menu`" @click="slideTo('user', 1)">
                <PlayersPlayerPortrait v-if="userImageUrl" :name="user" :src="userImageUrl" :size="30" alt="" />
                <span class="drawer-rail__back-arrow" aria-hidden="true">›</span>
              </button>
            </div>
            <div class="drawer-pane__body">
              <template v-for="(item, index) in navItems" :key="item.to">
              <button
                v-if="index === slotIn(navItems.length)"
                type="button"
                class="top-menu__drawer-link top-menu__cake"
                @click="() => { eatCake(); menuOpen = false }"
              >
                <svg class="menu-icon" viewBox="0 0 24 24" aria-hidden="true"><path :d="CAKE_ICON" /></svg>
                <span>Cake</span>
              </button>
              <NuxtLink
                :to="item.to"
                class="top-menu__drawer-link"
                :class="{ 'top-menu__drawer-link--active': isActive(item), 'top-menu__play': item.to === '/play' }"
                @click="menuOpen = false"
              >
                <svg class="menu-icon" viewBox="0 0 24 24" aria-hidden="true"><path :d="item.icon" /></svg>
                <span>{{ item.label }}</span>
                <span
                  v-if="item.to === '/trades' && openTradeCount > 0"
                  class="top-menu__badge"
                  :aria-label="`${openTradeCount} open trade${openTradeCount === 1 ? '' : 's'}`"
                >{{ openTradeCount }}</span>
                <span
                  v-if="item.to === '/trades' && unexchangedCount > 0"
                  class="top-menu__badge top-menu__badge--exchange"
                  :aria-label="unexchangedLabel"
                  :title="unexchangedLabel"
                >{{ unexchangedCount }}</span>
                <span
                  v-if="item.to === '/shop' && witnessCount > 0"
                  class="top-menu__badge top-menu__badge--exchange"
                  :aria-label="witnessLabel"
                  :title="witnessLabel"
                >{{ witnessCount }}</span>
              </NuxtLink>
              </template>
              <template v-if="!user">
                <div class="top-menu__drawer-divider" />
                <button type="button" class="top-menu__drawer-logout" @click="() => { signOut(); menuOpen = false }">
                  Logout
                </button>
              </template>
            </div>
          </section>
        </div>

        <!-- Which of the two panes is showing; follows the finger while swiping. -->
        <div v-if="user" class="drawer-pager" aria-hidden="true">
          <span class="drawer-pager__dot" :style="{ opacity: 1 - progress * 0.65, transform: `scaleX(${1.8 - progress * 0.8})` }" />
          <span class="drawer-pager__dot" :style="{ opacity: 0.35 + progress * 0.65, transform: `scaleX(${1 + progress * 0.8})` }" />
        </div>
      </div>
    </Transition>
    <Teleport to="body">
      <Transition name="drawer-fade">
        <div v-if="menuOpen" class="top-menu-backdrop" aria-hidden="true" @click="menuOpen = false" />
      </Transition>
    </Teleport>
  </nav>
</template>

<script setup lang="ts">
import { formatLoosterPoints } from '~/utils/loosterPoints'
import { formatPlayerName } from '~/utils/playerNames'

const route = useRoute()
const { user, displayName: ownDisplayName, isAdmin, mustChangePassword, logout } = useAuth()
const shownName = computed(() => ownDisplayName.value || user.value || '')

const menuOpen = ref(false)

const profileRoute = computed(() =>
  user.value ? `/players/${encodeURIComponent(formatPlayerName(user.value))}` : '/players',
)

// Close the drawer and the dropdown on any navigation, a change of profile tab included.
watch(() => route.fullPath, () => {
  menuOpen.value = false
  cardpoolMenuOpen.value = false
})

// The page behind the open drawer stays put.
useScrollLock(menuOpen)

const { portraitOf } = usePlayerIcons()

const userImageUrl = computed(() => (user.value ? portraitOf(user.value) : null))

interface NavItem {
  label: string
  to: string
  match: readonly string[]
  /** Path data for a 24×24 line icon (mobile drawer; desktop for the admin gear). */
  icon: string
}

const items: readonly NavItem[] = [
  { label: 'Play a game', to: '/play', match: ['/play', '/mmr-pod-finder'], icon: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18zM10 8.5l5.5 3.5-5.5 3.5z' },
  { label: 'Games', to: '/gameList', match: ['/games', '/gameList'], icon: 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01' },
  { label: 'Players', to: '/players', match: ['/players'], icon: 'M9 11a3.5 3.5 0 1 0 0-7a3.5 3.5 0 1 0 0 7zM2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M16 4.5a3.3 3.3 0 0 1 0 6.3M18 14.4c2 .8 3.5 2.8 3.5 5.6' },
  { label: 'Statistics', to: '/statistics', match: ['/statistics', '/commanders'], icon: 'M4 20h16M7 16v-5M12 16V6M17 16v-8' },
  { label: 'Events', to: '/dates', match: ['/dates'], icon: 'M4 6h16v14H4zM4 10h16M8 3.5v4M16 3.5v4M8 14h3v3H8z' },
  { label: 'Cardpool', to: '/cardpool', match: ['/cardpool'], icon: 'M8 3.5h11v15H8zM5 6.5v14h11' },
  { label: 'Shop', to: '/shop', match: ['/shop'], icon: 'M5 8h14l-1 12H6zM9 8V6.5a3 3 0 0 1 6 0V8' },
  { label: 'Trades', to: '/trades', match: ['/trades'], icon: 'M4 8h14l-3.5-3.5M20 16H6l3.5 3.5' },
]

const desktopItems = items.filter((item) => item.to !== '/players')

/** Settings, Dates, Shop and Players & passwords: one entry, Settings first. */
const adminItem: NavItem = {
  label: 'Admin Options',
  to: '/admin/settings',
  match: ['/admin/settings', '/admin/dates', '/admin/shop', '/admin/players', '/admin/createPlayer'],
  icon: 'M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2zM12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6z',
}

const navItems = computed(() => (isAdmin.value ? [...items, adminItem] : items))

// THERE IS NO CAKE: on 1 page load in 200, a cake between the entries (composables/unlocks/useCake).
const { slotIn, eat: eatCake } = useCake()

// Open trades the player takes part in, as a small count next to "Trades";
// beside it, in red, completed trades whose cards they still have to hand over.
const { openCount: openTradeCount, unexchangedCount } = useOpenTrades()
const unexchangedLabel = computed(() =>
  `${unexchangedCount.value} trade${unexchangedCount.value === 1 ? '' : 's'} with cards you still have to hand over`)
if (import.meta.client) watchOpenTrades()

// Loosters the player has to confirm as their witness: a red count next to "Shop".
const { witnessCount } = usePendingLoosters()
const witnessLabel = computed(() =>
  `${witnessCount.value} Looster${witnessCount.value === 1 ? '' : 's'} waiting for you to confirm as witness`)
if (import.meta.client) watchPendingLoosters()

// The player's L-Point balance, beside their portrait; a click opens the shop.
// Beside it, on desktop, the Loosters they could open now.
const { lPointBalance, openableLoosters } = useLPointBalance()
const balanceLabel = computed(() => `Your balance: ${formatLoosterPoints(lPointBalance.value)} L-Points`)
const loostersLabel = computed(() =>
  `You can open ${openableLoosters.value} Looster${openableLoosters.value === 1 ? '' : 's'}`)
if (import.meta.client) watchLPointBalance()

function isActive(item: NavItem) {
  const path = route.path
  const matchLen = (i: NavItem) =>
    i.match.reduce((best, prefix) => {
      if (path === prefix || path.startsWith(`${prefix}/`)) return Math.max(best, prefix.length)
      return best
    }, 0)
  const myLen = matchLen(item)
  if (myLen === 0) return false
  return [...items, adminItem].every((other) => matchLen(other) <= myLen)
}

// ── Desktop: "My Cardpool" below the Cardpool link ──────────────────────────
// Opens on mouse hover or keyboard focus. A tap just follows the link.

const cardpoolMenuOpen = ref(false)

const ownCardpoolRoute = computed(() => ({ path: profileRoute.value, query: { tab: 'cardpool' } }))
const isOwnCardpool = computed(() => route.path === profileRoute.value && route.query.tab === 'cardpool')

function onItemEnter(event: PointerEvent, item: NavItem) {
  if (event.pointerType === 'mouse') cardpoolMenuOpen.value = item.to === '/cardpool'
}

function onItemLeave(event: PointerEvent) {
  if (event.pointerType === 'mouse') cardpoolMenuOpen.value = false
}

function onItemFocus(event: FocusEvent, item: NavItem) {
  // Not on a click or tap, which focuses the link too.
  if (item.to === '/cardpool' && (event.target as HTMLElement).matches(':focus-visible')) cardpoolMenuOpen.value = true
}

function onItemBlur(event: FocusEvent) {
  if (!(event.currentTarget as HTMLElement).contains(event.relatedTarget as Node | null)) cardpoolMenuOpen.value = false
}

function closeCardpoolMenuOnEscape(event: KeyboardEvent) {
  if (event.key === 'Escape') cardpoolMenuOpen.value = false
}

watch(cardpoolMenuOpen, (isOpen) => {
  if (isOpen) document.addEventListener('keydown', closeCardpoolMenuOnEscape)
  else document.removeEventListener('keydown', closeCardpoolMenuOnEscape)
})
onBeforeUnmount(() => document.removeEventListener('keydown', closeCardpoolMenuOnEscape))

// ── Mobile drawer: two panes, swiped between ────────────────────────────────
// The showing pane follows the finger; the other one rides in beside it from
// whichever side the swipe opens up, so either direction switches.

type Pane = 'user' | 'main'

const pane = ref<Pane>('user')
/** Offset of the showing pane, in px. */
const dragX = ref(0)
/** Animating to rest after a swipe or a tap on a rail. */
const settling = ref(false)
const stage = ref<HTMLElement | null>(null)
let stageWidth = 1
let settleTimer: ReturnType<typeof setTimeout> | undefined

const SETTLE_MS = 300

function measure() {
  stageWidth = stage.value?.clientWidth || window.innerWidth || 1
}

function paneStyle(which: Pane) {
  if (which === pane.value) return { transform: `translate3d(${dragX.value}px, 0, 0)` }
  if (dragX.value === 0) return { transform: 'translate3d(100%, 0, 0)', visibility: 'hidden' as const }
  const side = dragX.value < 0 ? 1 : -1
  return { transform: `translate3d(${side * stageWidth + dragX.value}px, 0, 0)` }
}

/** 0 = the user menu shows, 1 = the main menu. */
const progress = computed(() => {
  const moved = Math.min(1, Math.abs(dragX.value) / stageWidth)
  return pane.value === 'user' ? moved : 1 - moved
})

const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))

/**
 * Slide to `target`; `direction` is where the showing pane goes (-1 left, 1 right).
 * Sliding to the pane already showing springs it back into place.
 */
async function slideTo(target: Pane, direction: -1 | 1) {
  if (settling.value) return
  measure()
  if (target === pane.value) {
    if (dragX.value === 0) return
    settling.value = true
    dragX.value = 0
    settleTimer = setTimeout(() => (settling.value = false), SETTLE_MS)
    return
  }
  // A tap: put the incoming pane on its side first, then let it travel.
  if (dragX.value === 0) {
    dragX.value = direction * 0.01
    await nextFrame()
  }
  settling.value = true
  dragX.value = direction * stageWidth
  settleTimer = setTimeout(() => {
    pane.value = target
    dragX.value = 0
    settling.value = false
  }, SETTLE_MS)
}

let swipe: { x: number, y: number, time: number, axis: 'x' | 'y' | null } | null = null

function onSwipeStart(event: TouchEvent) {
  const touch = event.touches[0]
  if (!user.value || settling.value || event.touches.length !== 1 || !touch) {
    swipe = null
    return
  }
  measure()
  swipe = { x: touch.clientX, y: touch.clientY, time: event.timeStamp, axis: null }
}

function onSwipeMove(event: TouchEvent) {
  const touch = event.touches[0]
  if (!swipe || !touch) return
  const dx = touch.clientX - swipe.x
  const dy = touch.clientY - swipe.y
  if (!swipe.axis) {
    if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return
    swipe.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y'
  }
  if (swipe.axis !== 'x') return
  if (event.cancelable) event.preventDefault()
  dragX.value = Math.max(-stageWidth, Math.min(stageWidth, dx))
}

function onSwipeEnd(event: TouchEvent) {
  if (!swipe || swipe.axis !== 'x') {
    swipe = null
    return
  }
  const dx = dragX.value
  const speed = Math.abs(dx) / Math.max(1, event.timeStamp - swipe.time)
  swipe = null
  const direction = dx < 0 ? -1 : 1
  const flicked = speed > 0.35 && Math.abs(dx) > 24
  if (Math.abs(dx) > stageWidth * 0.22 || flicked) void slideTo(pane.value === 'user' ? 'main' : 'user', direction)
  else void slideTo(pane.value, direction)
}

function onSwipeCancel() {
  if (swipe?.axis === 'x') void slideTo(pane.value, 1)
  swipe = null
}

// Every opening starts on the player's own menu.
watch(menuOpen, () => {
  clearTimeout(settleTimer)
  swipe = null
  settling.value = false
  dragX.value = 0
  pane.value = user.value ? 'user' : 'main'
})

// Wider than the mobile breakpoint the drawer is not shown: do not leave it open.
let desktopQuery: MediaQueryList | undefined
const closeOnDesktop = (event: MediaQueryListEvent) => { if (event.matches) menuOpen.value = false }
onMounted(() => {
  desktopQuery = window.matchMedia('(min-width: 1025px)')
  desktopQuery.addEventListener('change', closeOnDesktop)
})
onBeforeUnmount(() => {
  clearTimeout(settleTimer)
  desktopQuery?.removeEventListener('change', closeOnDesktop)
})

// ── Desktop: one line, whatever the width ───────────────────────────────────
// How much fits depends on the content too (name, badges, balance, admin gear), so it is
// measured: the menu gives things up one step at a time until nothing wraps. What each
// step drops is in the styles, under `data-compact`.

const menuEl = ref<HTMLElement | null>(null)
const MAX_COMPACT = 5

/** Whether the brand, links and player's corner are on more than one line. */
function isWrapped(menu: HTMLElement) {
  const boxes = [...menu.children]
    .map((child) => child.getBoundingClientRect())
    .filter((box) => box.width > 0)
  return Math.max(...boxes.map((box) => box.top)) >= Math.min(...boxes.map((box) => box.bottom))
}

/** Set directly on the element, not through a ref: every step is measured before the next paint. */
function fitMenu() {
  const menu = menuEl.value
  if (!menu) return
  let step = 0
  menu.dataset.compact = '0'
  if (!desktopQuery?.matches) return
  while (step < MAX_COMPACT && isWrapped(menu)) menu.dataset.compact = String(++step)
}

// A hidden count or balance changes no size when it changes, so it is watched here.
watch([openableLoosters, lPointBalance], fitMenu, { flush: 'post' })

// The menu is sticky: its measured height goes to --top-menu-height on <html>,
// so sticky page parts can sit below it.
let menuObserver: ResizeObserver | null = null

function publishMenuHeight() {
  if (!menuEl.value) return
  document.documentElement.style.setProperty('--top-menu-height', `${Math.ceil(menuEl.value.getBoundingClientRect().height)}px`)
}

function updateMenuSize() {
  fitMenu()
  publishMenuHeight()
}

onMounted(() => {
  updateMenuSize()
  if (typeof ResizeObserver === 'undefined' || !menuEl.value) return
  menuObserver = new ResizeObserver(updateMenuSize)
  // The menu for the window's width, its parts for their content (badges, name, fonts).
  menuObserver.observe(menuEl.value)
  for (const part of menuEl.value.querySelectorAll('.top-menu__links, .top-menu__auth')) menuObserver.observe(part)
})
onBeforeUnmount(() => {
  menuObserver?.disconnect()
  // Admin pages bring their own menu: during navigation the next one may already be up.
  const otherMenu = [...document.querySelectorAll('.top-menu')].some((element) => element !== menuEl.value)
  if (!otherMenu) document.documentElement.style.removeProperty('--top-menu-height')
})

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
  // A layer of its own: the fire repaints every frame, and only this plate should,
  // not the whole sticky menu with it.
  will-change: transform;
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

.top-menu__item {
  position: relative;
  display: flex;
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

// The cake (composables/unlocks/useCake): a menu entry like the others, as a button.
.top-menu__cake {
  appearance: none;
  border: 0;
  background: transparent;
  cursor: pointer;
}

// Dropdown below a link, styled like the player menu's panel. It touches the link,
// so the pointer can move into it without leaving the entry.
.top-menu__submenu {
  position: absolute;
  top: 100%;
  left: 0;
  z-index: 50;
  min-width: 100%;
  padding: $spacing-1 0;
  border: 1px solid rgba($color-accent, 0.3);
  background: linear-gradient(180deg, #15120f, #0a0908);
  box-shadow: 0 1.2rem 3rem rgba(0, 0, 0, 0.7);
}

.top-menu__submenu-link {
  display: flex;
  align-items: center;
  gap: $spacing-2;
  padding: 10px $spacing-4;
  border-left: 2px solid transparent;
  color: $color-text-muted;
  text-decoration: none;
  white-space: nowrap;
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
}

.submenu-pop-enter-active,
.submenu-pop-leave-active {
  transition: opacity 140ms ease;
}

.submenu-pop-enter-from,
.submenu-pop-leave-to {
  opacity: 0;
}

.menu-icon {
  flex-shrink: 0;
  width: 20px;
  height: 20px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.6;
  stroke-linecap: round;
  stroke-linejoin: round;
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

// Cards still to hand over (completed trades, not exchanged): red pill, gilt number.
.top-menu__badge--exchange {
  background: $color-danger;
  color: $color-accent;
}

.top-menu__badge + .top-menu__badge {
  margin-left: 4px;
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

// L-Point balance beside the player's portrait: left of it on desktop, right of it on mobile.
// In the purple of the L-Point icon (assets/img/icons/l_points.svg).
$lp-light: #c0a2fb;

.top-menu__balance {
  position: relative; // for its mouse-over
  display: inline-flex;
  align-items: center;
  align-self: center;
  color: $lp-light;
  font-family: $font-family-ui;
  font-size: 0.7rem;
  font-weight: $font-weight-normal;
  font-variant-numeric: tabular-nums;
  line-height: 1;
  white-space: nowrap;
  text-decoration: none;
  transition: color $transition-fast, opacity $transition-fast;

  &:hover {
    color: color-mix(in srgb, $lp-light 70%, #fff);
  }

  &:focus-visible {
    outline: 1px solid $color-accent;
    outline-offset: 2px;
  }
}

// Loosters the player could open, left of the balance: the packs' gold, softly glowing.
.top-menu__loosters {
  position: relative; // for its mouse-over
  display: inline-flex;
  align-items: center;
  align-self: center;
  gap: 4px;
  color: $color-accent;
  font-family: $font-family-ui;
  font-size: 0.7rem;
  font-weight: $font-weight-normal;
  font-variant-numeric: tabular-nums;
  line-height: 1;
  white-space: nowrap;
  text-decoration: none;
  text-shadow: 0 0 8px rgba($color-accent, 0.35);
  transition: color $transition-fast;

  &:hover {
    color: $color-accent-light;
  }

  &:focus-visible {
    outline: 1px solid $color-accent;
    outline-offset: 2px;
  }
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

// ── Narrow desktop: gives things up step by step, before it would wrap (fitMenu) ──

// 1 · The season beside the logo, and some air between the links.
.top-menu:where(:not([data-compact='0'])) {
  .top-menu__brand-season {
    display: none;
  }

  .top-menu__link {
    padding: 0 10px;
  }
}

// 2 · The Loosters the player could open.
.top-menu:is([data-compact='2'], [data-compact='3'], [data-compact='4'], [data-compact='5']) .top-menu__loosters {
  display: none;
}

// 3 · The L-Point balance (the mobile bar keeps its own).
.top-menu:is([data-compact='3'], [data-compact='4'], [data-compact='5']) .top-menu__auth .top-menu__balance {
  display: none;
}

// 4 · The logo.
.top-menu:is([data-compact='4'], [data-compact='5']) .top-menu__brand {
  display: none;
}

// 5 · Only with a long name and every badge showing: the last air between the links.
.top-menu:where([data-compact='5']) {
  gap: $spacing-2;

  .top-menu__link {
    padding: 0 5px;
  }
}

// ── Tablet & mobile: hamburger menu ───────────────────────────────────────────

@media (max-width: 1024px) {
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

  .top-menu__mobile-bar {
    display: flex;
    width: 100%;
    align-items: center;
    justify-content: space-between;
    gap: $spacing-2;
  }

  // Right after the name, not centred between it and the hamburger.
  .top-menu__mobile-bar .top-menu__balance {
    margin-right: auto;
  }

  // Holds both panes; scrolls on its own when taller than the screen, never the page.
  .top-menu__drawer {
    display: flex;
    flex-direction: column;
    width: 100%;
    max-height: calc(100dvh - 64px);
    margin-top: $spacing-2;
    padding: $spacing-2 0 $spacing-1;
    border-top: 1px solid rgba($color-accent, 0.18);
    overflow-y: auto;
    overscroll-behavior: contain;
    touch-action: pan-y;
  }

  .top-menu__drawer-link {
    display: flex;
    align-items: center;
    gap: $spacing-3;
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

  .top-menu__drawer-link.top-menu__cake {
    width: 100%;
    text-align: left;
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

  // ── Panes ──
  // Stacked in one grid cell: the drawer keeps the height of the taller one, so
  // it does not jump while they trade places.
  .drawer-stage {
    display: grid;
    overflow: hidden;
    overflow: clip;
  }

  .drawer-pane {
    display: grid;
    grid-area: 1 / 1;
    min-width: 0;
    will-change: transform;
  }

  .drawer-stage--settling .drawer-pane {
    transition: transform 300ms cubic-bezier(0.22, 0.8, 0.24, 1);
  }

  .drawer-pane--user {
    grid-template-columns: minmax(0, 1fr) auto;
  }

  .drawer-pane--main {
    grid-template-columns: auto minmax(0, 1fr);
  }

  .drawer-pane__body {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  // ── Rails: the other pane, peeking in at the edge ──
  .drawer-rail {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
    width: 46px;
    padding: 2px 0;

    &--right {
      border-left: 1px solid rgba($color-accent, 0.16);
      background: linear-gradient(90deg, rgba($color-accent, 0.04), transparent);
    }

    &--left {
      border-right: 1px solid rgba($color-accent, 0.16);
      background: linear-gradient(270deg, rgba($color-accent, 0.04), transparent);
    }
  }

  .drawer-rail__switch,
  .drawer-rail__back {
    appearance: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 2px;
    border: 0;
    background: none;
    color: $color-accent;
    cursor: pointer;
  }

  .drawer-rail__switch {
    width: 36px;
    height: 30px;
    font-size: 1.3rem;
    line-height: 1;
    animation: drawer-nudge-left 2.4s ease-in-out infinite;
  }

  .drawer-rail__back {
    flex-direction: column;
    padding: 6px 0;
  }

  .drawer-rail__back-arrow {
    font-size: 1.3rem;
    line-height: 1;
    animation: drawer-nudge-right 2.4s ease-in-out infinite;
  }

  .drawer-rail__icon {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 36px;
    height: 36px;
    color: rgba($color-text-muted, 0.8);
    transition: color $transition-fast, background $transition-fast;

    &:hover {
      color: $color-text;
      background: rgba($color-primary, 0.1);
    }

    &--active {
      color: $color-accent;
      background: rgba($color-primary, 0.16);
      box-shadow: inset -2px 0 0 $color-primary-light;
    }
  }

  // Open trades waiting: a dot on the Trades icon.
  .drawer-rail__dot {
    position: absolute;
    top: 6px;
    right: 6px;
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: $color-accent;
    box-shadow: 0 0 0 2px rgba(0, 0, 0, 0.7);

    // Cards still to hand over outrank open trades.
    &--exchange {
      background: $color-danger;
    }
  }

  .top-menu__drawer-link .top-menu__badge {
    margin-left: auto;
  }

  .top-menu__drawer-link .top-menu__badge + .top-menu__badge {
    margin-left: 4px;
  }

  // ── Pager: two pills, the wide one marks the showing pane ──
  .drawer-pager {
    display: flex;
    justify-content: center;
    gap: 6px;
    padding: $spacing-2 0 2px;
  }

  .drawer-pager__dot {
    width: 10px;
    height: 3px;
    border-radius: $border-radius-full;
    background: $color-accent;
  }

  .drawer-stage--settling + .drawer-pager .drawer-pager__dot {
    transition: transform 300ms cubic-bezier(0.22, 0.8, 0.24, 1), opacity 300ms ease;
  }
}

// Behind the open drawer: dims the page, a tap closes the menu.
.top-menu-backdrop {
  position: fixed;
  inset: 0;
  z-index: 39;
  background: rgba(0, 0, 0, 0.55);
}

.drawer-fade-enter-active,
.drawer-fade-leave-active {
  transition: opacity 180ms ease;
}

.drawer-fade-enter-from,
.drawer-fade-leave-to {
  opacity: 0;
}

.drawer-drop-enter-active,
.drawer-drop-leave-active {
  transition: opacity 180ms ease, transform 180ms ease;
}

.drawer-drop-enter-from,
.drawer-drop-leave-to {
  opacity: 0;
  transform: translateY(-6px);
}

@keyframes drawer-nudge-left {
  0%, 70%, 100% { transform: translateX(0); }
  80% { transform: translateX(-4px); }
  90% { transform: translateX(1px); }
}

@keyframes drawer-nudge-right {
  0%, 70%, 100% { transform: translateX(0); }
  80% { transform: translateX(4px); }
  90% { transform: translateX(-1px); }
}

@media (prefers-reduced-motion: reduce) {
  .drawer-stage--settling .drawer-pane,
  .drawer-stage--settling + .drawer-pager .drawer-pager__dot {
    transition-duration: 1ms;
  }

  .drawer-rail__switch,
  .drawer-rail__back-arrow {
    animation: none;
  }
}
</style>
