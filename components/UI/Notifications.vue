<template>
  <aside v-if="notifications.length" class="notifications" :class="{ 'notifications--collapsed': collapsed }" aria-label="Notifications">
    <span class="notifications__corner notifications__corner--tl" aria-hidden="true" />
    <span class="notifications__corner notifications__corner--br" aria-hidden="true" />

    <header class="notifications__head">
      <button
        type="button"
        class="notifications__toggle"
        :aria-expanded="!collapsed"
        aria-controls="notifications-list"
        @click="collapsed = !collapsed"
      >
        <span class="notifications__sigil" aria-hidden="true">◆</span>
        <span class="notifications__heading">Missives</span>
        <span class="notifications__count">{{ notifications.length }}</span>
        <span class="notifications__chevron" aria-hidden="true">{{ collapsed ? '▴' : '▾' }}</span>
      </button>
      <button
        v-if="!collapsed && notifications.length > 1"
        type="button"
        class="notifications__clear"
        @click="dismissAll"
      >
        Dismiss all
      </button>
    </header>

    <ul v-show="!collapsed" id="notifications-list" class="notifications__list" aria-live="polite">
      <li
        v-for="(item, index) in notifications.slice(0, MAX_SHOWN)"
        :key="item.id"
        class="notice"
        :class="[`notice--${tone(item)}`, {
          'notice--link': MISSIVE_PAGES[item.type] || item.type === 'unlock.riddle',
          'notice--riddle': item.type === 'unlock.riddle',
          'notice--clippy': item.unlock === 'clippy',
          'notice--unlock': isRelic(item),
          'notice--first': index === 0,
          'notice--last': index === Math.min(notifications.length, MAX_SHOWN) - 1,
        }]"
        @click="item.type === 'unlock.riddle' ? openRiddle(item) : openPage(item)"
        @pointermove="isRelic(item) && trackShine($event)"
      >
        <!-- An unlock glows gold, with sparks rising through it. -->
        <div v-if="isRelic(item)" class="notice__sparks" aria-hidden="true"><UIPlayEmbers gold :speed="1.2" :max="16" /></div>
        <span v-if="unlockIcon(item)" class="notice__picture" aria-hidden="true"><img :src="unlockIcon(item)!" alt=""></span>
        <span v-else class="notice__icon" aria-hidden="true"><span>{{ icon(item) }}</span></span>
        <div class="notice__body">
          <p class="notice__title">
            {{ withDisplayNames(item.title, item.players) }}
            <time class="notice__time" :datetime="item.createdAt">{{ timeAgo(item.createdAt) }}</time>
          </p>
          <p class="notice__message" :class="{ 'notice__message--verse': item.type === 'unlock.riddle' }">{{ withDisplayNames(item.message, item.players) }}</p>
          <!-- RIDDLES IN THE DARK (server/utils/riddles): clicking the riddle opens a field for the answer. -->
          <form v-if="item.type === 'unlock.riddle' && riddleOpen === item.id" class="notice__riddle" @click.stop @submit.prevent="answerRiddle(item)">
            <input
              ref="riddleField"
              v-model="riddleText"
              type="text"
              class="notice__riddle-field"
              maxlength="100"
              autocomplete="off"
              spellcheck="false"
              aria-label="Your answer"
              placeholder="What is it?"
              :disabled="riddleBusy"
            >
            <button type="submit" class="notice__open notice__riddle-answer" :disabled="riddleBusy || !riddleText.trim()">Answer</button>
            <p v-if="riddleHint" class="notice__riddle-hint" role="status">{{ riddleHint }}</p>
          </form>
          <button v-if="item.tradeId && isCrossTrade(item)" type="button" class="notice__open" @click.stop="openCrossTrade(item.tradeId)">
            <UITradeCardsIcon />
            Open cross trade
          </button>
          <button v-else-if="item.tradeId" type="button" class="notice__open" @click="openTrade(item.tradeId)">
            <UITradeCardsIcon />
            Open trade
          </button>
          <button v-else-if="MISSIVE_PAGES[item.type]" type="button" class="notice__open" @click.stop="openPage(item)">
            {{ MISSIVE_PAGES[item.type]!.label }}
          </button>
        </div>
        <button
          type="button"
          class="notice__dismiss"
          :aria-label="`Dismiss ${withDisplayNames(item.title, item.players)}`"
          title="Dismiss"
          @click.stop="dismissNotification(item.id)"
        >×</button>
      </li>
      <li v-if="notifications.length > MAX_SHOWN" class="notifications__more">
        +{{ notifications.length - MAX_SHOWN }} more ·
        <NuxtLink to="/trades">all trades</NuxtLink>
      </li>
    </ul>
    <p v-if="error" class="notifications__error" role="status">{{ error }}</p>
  </aside>
