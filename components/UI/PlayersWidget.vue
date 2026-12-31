<template>
  <!-- Desktop only. At rest a slim rail of portraits (a tab on narrower screens);
       hovering it, or its head button, opens names and cardpool links. Portraits stay
       where they are when the rail opens, so a click on one always hits it. -->
  <aside
    v-if="players.length"
    ref="root"
    class="players-widget"
    :class="{ 'players-widget--open': open }"
    aria-label="Players"
    @pointerenter="onPointerEnter"
    @pointerleave="onPointerLeave"
    @focusout="onFocusOut"
    @keydown.esc="open = false"
  >
    <button
      type="button"
      class="players-widget__head"
      :aria-expanded="open"
      :aria-controls="listId"
      :aria-label="`Players, ${onlineCount} online${awayCount ? `, ${awayCount} away` : ''}`"
      @click="onHeadClick"
    >
      <span class="players-widget__title">Players</span>
      <span class="players-widget__count" :class="{ 'players-widget__count--none': !onlineCount }">
        <span class="players-widget__dot" aria-hidden="true" />
        {{ onlineCount }}<span class="players-widget__count-label">online<span v-if="awayCount" class="players-widget__count-away"> · {{ awayCount }} away</span></span>
      </span>
    </button>

    <div :id="listId" class="players-widget__body">
      <ul class="players-widget__list">
        <li
          v-for="player in players"
          :key="player.name"
          class="players-widget__row"
          :class="`players-widget__row--${player.presence}`"
          @contextmenu.prevent="!player.fake && openMenu(player.name, $event)"
        >
          <!-- Tom (utils/tom) has no profile: a click opens his chat. -->
          <button
            v-if="player.fake"
            type="button"
            class="players-widget__player players-widget__player--button"
            :title="`Chat with ${player.shownName}`"
            :aria-label="`Chat with ${player.shownName}`"
            @click="openChat(player.name); open = false"
          >
            <span class="players-widget__portrait">
              <PlayersPlayerPortrait :name="player.name" :size="32" alt="" />
              <span class="players-widget__dot players-widget__dot--portrait players-widget__dot--online" aria-hidden="true" />
            </span>
            <span class="players-widget__name">{{ player.shownName }}</span>
          </button>
          <NuxtLink
            v-else
            :to="player.path"
            class="players-widget__player"
            :class="{ 'players-widget__player--active': isActive(player.path, 'commanders') }"
            :title="`${player.shownName}'s profile${player.status ? ` (${player.status.toLowerCase()})` : ''}`"
            :aria-label="`${player.shownName}'s profile${player.status ? `, ${player.status.toLowerCase()}` : ''}`"
            @click="open = false"
          >
            <span class="players-widget__portrait">
              <PlayersPlayerPortrait :name="player.name" :size="32" :muted="!player.status" alt="" />
              <span v-if="player.status" class="players-widget__dot players-widget__dot--portrait" :class="`players-widget__dot--${player.presence}`" aria-hidden="true" />
            </span>
            <span class="players-widget__name">
              {{ player.shownName }}
              <small v-if="player.presence === 'away' || player.presence === 'playing'" class="players-widget__status">{{ player.status }}</small>
            </span>
          </NuxtLink>
          <NuxtLink
            v-if="!player.fake"
            :to="{ path: player.path, query: { tab: 'cardpool' } }"
            class="players-widget__cardpool"
            :class="{ 'players-widget__cardpool--active': isActive(player.path, 'cardpool') }"
            :aria-label="`${player.shownName}'s cardpool`"
            @click="open = false"
          >
            <svg viewBox="0 0 20 20" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.4"><rect x="6.5" y="4" width="9" height="13" /><path d="M4 14.5 V2.5 H12" /></g></svg>
            Cardpool
          </NuxtLink>
        </li>
      </ul>
      <NuxtLink to="/players" class="players-widget__all" @click="open = false">
        All<span class="players-widget__all-label">&nbsp;players <span aria-hidden="true">→</span></span>
      </NuxtLink>
    </div>

    <PlayersCardpoolContextMenu
      :open="Boolean(menu.player)"
      :title="displayName(menu.player)"
      :items="menuItems"
      :x="menu.x"
      :y="menu.y"
      @select="onMenuSelect"
      @close="closeMenu"
    />
    <!-- Out of the rail: its transform would pin a fixed element to it. -->
    <Teleport to="body">
      <p v-if="toast" class="players-widget__toast" role="status">{{ toast }}</p>
    </Teleport>
  </aside>