</template>

<script setup lang="ts">
import { MISSIVE_PAGES } from '~/utils/missives'
import type { AppNotification } from '~/utils/realtime'
import { isUnlockId } from '~/utils/unlocks'

const { withDisplayNames } = usePlayerNames()

const MAX_SHOWN = 5

const { notifications, dismiss } = useRealtimeNotifications()
const { openTrade } = useTradeDialog()
const crossTrade = useCrossTrade()
/** Cross trade missives carry the cross trade's id as their tradeId. */
const isCrossTrade = (item: AppNotification) => item.type.startsWith('cross-trade.')
async function openCrossTrade(id: string) {
  error.value = ''
  try {
    await crossTrade.open(id)
  } catch {
    error.value = 'Could not open this cross trade. Please try again.'
  }
}
const error = ref('')
// Shared: the chat window makes room for the collapsed panel.
const collapsed = useState('missives:collapsed', () => false)

async function dismissNotification(id: string) {
  error.value = ''
  try {
    await dismiss(id)
  } catch {
    error.value = 'Could not dismiss this notification. Please try again.'
  }
}

/** The whole notice opens its page, and is read then. */
async function openPage(item: AppNotification) {
  const page = MISSIVE_PAGES[item.type]
  if (!page) return
  void dismissNotification(item.id)
  await navigateTo(page.path)
}

// RIDDLES IN THE DARK (server/utils/riddles): the riddle's missive opens a field; the right answer unlocks.
const riddleOpen = ref<string | null>(null)
const riddleText = ref('')
const riddleHint = ref('')
const riddleBusy = ref(false)
const riddleField = ref<HTMLInputElement[]>([])
function openRiddle(item: AppNotification) {
  if (riddleOpen.value === item.id) return
  riddleOpen.value = item.id
  riddleText.value = ''
  riddleHint.value = ''
  void nextTick(() => riddleField.value[0]?.focus())
}
async function answerRiddle(item: AppNotification) {
  if (riddleBusy.value || !riddleText.value.trim()) return
  riddleBusy.value = true
  riddleHint.value = ''
  try {
    const answer = await $fetch<{ solved: boolean, unlocked: boolean }>('/api/unlocks/riddles', { method: 'POST', body: { step: 'answer', answer: riddleText.value } })
    if (!answer.solved) {
      riddleHint.value = 'No. Guess again.'
      return
    }
    if (!answer.unlocked) {
      riddleHint.value = 'Right, but someone else answered it first.'
      setTimeout(() => void dismissNotification(item.id), 3000)
      return
    }
    riddleOpen.value = null
    void dismissNotification(item.id)
  } catch {
    riddleHint.value = 'The answer got lost in the dark. Try again.'
  } finally {
    riddleBusy.value = false
  }
}

async function dismissAll() {
  error.value = ''
  const ids = notifications.value.map((item) => item.id)
  const results = await Promise.allSettled(ids.map((id) => dismiss(id)))
  if (results.some((result) => result.status === 'rejected')) {
    error.value = 'Some notifications could not be dismissed. Please try again.'
    return
  }
  collapseAll(ids)
}