</template>

<script setup lang="ts">
import type { CardMenuItem } from '~/utils/cardpool'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import { TOM } from '~/utils/tom'

const route = useRoute()
const { user } = useAuth()
const { displayName } = usePlayerNames()
const { standings } = useLeagueState()
const { presenceOf } = usePlayerPresence()
const { tom } = useUnlocks()

const listId = useId()
const root = ref<HTMLElement | null>(null)

// Everyone but the logged-in player: their own pages are in the user menu.
// The order is fixed, so rows do not move under the pointer as players come and go.
const players = computed(() => {
  const own = normalizeDeckIdentityKey(user.value ?? '')
  const rows = standings.value
    .map(({ name }) => ({ name, key: normalizeDeckIdentityKey(name) }))
    .filter(({ key }) => key !== own)
    .map(({ name }) => {
      const presence = presenceOf(name)
      return {
        name,
        shownName: displayName(name),
        path: `/players/${encodeURIComponent(name)}`,
        presence,
        status: presence === 'offline' ? '' : PRESENCE_LABELS[presence],
        fake: false,
      }
    })
  // Tom (utils/tom): while he waits for this player tonight, and for good once he is their friend.
  if (tom.value) rows.push({ name: TOM.name, shownName: TOM.name, path: '', presence: 'online', status: PRESENCE_LABELS.online, fake: true })
  return rows.sort((left, right) => left.shownName.localeCompare(right.shownName))
})
// Someone at a table is online too, only busy.
const onlineCount = computed(() => players.value.filter(({ presence }) => presence === 'online' || presence === 'playing').length)
const awayCount = computed(() => players.value.filter(({ presence }) => presence === 'away').length)

function isActive(path: string, tab: 'commanders' | 'cardpool') {
  if (route.path !== path && route.path !== decodeURIComponent(path)) return false
  return (typeof route.query.tab === 'string' ? route.query.tab : 'commanders') === tab
}

// ── Opening: hover with a mouse, the head button by touch or keyboard ────────

const open = ref(false)
let hovered = false
let closeTimer: ReturnType<typeof setTimeout> | undefined

function onPointerEnter(event: PointerEvent) {
  if (event.pointerType !== 'mouse') return
  hovered = true
  clearTimeout(closeTimer)
  open.value = true
}

function onPointerLeave(event: PointerEvent) {
  if (event.pointerType !== 'mouse') return
  hovered = false
  clearTimeout(closeTimer)
  // The pointer went to the right-click menu: the list stays until that closes.
  if (menu.player) return
  closeTimer = setTimeout(() => (open.value = false), 180)
}

function onHeadClick() {
  // Under the mouse it is already open; a click does not close it again.
  open.value = hovered || !open.value
}

function onFocusOut(event: FocusEvent) {
  const next = event.relatedTarget as Node | null
  if (next && !hovered && !root.value?.contains(next)) open.value = false
}

function onOutsidePointer(event: PointerEvent) {
  if (!root.value?.contains(event.target as Node)) open.value = false
}

// ── Right-click menu of a player ─────────────────────────────────────────────

const { openChat } = useChat()
const { tradeMenuItem, openTradeWithPlayer } = useTradeWithPlayer()
const menu = reactive({ player: '', x: 0, y: 0 })
const menuItems = computed<CardMenuItem[]>(() => [
  {
    key: 'chat', label: 'Chat', icon: '❝',
    hint: menu.player && presenceOf(menu.player) === 'offline' ? 'Offline: messages cannot arrive now' : undefined,
  },
  ...(menu.player ? [tradeMenuItem(menu.player)] : []),
])

function openMenu(player: string, event: MouseEvent) {
  Object.assign(menu, { player, x: event.clientX, y: event.clientY })
}

function closeMenu() {
  menu.player = ''
  if (!hovered) open.value = false
}

async function onMenuSelect(key: string) {
  if (key === 'chat') openChat(menu.player)
  if (key === 'trade') {
    const problem = await openTradeWithPlayer(menu.player)
    if (problem) showToast(problem)
  }
}

const toast = ref('')
let toastTimer: ReturnType<typeof setTimeout> | undefined
function showToast(message: string) {
  toast.value = message
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => (toast.value = ''), 4000)
}

// ── Room for the rail ────────────────────────────────────────────────────────
// The rail lies over the right edge of the window. Layouts wider than the page column
// (the cardpools) keep clear of it with --players-rail-width on <html>: what the rail
// takes at rest from the window's right edge, scrollbar included, so it adds to 100vw sums.
// Opened, it is a popup over the page and the value stays as it was.
let railObserver: ResizeObserver | null = null

function publishRailWidth() {
  if (open.value) return
  const rect = root.value?.getBoundingClientRect()
  const space = rect?.width ? Math.ceil(window.innerWidth - rect.left) : 0
  document.documentElement.style.setProperty('--players-rail-width', `${space}px`)
}

watch(root, (element, previous) => {
  if (previous) railObserver?.unobserve(previous)
  if (element) railObserver?.observe(element)
  publishRailWidth()
}, { flush: 'post' })
watch(open, publishRailWidth, { flush: 'post' })

onMounted(() => {
  document.addEventListener('pointerdown', onOutsidePointer)
  // The window's width moves the rail between tab and portraits, and hides it on tablets.
  window.addEventListener('resize', publishRailWidth)
  if (typeof ResizeObserver !== 'undefined') {
    railObserver = new ResizeObserver(publishRailWidth)
    if (root.value) railObserver.observe(root.value)
  }
  publishRailWidth()
})
onBeforeUnmount(() => {
  clearTimeout(closeTimer)
  clearTimeout(toastTimer)
  document.removeEventListener('pointerdown', onOutsidePointer)
  window.removeEventListener('resize', publishRailWidth)
  railObserver?.disconnect()
  document.documentElement.style.removeProperty('--players-rail-width')
})
</script>

<style lang="scss" scoped>
$online-color: #8fbf73;
// From here on the rail fits beside the page (1445px wide); below, only the tab does.
$rail-from: 1560px;