// More than 10 at once: the server checks they were really dismissed (server/api/unlocks/sheoldred).
let collapsedAll = false
function collapseAll(ids: string[]) {
  if (isUnlockFound('sheoldred')) return // somebody has it already
  if (collapsedAll || ids.length <= 10) return
  collapsedAll = true
  void $fetch('/api/unlocks/sheoldred', { method: 'POST', body: { ids } }).catch(() => { collapsedAll = false })
}

function tone(item: AppNotification) {
  if (item.type === 'announcement' || item.type === 'season.started') return 'announcement'
  if (item.type === 'admin.log' || item.type === 'shop.return-requested' || item.type === 'game.submitted') return 'admin'
  if (item.type === 'shop.return-reviewed') return /denied/i.test(item.title) ? 'muted' : 'done'
  if (item.type === 'date.reminder' || item.type === 'prize-pool.reminder' || item.type === 'game-night.reminder' || item.type === 'game-night.registered') return 'date'
  if (item.type === 'cardpool.reviewed' || item.type === 'game.reviewed') return /declined/i.test(item.title) ? 'muted' : 'done'
  if (item.type === 'looster.witness-requested') return 'admin'
  if (item.type === 'foil.proof-requested') return 'admin'
  if (item.type === 'looster.witness-reviewed') return /declined/i.test(item.title) ? 'muted' : 'done'
  if (item.type === 'placement.changed') return /climbed/i.test(item.title) ? 'done' : 'muted'
  if (item.type === 'wantlist.gained') return 'done'
  if (item.type === 'unlock.gained') return 'done'
  if (item.type === 'play.open-lobby') return 'announcement'
  if (item.type === 'unlock.riddle') return 'muted'
  if (/completed/i.test(item.title)) return 'done'
  if (/cancelled|taken out|withdrawn/i.test(item.title)) return 'muted'
  return 'trade'
}

/** An unlock's missive shows the icon it unlocked (utils/unlocks). */
function unlockIcon(item: AppNotification) {
  return item.type === 'unlock.gained' && isUnlockId(item.unlock) ? iconUrl(item.unlock) : null
}

/** An unlock's shine follows the pointer across its row (--shine-x / --shine-y). */
function trackShine(event: PointerEvent) {
  const row = event.currentTarget as HTMLElement
  const box = row.getBoundingClientRect()
  row.style.setProperty('--shine-x', `${Math.round(event.clientX - box.left)}px`)
  row.style.setProperty('--shine-y', `${Math.round(event.clientY - box.top)}px`)
}

/** Unlocks get the gold plate; Clippy keeps his Office bubble. */
function isRelic(item: AppNotification) {
  return item.type === 'unlock.gained' && item.unlock !== 'clippy'
}

function icon(item: AppNotification) {
  if (item.type === 'announcement') return '✦'
  if (item.type === 'season.started') return '⚑'
  if (item.type === 'date.reminder') return / missing: /.test(item.message) ? '!' : '✦'
  if (item.type === 'prize-pool.reminder') return '€'
  if (item.type === 'game-night.reminder' || item.type === 'game-night.registered') return '⚄'
  if (item.type === 'admin.log') return /removed/i.test(item.title) ? '−' : '!'
  if (item.type === 'shop.return-requested') return '↩'
  if (item.type === 'shop.return-reviewed') return /denied/i.test(item.title) ? '×' : '↩'
  if (item.type === 'cardpool.reviewed' || item.type === 'game.reviewed') return /declined/i.test(item.title) ? '×' : '✓'
  if (item.type === 'game.submitted') return '?'
  if (item.type === 'looster.witness-requested') return '?'
  if (item.type === 'foil.proof-requested') return '?'
  if (item.type === 'looster.witness-reviewed') return /declined/i.test(item.title) ? '×' : '✓'
  if (item.type === 'placement.changed') return /climbed/i.test(item.title) ? '▲' : '▼'
  if (item.type === 'discord.invited') return '✦'
  if (item.type === 'wantlist.gained') return '★'
  if (item.type === 'unlock.gained') return '✧'
  if (item.type === 'play.open-lobby') return '⚔\uFE0E'
  if (item.type === 'unlock.riddle') return '?'
  if (/comment/i.test(item.title)) return '❝'
  if (/completed|confirmed|accepted/i.test(item.title)) return '✓'
  return '⇄'
}

// Re-render the relative times once a minute.
const now = ref(Date.now())
let clock: ReturnType<typeof setInterval> | undefined
onMounted(() => (clock = setInterval(() => (now.value = Date.now()), 60_000)))
onBeforeUnmount(() => clearInterval(clock))

function timeAgo(value: string) {
  const minutes = Math.max(0, Math.round((now.value - new Date(value).getTime()) / 60_000))
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} h ago`
  const days = Math.round(hours / 24)
  return days === 1 ? 'yesterday' : `${days} days ago`
}
</script>

<style lang="scss" scoped>
$done-color: #8fbf73;

.notifications {
  position: fixed;
  right: $spacing-4;
  bottom: $spacing-4;
  z-index: 1150;
  width: min(25rem, calc(100vw - 2rem));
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

.notifications__corner {
  position: absolute;
  width: 14px;
  height: 14px;
  border: 0 solid rgba($color-accent, 0.7);
  pointer-events: none;

  &--tl { top: 5px; left: 5px; border-top-width: 1px; border-left-width: 1px; }
  &--br { right: 5px; bottom: 5px; border-right-width: 1px; border-bottom-width: 1px; }
}

.notifications__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: $spacing-2;
  padding: $spacing-3 $spacing-4;

  .notifications:not(.notifications--collapsed) & {
    border-bottom: 1px solid $border-color;
  }
}

.notifications__toggle {
  display: inline-flex;
  align-items: center;
  gap: $spacing-2;
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  cursor: pointer;
}

.notifications__sigil {
  color: $color-accent;
  font-size: 0.7rem;
}

.notifications__heading {
  font-family: $font-family-ornament;
  font-size: $font-size-lg;
  color: $color-accent;
  letter-spacing: 0.04em;
}

.notifications__count {
  min-width: 22px;
  padding: 1px 6px;
  background: $color-primary;
  color: #fff;
  font-family: $font-family-ui;
  font-size: $font-size-xs;
  font-weight: $font-weight-bold;
  text-align: center;
}

.notifications__chevron {
  color: $color-text-muted;
  font-size: $font-size-xs;
}

.notifications__clear {
  padding: 2px 8px;
  border: 1px solid transparent;
  background: none;
  @include ui-label(0.62rem);
  letter-spacing: 0.14em;
  color: $color-text-muted;
  cursor: pointer;

  &:hover,
  &:focus-visible {
    color: $color-accent;
    border-color: rgba($color-accent, 0.35);
  }
}

.notifications__list {
  max-height: min(55vh, 30rem);
  // The scrollbar ends above the lower corner bracket and stays inside the frame.
  margin: 0 10px 24px 0;
  padding: $spacing-2 0;
  overflow-y: auto;
  list-style: none;
  scrollbar-width: thin;
  scrollbar-color: rgba($color-accent, 0.3) transparent;
}

// ── One notification ─────────────────────────────────────────────────────────

.notice {
  position: relative;
  display: grid;
  grid-template-columns: 30px minmax(0, 1fr) auto;
  gap: $spacing-3;
  padding: $spacing-3 $spacing-4;
  border-left: 2px solid transparent;
  transition: background $transition-fast;

  & + & {
    border-top: 1px solid rgba(255, 255, 255, 0.04);
  }

  &:hover {
    background: rgba($color-accent, 0.04);
    border-left-color: rgba($color-accent, 0.6);
  }

  // Missives that lead to a page: the whole notice opens it.
  &--link {
    cursor: pointer;
  }
}

.notice__icon {
  display: grid;
  place-items: center;
  width: 26px;
  height: 26px;
  margin: 2px;
  border: 1px solid rgba($color-accent, 0.4);
  color: $color-accent;
  font-size: 0.95rem;
  transform: rotate(45deg);

  // The glyph stays upright inside the turned square.
  > span {
    transform: rotate(-45deg);
  }

  .notice--done & {
    border-color: rgba($done-color, 0.6);
    color: $done-color;
  }

  .notice--muted & {
    border-color: $border-color-strong;
    color: $color-text-muted;
  }

  .notice--date & {
    border-color: rgba($color-primary-light, 0.7);
    color: $color-primary-light;
  }

  .notice--admin & {
    border-color: rgba($color-warning, 0.6);
    color: $color-warning;
  }
}

// The icon an unlock brought, in place of the glyph.
.notice__picture {
  width: 30px;
  height: 30px;
  overflow: hidden;
  border: 1px solid rgba($done-color, 0.6);
  border-radius: 50%;

  img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
}

.notice__body {
  min-width: 0;
}

// Clippy turns up as he did in the office: a bigger paper clip beside a pale yellow speech bubble.
.notice--clippy {
  grid-template-columns: 56px minmax(0, 1fr) auto;
  align-items: start;

  .notice__picture {
    width: 56px;
    height: 56px;
    border: 0;
    border-radius: 0;

    img {
      object-fit: contain;
    }
  }

  .notice__body {
    position: relative;
    padding: $spacing-2 $spacing-3;
    border: 1px solid #000;
    border-radius: 8px;
    background: #ffffe1;
    color: #000;

    // The bubble's tail, pointing at Clippy.
    &::before {
      content: '';
      position: absolute;
      top: 18px;
      left: -8px;
      border: 8px solid transparent;
      border-right-color: #000;
      border-left: 0;
    }

    &::after {
      content: '';
      position: absolute;
      top: 19px;
      left: -6px;
      border: 7px solid transparent;
      border-right-color: #ffffe1;
      border-left: 0;
    }
  }

  .notice__title,
  .notice__message,
  .notice__time {
    color: #000;
    font-family: Tahoma, Verdana, $font-family-ui;
  }
}

.notice__title {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: $spacing-2;
  font-family: $font-family-ui;
  font-size: $font-size-sm;
  font-weight: $font-weight-semibold;
  color: $color-text;
}

.notice__time {
  flex: 0 0 auto;
  font-size: 0.68rem;
  font-weight: $font-weight-normal;
  color: $color-text-muted;
}

.notice__message {
  margin-top: 2px;
  font-size: $font-size-sm;
  line-height: 1.4;
  color: $color-text-muted;
  overflow-wrap: anywhere;
}

.notice__message--verse {
  white-space: pre-line;
  font-style: italic;
}

.notice__riddle {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: $spacing-2;
  margin-top: $spacing-2;
}

.notice__riddle-field {
  flex: 1 1 8rem;
  min-width: 0;
  padding: 4px 8px;
  border: 1px solid $border-color-strong;
  background: rgba(0, 0, 0, 0.45);
  color: $color-text;
  font: inherit;
  font-size: $font-size-sm;

  &:focus-visible {
    outline: none;
    border-color: rgba($color-accent, 0.6);
  }
}

.notice__riddle .notice__riddle-answer {
  margin-top: 0;
}

.notice__riddle-hint {
  flex-basis: 100%;
  font-size: 0.72rem;
  color: $color-text-muted;
}

.notice__open {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-top: $spacing-2;
  padding: 4px 10px;
  text-decoration: none;
  @include button-minor(0.62rem);
}

.notice__dismiss {
  align-self: start;
  width: 24px;
  height: 24px;
  padding: 0;
  border: 1px solid transparent;
  background: none;
  color: $color-text-muted;
  font-size: 1.1rem;
  line-height: 1;
  cursor: pointer;

  &:hover,
  &:focus-visible {
    color: $color-text;
    border-color: $border-color-strong;
  }
}

// ── An unlock: a row like any other, lit gold ────────────────────────────────
// Same layout as the other missives, no frame of its own: a gold edge, a glow from the
// icon's side, sparks rising through it and a haloed icon. On hover a spotlight follows the
// pointer and the edge brightens beside it. The first and last row fade into the panel.

.notice.notice--unlock {
  --shine-x: 20%;
  --shine-y: 50%;
  // How far the glow fades in at the top and out at the bottom (first and last row).
  --fade-top: 0px;
  --fade-bottom: 0px;
  grid-template-columns: 40px minmax(0, 1fr) auto;
  align-items: start;
  border-left-color: transparent;

  &.notice--first { --fade-top: 22px; }
  &.notice--last { --fade-bottom: 22px; }

  // The glow and the gold edge (drawn over the row's own border), behind everything.
  &::before,
  &::after,
  .notice__sparks {
    -webkit-mask-image: linear-gradient(to bottom, transparent 0, #000 var(--fade-top), #000 calc(100% - var(--fade-bottom)), transparent 100%);
    mask-image: linear-gradient(to bottom, transparent 0, #000 var(--fade-top), #000 calc(100% - var(--fade-bottom)), transparent 100%);
  }

  &::before {
    content: '';
    position: absolute;
    inset: 0 0 0 -2px;
    background:
      linear-gradient(90deg, rgba($color-accent, 0.7) 0 2px, transparent 2px),
      radial-gradient(70% 120% at 0% 50%, rgba($color-accent, 0.14), transparent 70%),
      linear-gradient(90deg, rgba($color-accent, 0.05), transparent 60%);
    pointer-events: none;
  }

  // The spotlight under the pointer, and a brighter stretch of the edge level with it.
  &::after {
    content: '';
    position: absolute;
    inset: 0 0 0 -2px;
    background:
      radial-gradient(circle 14px at 1px var(--shine-y), rgba($color-accent-light, 0.95), transparent 100%) 0 0 / 2px 100% no-repeat,
      radial-gradient(circle 70px at var(--shine-x) var(--shine-y), rgba($color-accent-light, 0.16), transparent 100%),
      radial-gradient(circle 190px at var(--shine-x) var(--shine-y), rgba($color-accent, 0.1), transparent 100%);
    mix-blend-mode: screen;
    opacity: 0;
    transition: opacity $transition-base;
    pointer-events: none;
  }

  &:hover {
    border-left-color: transparent;
    background: none;

    &::after {
      opacity: 1;
    }
  }

  .notice__picture,
  .notice__icon,
  .notice__body,
  .notice__dismiss {
    position: relative;
    z-index: 1;
  }

  .notice__picture {
    width: 36px;
    height: 36px;
    margin: 2px;
    border: 1px solid $color-accent;
    animation: notice-relic-halo 3s ease-in-out infinite;
  }

  .notice__title {
    color: $color-accent-light;
  }
}

.notice__sparks {
  position: absolute;
  inset: 0;
  pointer-events: none;
}

@keyframes notice-relic-halo {
  0%, 100% {
    box-shadow: 0 0 0 2px #0b0907, 0 0 0 3px rgba($color-accent, 0.35), 0 0 6px rgba($color-accent, 0.2);
  }
  50% {
    box-shadow: 0 0 0 2px #0b0907, 0 0 0 3px rgba($color-accent-light, 0.7), 0 0 14px rgba($color-accent, 0.45);
  }
}

@media (prefers-reduced-motion: reduce) {
  .notice.notice--unlock .notice__picture {
    animation: none;
  }
}

.notifications__more {
  padding: $spacing-2 $spacing-4 0;
  font-size: $font-size-xs;
  color: $color-text-muted;
  text-align: center;

  a {
    color: $color-accent;
  }
}

.notifications__error {
  padding: 0 $spacing-4 $spacing-3;
  font-size: $font-size-xs;
  color: #e0605a;
}
</style>