.players-widget {
  position: fixed;
  top: 50%;
  right: 0;
  z-index: 38; // below the top menu and its popups
  display: flex;
  flex-direction: column;
  max-height: calc(100vh - 11rem);
  border: 1px solid rgba($color-accent, 0.3);
  border-right: 0;
  background:
    radial-gradient(120% 60% at 50% 0%, rgba($color-accent, 0.07), transparent 65%),
    linear-gradient(180deg, #15120f, #0a0908);
  box-shadow: 0 0.6rem 1.8rem rgba(0, 0, 0, 0.6);
  color: $color-text;
  transform: translateY(-50%);

  &--open {
    width: 17rem;
    box-shadow: 0 1.2rem 3rem rgba(0, 0, 0, 0.7);
  }
}

// The player page's toast. Scoped styles still reach it: the attribute goes with it to the body.
.players-widget__toast {
  position: fixed;
  left: 50%;
  bottom: $spacing-6;
  z-index: 10002;
  max-width: min(520px, calc(100vw - 2rem));
  margin: 0;
  padding: 10px 16px;
  border: 1px solid rgba($color-accent, 0.35);
  background: #0e0c0a;
  box-shadow: 0 14px 30px -12px rgba(0, 0, 0, 0.95);
  color: $color-text;
  font-size: $font-size-sm;
  transform: translateX(-50%);
}

.players-widget__head {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: center;
  gap: $spacing-2;
  height: 38px; // the same at rest and open: the rows must not move
  padding: 0 6px;
  border: 0;
  border-bottom: 1px solid $border-color;
  background: none;
  color: $color-text-muted;
  cursor: pointer;

  .players-widget--open & {
    justify-content: space-between;
    padding: 0 $spacing-3;
  }
}

.players-widget__title {
  color: $color-accent;
  @include ui-label(0.68rem);
}

.players-widget__count {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: $online-color;
  @include ui-label(0.66rem);

  &--none {
    color: $color-text-muted;
  }
}

.players-widget__count-label {
  .players-widget:not(.players-widget--open) & {
    display: none;
  }
}

.players-widget__dot {
  flex: none;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: $online-color;
  box-shadow: 0 0 6px rgba($online-color, 0.7);

  .players-widget__count--none & {
    background: $color-text-muted;
    box-shadow: none;
    opacity: 0.6;
  }

  &--portrait {
    position: absolute;
    right: 1px;
    bottom: 1px;
    width: 9px;
    height: 9px;
    box-shadow: 0 0 0 2px #0f0d0b, 0 0 8px 2px rgba($online-color, 0.6);
  }

  &--away {
    background: $color-warning;
    box-shadow: 0 0 0 2px #0f0d0b;
  }

  &--playing {
    background: $color-primary-light;
    box-shadow: 0 0 0 2px #0f0d0b;
  }
}

.players-widget__body {
  display: flex;
  flex-direction: column;
  min-height: 0;
}

.players-widget__list {
  min-height: 0;
  margin: 0;
  padding: 4px 0;
  overflow: hidden auto;
  list-style: none;
  scrollbar-width: none; // one would push the portraits aside
}

.players-widget__row {
  display: flex;
  flex-direction: row-reverse;
  align-items: center;

  .players-widget--open & {
    padding-left: $spacing-3;
    transition: background $transition-fast;

    &:hover,
    &:focus-within {
      background: rgba($color-primary, 0.12);
    }
  }
}

.players-widget__player {
  display: flex;
  flex-direction: row-reverse;
  flex: 1;
  align-items: center;
  gap: $spacing-3;
  min-width: 0;
  padding: 4px 8px;
  color: $color-text-muted;
  text-decoration: none;
  @include ui-label(0.74rem);
  transition: color $transition-fast;

  .players-widget__row--online &,
  .players-widget__row--playing & {
    color: $color-text;
  }

  &:hover {
    color: $color-accent-light;
  }

  // Tom's row (no profile to link to) looks like the others.
  &--button {
    border: 0;
    background: none;
    cursor: pointer;
    text-align: inherit;
  }

  &:focus-visible {
    outline-offset: -2px;
  }

  &.players-widget__player--active {
    color: $color-accent;
  }
}

.players-widget__portrait {
  position: relative;
  display: inline-flex;
  flex: none;
}

.players-widget__name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  text-align: right;
}

// Under the name, within the portrait's height: the rows keep theirs.
.players-widget__status {
  display: block;
  margin-top: 2px;
  font-size: 0.56rem;
  line-height: 1;
  color: $color-warning;

  .players-widget__row--playing & {
    color: $color-primary-light;
  }
}

.players-widget__count-away {
  color: $color-warning;
}

.players-widget__cardpool {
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
  }
}

.players-widget__all {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: center;
  height: 34px;
  padding: 0 $spacing-3;
  border-top: 1px solid $border-color;
  color: $color-accent;
  text-decoration: none;
  @include ui-label(0.66rem);

  .players-widget--open & {
    justify-content: flex-end;
  }

  &:hover {
    color: $color-accent-light;
  }
}

// At rest: portraits only.
.players-widget:not(.players-widget--open) {
  .players-widget__title,
  .players-widget__name,
  .players-widget__cardpool,
  .players-widget__all-label {
    display: none;
  }
}

// Narrower desktops: at rest a tab that fits in the page's side padding.
@media (max-width: #{$rail-from - 1px}) {
  .players-widget:not(.players-widget--open) {
    .players-widget__body {
      display: none;
    }

    .players-widget__head {
      flex-direction: column;
      height: auto;
      padding: $spacing-3 5px;
      border-bottom: 0;
    }

    .players-widget__title {
      display: block;
      writing-mode: vertical-rl;
      transform: rotate(180deg);
    }

    .players-widget__count {
      flex-direction: column;
      letter-spacing: 0;
    }
  }
}

// Tablet and mobile: the menu drawer has the Players entry.
@media (max-width: $breakpoint-lg) {
  .players-widget {
    display: none;
  }
}
</style>
