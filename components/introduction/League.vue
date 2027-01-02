<template>
  <IntroductionChapter
    layout="stack"
    eyebrow="Die Liga"
    title="Kräftemessen auf Augenhöhe"
    lead="Rangliste, Partien, Commander-Statistiken: alles live in der App. Das Format ist ausbalanciert und erprobt, ein ganzes Ligajahr lang auf Herz und Nieren getestet. Jetzt fehlt nur noch dein Commander."
  >
    <div class="league">
      <div class="league__tabs" role="tablist" aria-label="Ansichten der Liga-App">
        <button
          v-for="(view, key) in VIEWS"
          :id="`league-tab-${key}`"
          :key="key"
          type="button"
          role="tab"
          class="league__tab"
          :aria-selected="shown === key"
          :aria-controls="`league-view-${key}`"
          @click="pick(key)"
        >
          {{ view }}
          <span v-if="shown === key && cycling && active" class="league__timer" :style="{ animationDuration: `${DURATION[key]}ms` }" />
        </button>
      </div>

      <!-- Made-up players, real cards: what a league year looks like in the app. -->
      <div ref="windowBox" class="league__window" @mouseenter="takeOver" @mouseleave="handBack">
        <Transition name="league-view" mode="out-in">
          <!-- The players as the players page deals them out, with the dashboard's podium fire. -->
          <section v-if="shown === 'table'" id="league-view-table" key="table" class="league__view league__table" role="tabpanel" aria-labelledby="league-tab-table">
            <UIPodiumEmbers v-if="active" class="league__embers" />
            <ol class="pcards">
              <li
                v-for="(player, position) in DEMO_PLAYERS"
                :key="player.name"
                class="pcard"
                :class="`pcard--rank-${position + 1}`"
                :style="{ '--i': position }"
              >
                <span class="pcard__portrait">
                  <img :src="DEMO_COMMANDERS[player.topCommander].art" alt="" class="pcard__img" draggable="false" />
                </span>
                <span class="pcard__seal">{{ position + 1 }}</span>
                <span class="pcard__body">
                  <span class="pcard__name">{{ player.name }}</span>
                  <span class="pcard__rating"><IconsPlayerRatingIcon :size="20" />{{ player.rating }}</span>
                  <span class="pcard__signal">{{ player.signal ?? '' }}</span>
                  <span class="pcard__stats">
                    <span class="pcard__stat"><span>Games</span><b>{{ player.games }}</b></span>
                    <span class="pcard__stat"><span>Win %</span><b>{{ player.winRate }}%</b></span>
                    <span class="pcard__stat"><span>Pod diff</span><b>{{ player.podDiff > 0 ? '+' : player.podDiff < 0 ? '−' : '' }}{{ Math.abs(player.podDiff) }}</b></span>
                    <span class="pcard__stat pcard__stat--mmr"><span>Avg Cmdr MMR</span><b>{{ player.avgMmr }}</b></span>
                    <span class="pcard__stat pcard__stat--mmr"><span>Top Cmdr MMR</span><b>{{ player.topMmr }}</b></span>
                  </span>
                  <span class="pcard__signature">
                    <IconsTierIcon :tier="getCommanderTierFromMMR(player.topMmr)" :size="14" />
                    <span>{{ DEMO_COMMANDERS[player.topCommander].name }}</span>
                  </span>
                </span>
              </li>
            </ol>
          </section>

          <!-- The game list as /gameList draws it (components/games/game.vue). -->
          <section v-else-if="shown === 'games'" id="league-view-games" key="games" class="league__view league__view--reel" role="tabpanel" aria-labelledby="league-tab-games">
            <div ref="reel" class="league__reel league__games">
            <article v-for="(game, g) in GAMES" :key="game.id" class="gcard" :class="{ 'gcard--lit': g === 0 }">
              <div class="gcard__backdrop" aria-hidden="true">
                <img :src="DEMO_COMMANDERS[game.seats[0]!.commander].art" alt="" class="gcard__backdrop-art" />
              </div>
              <div class="gcard__art" aria-hidden="true">
                <div class="gcard__winner"><img :src="DEMO_COMMANDERS[game.seats[0]!.commander].art" alt="" /></div>
                <div class="gcard__others">
                  <div v-for="seat in game.seats.slice(1)" :key="seat.player"><img :src="DEMO_COMMANDERS[seat.commander].art" alt="" /></div>
                </div>
              </div>
              <div class="gcard__body">
                <div class="gcard__head">
                  <span class="gcard__date">{{ game.date }}</span>
                  <span class="gcard__week">Week {{ game.week }}</span>
                  <span v-if="game.length" class="gcard__length">
                    <svg viewBox="0 0 16 16" width="11" height="11" aria-hidden="true">
                      <circle cx="8" cy="8" r="6.25" fill="none" stroke="currentColor" stroke-width="1.5" />
                      <path d="M8 4.5V8l2.4 1.6" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
                    </svg>
                    {{ game.length }}
                  </span>
                  <span class="gcard__id">{{ game.id }}</span>
                </div>
                <div class="gcard__players">
                  <div v-for="(seat, s) in game.seats" :key="seat.player" class="gcard__player" :class="`gcard__player--place-${s + 1}`">
                    <span class="gcard__placement">{{ s + 1 }}</span>
                    <span class="gcard__name-cell">
                      <span class="gcard__rating"><IconsPlayerRatingIcon :size="11" />{{ seat.rating }}</span>
                      <span class="gcard__name">{{ seat.player }}</span>
                      <span v-if="seat.rank" class="gcard__rank" :class="seat.rank > 0 ? 'is-up' : 'is-down'">{{ seat.rank > 0 ? '▲' : '▼' }}{{ Math.abs(seat.rank) }}</span>
                    </span>
                    <span class="gcard__commander-cell">
                      <IconsTierIcon :tier="getCommanderTierFromMMR(seat.mmr)" :size="13" />
                      <span class="gcard__mmr"><IconsMmrIcon :size="11" />{{ seat.mmr.toFixed(2) }}</span>
                      <button
                        type="button"
                        class="gcard__commander"
                        :class="{ 'is-hovered': peek?.g === g && peek?.s === s }"
                        :data-seat="`${g}-${s}`"
                        @mouseenter="peekAt(g, s, $event.currentTarget as HTMLElement)"
                        @focus="peekAt(g, s, $event.currentTarget as HTMLElement)"
                        @mouseleave="peekOff"
                        @blur="peekOff"
                      >{{ DEMO_COMMANDERS[seat.commander].name }}</button>
                    </span>
                  </div>
                </div>
              </div>
            </article>
            </div>
          </section>

          <section v-else id="league-view-commanders" key="commanders" class="league__view league__view--reel" role="tabpanel" aria-labelledby="league-tab-commanders">
            <div ref="reel" class="league__reel league__commanders">
            <header class="league__player">
              <span class="board__face board__face--large" style="--tone: #8a3ffc">M</span>
              <span><small>Commander von</small><strong>Mira</strong></span>
              <span class="board__rating"><IconsPlayerRatingIcon :size="22" />{{ germanNumber(DEMO_PLAYERS[0]!.rating, 0) }}</span>
            </header>
            <IntroductionCommanderRow
              v-for="row in ROWS"
              :key="row.commander.name"
              v-bind="row"
              :tier="getCommanderTierFromMMR(row.mmr)"
              brief
            />
            </div>
          </section>
        </Transition>

        <!-- The commander card the game list shows on hover (games/CommanderMetaInformation.vue). -->
        <Transition name="league-peek">
          <div v-if="peek && shown === 'games'" ref="peekPanel" class="peek" :class="`peek--${peekTier}`" :style="{ left: `${peek.x}px`, top: `${peek.y}px` }" aria-hidden="true">
            <div class="peek__art"><img :src="DEMO_COMMANDERS[peekSeat!.commander].art" alt="" /></div>
            <div class="peek__header">
              <span class="peek__player">{{ peekSeat!.player }}</span>
              <span class="peek__name">{{ DEMO_COMMANDERS[peekSeat!.commander].name }}</span>
            </div>
            <div class="peek__rating">
              <span class="peek__mmr"><IconsMmrIcon :size="14" />{{ Math.round(peekSeat!.mmr) }}<span class="peek__unit">MMR</span></span>
              <span class="peek__tier"><IconsTierIcon :tier="peekTier" :size="16" /><span>{{ TIER_META[peekTier].label }}</span></span>
            </div>
            <dl class="peek__stats">
              <div><dt>Games</dt><dd>{{ peekSeat!.games }}</dd></div>
              <div class="peek__stat--gold"><dt>1st</dt><dd>{{ peekSeat!.first }}</dd></div>
              <div class="peek__stat--last"><dt>Last</dt><dd>{{ peekSeat!.last }}</dd></div>
            </dl>
            <div class="peek__summary">
              <div><span>{{ peekSeat!.average.toFixed(3) }}</span><small>Avg game</small></div>
              <div><span>{{ Math.round((peekSeat!.first / peekSeat!.games) * 100) }}%</span><small>Win rate</small></div>
            </div>
          </div>
        </Transition>
        <span v-if="cursor" class="league__cursor" :style="{ left: `${cursor.x}px`, top: `${cursor.y}px` }" aria-hidden="true">
          <svg viewBox="0 0 16 22" width="16" height="22"><path d="M1 1v17l4.5-4.2 3 6.8 3-1.3-3-6.6H15z" fill="#fff" stroke="#000" stroke-width="1.2" stroke-linejoin="round" /></svg>
        </span>
      </div>
    </div>
    <template #notes>
      <ul>
        <li><strong>Ausbalanciert.</strong> L‑Punkte für die Letzten, MMR nach Tischstärke: Wer hinten liegt, kann aufholen.</li>
        <li><strong>Erprobt.</strong> Das System hat sich ein ganzes Ligajahr lang bewährt.</li>
        <li><strong>Community.</strong> Fun first! Salz zuletzt! Gemeinsam Freude teilen im Discord (oder am Küchentisch).</li>
      </ul>
    </template>
  </IntroductionChapter>
</template>

<script setup lang="ts">
import { getCommanderTierFromMMR } from '~/composables/useCommanderMMR'
import { germanNumber } from '~/utils/introduction'
import { TIER_META } from '~/utils/tiers'
import { DEMO_COMMANDERS, DEMO_PLAYERS, demoCurve } from '~/utils/introductionDemo'

const props = defineProps<{ active?: boolean, starter?: unknown }>()
defineEmits<{ next: [], starter: [value: unknown] }>()

const VIEWS = { table: 'Rangliste', games: 'Partien', commanders: 'Commander' } as const
type View = keyof typeof VIEWS

interface Seat {
  player: string
  /** Player rating after the game, and the change of rank it brought. */
  rating: number
  rank?: number
  commander: keyof typeof DEMO_COMMANDERS
  /** The commander's MMR after the game, and its record so far, for the hover card. */
  mmr: number
  games: number
  first: number
  last: number
  average: number
}

const GAMES: Array<{ id: string, date: string, week: number, length?: string, seats: Seat[] }> = [
  {
    id: 'G0212',
    date: '14.06.2027',
    week: 24,
    length: '1 h 42 min',
    seats: [
      { player: 'Mira', rating: 1912, rank: 1, commander: 'niv', mmr: 2268.41, games: 24, first: 11, last: 2, average: 0.842 },
      { player: 'Selin', rating: 1820, commander: 'teysa', mmr: 1968.12, games: 19, first: 6, last: 3, average: 0.611 },
      { player: 'Jonas', rating: 1874, rank: -1, commander: 'gishath', mmr: 2104.37, games: 22, first: 8, last: 4, average: 0.655 },
      { player: 'Fynn', rating: 1688, commander: 'yarok', mmr: 1706.55, games: 14, first: 3, last: 5, average: 0.414 },
    ],
  },
  {
    id: 'G0211',
    date: '12.06.2027',
    week: 24,
    seats: [
      { player: 'Kaito', rating: 1771, rank: 1, commander: 'kellan', mmr: 1893.2, games: 17, first: 6, last: 3, average: 0.624 },
      { player: 'Lea', rating: 1735, commander: 'ghalta', mmr: 1812.04, games: 15, first: 4, last: 4, average: 0.52 },
      { player: 'Mira', rating: 1898, rank: -1, commander: 'ellivere', mmr: 2041.68, games: 38, first: 14, last: 6, average: 0.668 },
    ],
  },
  {
    id: 'G0210',
    date: '11.06.2027',
    week: 24,
    length: '2 h 05 min',
    seats: [
      { player: 'Jonas', rating: 1880, rank: 1, commander: 'atraxa', mmr: 1951.3, games: 12, first: 5, last: 2, average: 0.633 },
      { player: 'Fynn', rating: 1694, commander: 'lightPaws', mmr: 1788.9, games: 16, first: 4, last: 4, average: 0.531 },
      { player: 'Mira', rating: 1905, commander: 'niv', mmr: 2251.07, games: 23, first: 10, last: 2, average: 0.828 },
      { player: 'Lea', rating: 1729, rank: -1, commander: 'sheoldred', mmr: 1662.48, games: 9, first: 2, last: 3, average: 0.444 },
    ],
  },
  {
    id: 'G0209',
    date: '09.06.2027',
    week: 23,
    length: '1 h 18 min',
    seats: [
      { player: 'Selin', rating: 1826, rank: 2, commander: 'maralen', mmr: 2431.6, games: 31, first: 17, last: 2, average: 0.901 },
      { player: 'Kaito', rating: 1764, commander: 'valgavoth', mmr: 1874.15, games: 11, first: 3, last: 2, average: 0.588 },
      { player: 'Jonas', rating: 1869, commander: 'gishath', mmr: 2096.81, games: 21, first: 8, last: 4, average: 0.647 },
      { player: 'Fynn', rating: 1690, rank: -1, commander: 'eleshNorn', mmr: 1598.2, games: 7, first: 1, last: 3, average: 0.367 },
    ],
  },
  {
    id: 'G0208',
    date: '07.06.2027',
    week: 23,
    length: '1 h 51 min',
    seats: [
      { player: 'Lea', rating: 1741, rank: 1, commander: 'ghalta', mmr: 1820.4, games: 14, first: 4, last: 4, average: 0.512 },
      { player: 'Mira', rating: 1893, commander: 'ellivere', mmr: 2030.11, games: 37, first: 13, last: 6, average: 0.66 },
      { player: 'Kaito', rating: 1759, rank: -1, commander: 'kellan', mmr: 1880.66, games: 16, first: 5, last: 3, average: 0.61 },
    ],
  },
]

// Mira's commanders, best first: the top four count for her rating, the rest are still climbing.
const ROWS = [
  { commander: DEMO_COMMANDERS.niv, mmr: 2268, peak: 2304, curve: demoCurve(1500, 2268, 24, 7), tribute: true },
  { commander: DEMO_COMMANDERS.ellivere, mmr: 2041, peak: 2077, curve: demoCurve(1500, 2041, 20, 3), tribute: true },
  { commander: DEMO_COMMANDERS.atraxa, mmr: 1932, peak: 1958, curve: demoCurve(1500, 1932, 14, 11), tribute: true },
  { commander: DEMO_COMMANDERS.lightPaws, mmr: 1806, peak: 1840, curve: demoCurve(1500, 1806, 12, 5), tribute: true },
  { commander: DEMO_COMMANDERS.sheoldred, mmr: 1671, peak: 1702, curve: demoCurve(1500, 1671, 8, 9) },
  { commander: DEMO_COMMANDERS.valgavoth, mmr: 1544, peak: 1580, curve: demoCurve(1500, 1544, 5, 2) },
]

const shown = ref<View>('table')
const cycling = ref(true)
// Each view's turn while they cycle: the game list longer, for its hover cards.
// The lists then roll down to their older entries before the next view comes.
const DURATION: Record<View, number> = { table: 6000, games: 15000, commanders: 10000 }
const ORDER = Object.keys(VIEWS) as View[]
let timer: ReturnType<typeof setTimeout> | undefined
let calm = false

function pick(view: View) {
  // Chosen by hand: it stays there, its list rolling down and back up.
  cycling.value = false
  clearTimeout(timer)
  if (shown.value === view) rollDown(view)
  shown.value = view
}

// ── The long lists roll on their own: a show, not something to scroll ──────────
// While the views take turns, a list rolls down once before the next comes. A view picked by
// hand stays, so its list keeps rolling down and back up. The mouse over the window holds it
// still, so the commander cards can be hovered.

const reel = ref<HTMLElement>()
let glide: Animation | undefined
let glideStart: ReturnType<typeof setTimeout> | undefined
let hovering = false
/** How fast a picked list rolls, in px per second. */
const ROLL_SPEED = 32

function stopGlide() {
  clearTimeout(glideStart)
  glide?.cancel()
  glide = undefined
}

function rollDown(view: View) {
  stopGlide()
  if (view === 'table' || calm || !props.active) return
  // The game list first shows its hover cards at the top; phones have none.
  const phone = window.matchMedia('(max-width: 1023px)').matches
  const wait = view === 'games' && !phone && cycling.value ? 7600 : 1600
  // Measured once the view has come in.
  glideStart = setTimeout(() => {
    const el = reel.value
    const box = el?.parentElement
    if (!el || !box) return
    const travel = box.scrollHeight - box.clientHeight
    if (travel <= 0) return
    if (cycling.value) {
      glide = el.animate(
        [{ transform: 'translateY(0)' }, { transform: `translateY(${-travel}px)` }],
        { duration: Math.max(1500, DURATION[view] - wait - 1400), easing: 'ease-in-out', fill: 'forwards' },
      )
    } else {
      // Down, a pause at the foot, back up, a pause at the top, and again.
      glide = el.animate(
        [
          { transform: 'translateY(0)', offset: 0 },
          { transform: 'translateY(0)', offset: 0.1, easing: 'ease-in-out' },
          { transform: `translateY(${-travel}px)`, offset: 0.9 },
          { transform: `translateY(${-travel}px)`, offset: 1 },
        ],
        { duration: Math.max(6000, (travel / ROLL_SPEED) * 1000 / 0.8), iterations: Infinity, direction: 'alternate' },
      )
    }
    if (hovering) glide.pause()
  }, wait)
}

function cycle() {
  clearTimeout(timer)
  if (!props.active || calm || !cycling.value) return
  timer = setTimeout(() => {
    shown.value = ORDER[(ORDER.indexOf(shown.value) + 1) % ORDER.length]!
    cycle()
  }, DURATION[shown.value])
}

// ── The commander card on hover, and a cursor that shows it off ──────────────

const windowBox = ref<HTMLElement>()
const peekPanel = ref<HTMLElement>()
const peek = ref<{ g: number, s: number, x: number, y: number } | null>(null)
const peekSeat = computed(() => (peek.value ? GAMES[peek.value.g]!.seats[peek.value.s]! : null))
const peekTier = computed(() => getCommanderTierFromMMR(peekSeat.value?.mmr ?? 0))
const cursor = ref<{ x: number, y: number } | null>(null)
// Once the visitor's own mouse is in the window, the demonstration stops.
let tookOver = false
let demo: ReturnType<typeof setTimeout>[] = []

function peekAt(g: number, s: number, target: HTMLElement) {
  const box = windowBox.value?.getBoundingClientRect()
  if (!box) return
  const name = target.getBoundingClientRect()
  peek.value = { g, s, x: name.left - box.left + Math.min(name.width, 80), y: name.bottom - box.top + 6 }
  // Kept inside the window, once its height is known.
  nextTick(() => {
    const panel = peekPanel.value
    if (!panel || !peek.value) return
    peek.value.x = Math.max(8, Math.min(peek.value.x, box.width - panel.offsetWidth - 8))
    peek.value.y = Math.max(8, Math.min(peek.value.y, box.height - panel.offsetHeight - 8))
  })
}

function peekOff() {
  peek.value = null
}

function stopDemo() {
  demo.forEach(clearTimeout)
  demo = []
  cursor.value = null
}

function takeOver() {
  tookOver = true
  hovering = true
  stopDemo()
  peekOff()
  glide?.pause()
}

function handBack() {
  hovering = false
  peekOff()
  glide?.play()
}

function point(seat: string) {
  const target = windowBox.value?.querySelector<HTMLElement>(`[data-seat="${seat}"]`)
  const box = windowBox.value?.getBoundingClientRect()
  if (!target || !box) return
  const name = target.getBoundingClientRect()
  cursor.value = { x: name.left - box.left + Math.min(name.width * 0.4, 60), y: name.top - box.top + name.height * 0.55 }
  const [g, s] = seat.split('-').map(Number) as [number, number]
  peekAt(g, s, target)
}

function playDemo() {
  stopDemo()
  peekOff()
  // Phones have no hover and no room for the card.
  if (tookOver || calm || !props.active || window.matchMedia('(max-width: 1023px)').matches) return
  const at = (ms: number, step: () => void) => demo.push(setTimeout(step, ms))
  at(1300, () => point('0-0'))
  at(4300, () => point('0-2'))
  at(7300, () => { peekOff(); cursor.value = null })
}

watch(shown, (view) => {
  if (view === 'games') playDemo()
  else { stopDemo(); peekOff() }
  rollDown(view)
})

onMounted(() => {
  calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  watch(() => props.active, (active) => {
    cycle()
    if (active && shown.value === 'games') playDemo()
    if (!active) { stopDemo(); peekOff() }
    rollDown(shown.value)
  }, { immediate: true })
})
onBeforeUnmount(() => {
  clearTimeout(timer)
  stopDemo()
  stopGlide()
})
</script>

<style lang="scss" scoped>
.league {
  display: grid;
  gap: 0;
}

.league__tabs {
  display: flex;
  gap: 2px;
}

.league__tab {
  position: relative;
  flex: 1;
  min-height: 42px;
  overflow: hidden;
  border: 1px solid rgba($color-accent, 0.25);
  border-bottom: 0;
  background: rgba(10, 9, 8, 0.8);
  color: $color-text-muted;
  @include ui-label(0.66rem);
  letter-spacing: 0.16em;
  cursor: pointer;
  transition: color $transition-base, background $transition-base;

  &[aria-selected='true'] {
    border-color: rgba($color-accent, 0.5);
    background: linear-gradient(180deg, rgba($color-primary, 0.5), rgba(10, 9, 8, 0.9));
    color: $color-accent-light;
  }
}

// How long until the next view: a gilt line filling along the tab's bottom.
.league__timer {
  position: absolute;
  left: 0;
  bottom: 0;
  width: 100%;
  height: 2px;
  background: $color-accent;
  transform-origin: left;
  animation: league-timer 6s linear;
}

.league__window {
  height: min(26.5rem, 46dvh);
  overflow: hidden;
  border: 1px solid rgba($color-accent, 0.3);
  background:
    radial-gradient(70% 60% at 50% 0%, rgba($color-primary-dark, 0.25), transparent 70%),
    rgba(5, 4, 4, 0.92);
  box-shadow: 0 1.5rem 3.5rem -1rem #000;
}

.league__view {
  height: 100%;
  padding: $spacing-3 $spacing-4;
  overflow: hidden;
}

// ── Leaderboard: the player cards of /players, with the dashboard's podium ──

.league__table {
  position: relative;
  isolation: isolate;
  display: grid;
  align-items: end;
}

.league__embers {
  z-index: -1;
}

.pcards {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  align-items: end;
  gap: $spacing-3;
  padding: 0;
  list-style: none;
}

.pcard {
  --metal: #{$color-accent-dark};
  --metal-dark: #4a361a;
  --rating: #{$color-accent-light};

  position: relative;
  display: flex;
  flex-direction: column;
  min-width: 0;
  border: 1px solid $border-color;
  background: #050404;
  box-shadow: 0 16px 24px -14px rgba(0, 0, 0, 0.95);
  text-align: center;
  // Dealt out one after another, best first.
  animation: pcard-in 0.65s cubic-bezier(0.2, 0.8, 0.3, 1.15) calc(var(--i) * 90ms) both;

  // The metal strip along the top.
  &::before {
    content: '';
    position: absolute;
    top: -1px;
    left: -1px;
    right: -1px;
    z-index: 2;
    height: 3px;
    background: linear-gradient(90deg, var(--metal-dark), var(--metal) 50%, var(--metal-dark));
  }

  // The podium: gold, silver, bronze, each glowing in its metal.
  &--rank-1,
  &--rank-2,
  &--rank-3 {
    border-color: color-mix(in srgb, var(--metal) 40%, transparent);
    box-shadow: 0 16px 24px -14px rgba(0, 0, 0, 0.95), 0 0 30px -10px var(--metal);
  }

  &--rank-1 { --metal: #f3cd8a; --rating: #f3cd8a; --metal-dark: #8a6a28; }
  &--rank-2 { --metal: #e6e8ec; --rating: #e6e8ec; --metal-dark: #6d7076; }
  &--rank-3 { --metal: #e9a774; --rating: #e9a774; --metal-dark: #6b3c1d; }
}

.pcard__portrait {
  position: relative;
  display: block;
  aspect-ratio: 4 / 3.4;
  overflow: hidden;

  &::after {
    content: '';
    position: absolute;
    inset: 0;
    background: linear-gradient(180deg, transparent 45%, rgba(5, 4, 4, 0.96) 100%);
  }

  // The leader stands taller, and a gilt sheen runs over the portrait now and then.
  .pcard--rank-1 & {
    aspect-ratio: 4 / 4;

    &::before {
      content: '';
      position: absolute;
      inset: 0;
      z-index: 1;
      background: linear-gradient(105deg, transparent 35%, rgba(255, 236, 190, 0.35) 48%, transparent 60%);
      transform: translateX(-120%);
      animation: pcard-sheen 4.5s ease-in-out 1.2s infinite;
    }
  }
}

.pcard__img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center 25%;
  filter: saturate(0.9) contrast(1.05);
}

.pcard__seal {
  position: absolute;
  top: $spacing-2;
  left: $spacing-2;
  z-index: 2;
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  background: linear-gradient(135deg, var(--metal), var(--metal-dark));
  color: #0b0907;
  clip-path: polygon(50% 0, 100% 50%, 50% 100%, 0 50%);
  font-family: $font-family-display;
  font-size: 0.85rem;
  font-weight: $font-weight-bold;
}

.pcard__body {
  position: relative;
  z-index: 1;
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: center;
  gap: 3px;
  margin-top: -2rem;
  padding: 0 $spacing-2 $spacing-2;
}

.pcard__name {
  max-width: 100%;
  overflow: hidden;
  color: #f6eddc;
  font-family: $font-family-display;
  font-size: 1.1rem;
  font-weight: $font-weight-semibold;
  letter-spacing: 0.06em;
  text-overflow: ellipsis;
  text-transform: uppercase;
  text-shadow: 0 2px 8px rgba(0, 0, 0, 0.9);
  white-space: nowrap;
}

.pcard__rating {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: var(--rating);
  font-family: $font-family-display;
  font-size: 1.45rem;
  font-weight: $font-weight-semibold;
  line-height: 1;
  font-variant-numeric: tabular-nums;
}

// Keeps its line on cards without one, so the stats line up across the cards.
.pcard__signal {
  min-height: 1.4em;
  max-width: 100%;
  overflow: hidden;
  color: $color-primary-light;
  font-size: 0.7rem;
  line-height: 1.4;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.pcard__stats {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 1px;
  width: 100%;
  border: 1px solid $border-color;
  background: $border-color;
}

.pcard__stat {
  display: flex;
  flex-direction: column;
  grid-column: span 2;
  min-width: 0;
  padding: 3px 2px;
  background: #070606;

  span {
    overflow: hidden;
    color: $color-text-muted;
    @include ui-label(0.5rem);
    letter-spacing: 0.06em;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  b {
    font-family: $font-family-ui;
    font-size: 0.8rem;
    font-weight: $font-weight-semibold;
    font-variant-numeric: tabular-nums;
  }

  &--mmr {
    grid-column: span 3;

    b { color: $color-mmr; }
  }
}

.pcard__signature {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  max-width: 100%;
  margin-top: 2px;
  color: $color-text-muted;
  font-size: 0.68rem;

  span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

// The commander tab's header uses these two.
.board__face {
  display: inline-grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border: 1px solid color-mix(in srgb, var(--tone) 70%, transparent);
  background: radial-gradient(circle at 50% 35%, color-mix(in srgb, var(--tone) 60%, transparent), #0a0908 80%);
  color: #f6eddc;
  font-family: $font-family-display;
  font-weight: $font-weight-semibold;

  &--large {
    width: 44px;
    height: 44px;
    font-size: 1.3rem;
  }
}

.board__rating {
  display: inline-flex;
  align-items: center;
  gap: $spacing-2;
  color: $color-accent-light;
  font-family: $font-family-display;
  font-weight: $font-weight-semibold;
}

@keyframes pcard-in {
  from {
    opacity: 0;
    transform: translateY(1.6rem) scale(0.94);
  }
}

@keyframes pcard-sheen {
  0% { transform: translateX(-120%); }
  35%, 100% { transform: translateX(120%); }
}

// ── The scrolling lists: games and commanders ────────────────────────────────

.league__view--reel {
  // Fading out at the foot: there is more below.
  mask-image: linear-gradient(180deg, #000 calc(100% - 2.5rem), transparent);
}

.league__reel {
  padding-bottom: $spacing-6;
  will-change: transform;
}

// ── Games: the cards of /gameList ────────────────────────────────────────────

.league__games {
  display: grid;
  align-content: start;
  gap: $spacing-3;
}

.gcard {
  position: relative;
  display: flex;
  overflow: hidden;
  isolation: isolate;
  background: #050404;
  box-shadow: $shadow-md;

  // The newest game: gilt frame, as the list marks the latest one.
  &--lit {
    box-shadow: 0 0 0 1px rgba($color-accent, 0.7), 0 0 26px -6px rgba($color-accent, 0.5);

    &::before {
      content: '';
      position: absolute;
      top: 0;
      left: 0;
      right: 0;
      z-index: 4;
      height: 2px;
      background: linear-gradient(90deg, transparent, rgba($color-accent, 0.75) 20%, $color-accent-light 50%, rgba($color-accent, 0.75) 80%, transparent);
    }
  }
}

// The winner's art, faint behind the body.
.gcard__backdrop {
  position: absolute;
  inset: 0;
  z-index: -1;
  background: radial-gradient(60% 90% at 85% 10%, rgba($color-primary-dark, 0.28), transparent 70%), #050404;

  &::after {
    content: '';
    position: absolute;
    inset: 0;
    background:
      linear-gradient(90deg, rgba(5, 4, 4, 0.98) 0%, rgba(5, 4, 4, 0.88) 45%, rgba(5, 4, 4, 0.7) 75%, rgba(5, 4, 4, 0.88) 100%),
      linear-gradient(180deg, rgba(5, 4, 4, 0.2) 0%, rgba(5, 4, 4, 0.85) 100%);
  }
}

.gcard__backdrop-art {
  position: absolute;
  top: 0;
  right: 0;
  width: 55%;
  height: 100%;
  object-fit: cover;
  object-position: center 25%;
  filter: saturate(0.7) contrast(1.1) brightness(0.75);
  opacity: 0.5;
  mask-image: linear-gradient(90deg, transparent 0%, #000 55%);
}

.gcard__art {
  display: flex;
  flex-direction: column;
  flex-shrink: 0;
  width: 150px;
  border-right: 1px solid rgba($color-accent, 0.18);
  background: #0b0908;

  img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: center 20%;
  }
}

.gcard__winner {
  position: relative;
  flex: 1;
  min-height: 90px;
  overflow: hidden;

  img {
    position: absolute;
    inset: 0;
    filter: saturate(0.95) contrast(1.05);
  }

  &::after {
    content: '';
    position: absolute;
    inset: 0;
    background:
      radial-gradient(120% 55% at 30% 105%, rgba($color-accent, 0.22), transparent 70%),
      linear-gradient(180deg, transparent 55%, rgba(5, 4, 4, 0.75) 100%);
  }
}

.gcard__others {
  display: flex;
  gap: 1px;
  height: 40px;
  border-top: 1px solid rgba($color-accent, 0.25);
  background: rgba($color-accent, 0.12);

  div {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    background: #0b0908;
  }

  img {
    filter: grayscale(85%) brightness(0.6);
  }
}

.gcard__body {
  flex: 1;
  min-width: 0;
  padding: $spacing-2 $spacing-4 $spacing-2;
}

.gcard__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: $spacing-2 $spacing-3;
  margin-bottom: 4px;
  padding-bottom: $spacing-2;
  border-bottom: 1px solid rgba($color-accent, 0.16);
}

.gcard__date {
  color: $color-accent;
  font-family: $font-family-display;
  font-size: 1rem;
  font-weight: $font-weight-semibold;
  letter-spacing: 0.06em;
  font-variant-numeric: tabular-nums;
}

// Blood-red plate with gilt lettering.
.gcard__week {
  padding: 2px 7px;
  border: 1px solid rgba($color-primary-light, 0.45);
  background: linear-gradient(180deg, #7a0b0b, #4a0606);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.08);
  color: $color-accent;
  @include ui-label(0.58rem);
  letter-spacing: 0.18em;
}

.gcard__length {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: $color-text-muted;
  font-size: 0.78rem;
  letter-spacing: 0.04em;
  font-variant-numeric: tabular-nums;

  svg {
    flex-shrink: 0;
    color: rgba($color-accent, 0.75);
  }
}

.gcard__id {
  color: rgba($color-text-muted, 0.6);
  font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace;
  font-size: 0.66rem;
}

.gcard__players {
  display: flex;
  flex-direction: column;
}

.gcard__player {
  --metal: transparent;

  display: grid;
  grid-template-columns: 1.75rem minmax(9rem, 14rem) minmax(0, 1fr);
  align-items: center;
  gap: $spacing-3;
  padding: 4px $spacing-2;
  border-bottom: 1px solid rgba($border-color, 0.7);
  font-size: $font-size-sm;

  &:last-child {
    border-bottom: 0;
  }

  &--place-1 {
    --metal: #f3cd8a;
    background: linear-gradient(90deg, rgba($color-accent, 0.1), transparent 70%);

    .gcard__name {
      color: $color-accent-light;
    }
  }

  &--place-2 { --metal: #e6e8ec; }
  &--place-3 { --metal: #e9a774; }
}

.gcard__placement {
  color: var(--metal);
  font-family: $font-family-display;
  font-size: 1.05rem;
  font-weight: $font-weight-semibold;
  line-height: 1;
  text-align: center;
  font-variant-numeric: tabular-nums;

  .gcard__player--place-4 & {
    color: $color-text-muted;
  }
}

.gcard__name-cell,
.gcard__commander-cell {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  overflow: hidden;
}

.gcard__rating {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  gap: 2px;
  min-width: 2.6rem;
  color: $color-primary-light;
  font-size: $font-size-xs;
  font-weight: $font-weight-semibold;
  font-variant-numeric: tabular-nums;
}

.gcard__name {
  min-width: 0;
  overflow: hidden;
  color: $color-text;
  font-family: $font-family-display;
  font-size: 0.88rem;
  font-weight: $font-weight-semibold;
  letter-spacing: 0.05em;
  text-overflow: ellipsis;
  text-transform: uppercase;
  white-space: nowrap;
}

.gcard__rank {
  flex-shrink: 0;
  font-size: 0.62rem;
  font-weight: $font-weight-semibold;
  line-height: 1;
  font-variant-numeric: tabular-nums;

  &.is-up { color: #72d6a2; }
  &.is-down { color: #f18a8a; }
}

.gcard__mmr {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  gap: 3px;
  color: $color-mmr;
  font-size: 0.68rem;
  font-weight: $font-weight-semibold;
  letter-spacing: 0.04em;
  font-variant-numeric: tabular-nums;
}

.gcard__commander {
  min-width: 0;
  overflow: hidden;
  padding: 0;
  border: 0;
  background: none;
  color: rgba($color-text, 0.88);
  font: inherit;
  font-size: $font-size-sm;
  text-align: left;
  text-overflow: ellipsis;
  white-space: nowrap;
  cursor: pointer;
  transition: color $transition-fast;

  &:hover,
  &:focus-visible,
  &.is-hovered {
    outline: none;
    color: $color-accent-light;
    text-decoration: underline dotted rgba($color-accent, 0.6);
    text-underline-offset: 0.2em;
  }
}

// ── The commander card on hover: frosted glass, art fading into it ───────────

.league__window {
  position: relative;
}

.peek {
  --tier-color: #{$color-accent};

  position: absolute;
  z-index: 5;
  width: 240px;
  padding-bottom: $spacing-3;
  overflow: hidden;
  background: linear-gradient(180deg, rgba(14, 12, 10, 0.62), rgba(5, 4, 4, 0.8));
  backdrop-filter: blur(14px) saturate(1.2);
  box-shadow: inset 0 1px 0 rgba(255, 240, 214, 0.06), 0 0 0 1px rgba($color-accent, 0.22), 0 20px 40px -14px rgba(0, 0, 0, 0.9);
  color: $color-text;
  pointer-events: none;
  transition: left 0.45s cubic-bezier(0.2, 0.8, 0.3, 1), top 0.45s cubic-bezier(0.2, 0.8, 0.3, 1);

  &::before {
    content: '';
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    z-index: 2;
    height: 2px;
    background: linear-gradient(90deg, $color-accent-dark, $color-accent-light 50%, $color-accent-dark);
  }

  @each $tier, $color in (
    'god': $tier-god-color,
    'legend': $tier-legend-color,
    'diamond': $tier-diamond-color,
    'platinum': $tier-platinum-color,
    'gold': $tier-gold-color,
    'silver': $tier-silver-color,
    'bronze': $tier-bronze-color,
  ) {
    &--#{$tier} { --tier-color: #{$color}; }
  }
}

.peek__art {
  height: 120px;

  img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: center 20%;
    mask-image: linear-gradient(180deg, #000 40%, transparent 100%);
  }
}

.peek__header {
  position: relative;
  display: grid;
  gap: 2px;
  margin-top: -1.8rem;
  padding: 0 $spacing-4;
}

.peek__player {
  color: $color-accent;
  @include ui-label(0.6rem);
  letter-spacing: 0.22em;
}

.peek__name {
  color: #f6eddc;
  font-family: $font-family-display;
  font-size: 1rem;
  font-weight: $font-weight-semibold;
  line-height: 1.2;
  letter-spacing: 0.05em;
  text-transform: uppercase;
}

.peek__rating {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: $spacing-2;
  margin: $spacing-2 $spacing-4 0;
  padding-top: $spacing-2;
  border-top: 1px solid rgba($color-accent, 0.14);
}

.peek__mmr {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: $color-mmr;
  font-family: $font-family-display;
  font-size: 1.3rem;
  font-weight: $font-weight-semibold;
  line-height: 1;
  font-variant-numeric: tabular-nums;
}

.peek__unit,
.peek__tier span {
  @include ui-label(0.58rem);
}

.peek__unit {
  color: $color-text-muted;
}

.peek__tier {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: var(--tier-color);
}

.peek__stats,
.peek__summary {
  display: grid;
  margin: $spacing-2 $spacing-4 0;
  border: 1px solid rgba($color-accent, 0.14);
  background: rgba(0, 0, 0, 0.28);

  > div {
    display: grid;
    justify-items: center;
    gap: 3px;
    padding: 6px 4px;
  }

  > div + div {
    border-left: 1px solid rgba($color-accent, 0.14);
  }
}

.peek__stats {
  grid-template-columns: repeat(3, minmax(0, 1fr));

  dt {
    color: $color-text-muted;
    @include ui-label(0.56rem);
  }

  dd {
    font-family: $font-family-ui;
    font-size: $font-size-sm;
    font-weight: $font-weight-semibold;
    line-height: 1;
  }

  .peek__stat--gold dd { color: #f3cd8a; }
  .peek__stat--last dd { color: $color-primary-light; }
}

.peek__summary {
  grid-template-columns: repeat(2, minmax(0, 1fr));
  margin-top: 0;
  border-top: 0;

  span {
    color: $color-accent;
    font-family: $font-family-display;
    font-size: 1.1rem;
    font-weight: $font-weight-semibold;
    line-height: 1;
    font-variant-numeric: tabular-nums;
  }

  small {
    color: $color-text-muted;
    @include ui-label(0.56rem);
    white-space: nowrap;
  }
}

.league-peek-enter-active,
.league-peek-leave-active {
  transition: opacity 0.2s ease, transform 0.2s ease;
}

.league-peek-enter-from,
.league-peek-leave-to {
  opacity: 0;
  transform: translateY(6px);
}

// The demonstration's mouse.
.league__cursor {
  position: absolute;
  z-index: 6;
  filter: drop-shadow(0 2px 3px rgba(0, 0, 0, 0.7));
  pointer-events: none;
  transition: left 0.6s cubic-bezier(0.3, 0.7, 0.3, 1), top 0.6s cubic-bezier(0.3, 0.7, 0.3, 1);
}

// ── A player's commanders ────────────────────────────────────────────────────

.league__commanders {
  display: grid;
  align-content: start;
  gap: $spacing-3;
}

.league__player {
  display: flex;
  align-items: center;
  gap: $spacing-3;

  > span:nth-child(2) {
    display: grid;
    flex: 1;

    small {
      @include ui-label(0.58rem);
      color: $color-text-muted;
    }

    strong {
      font-family: $font-family-display;
      font-size: 1.3rem;
      line-height: 1.1;
      text-transform: uppercase;
      letter-spacing: 0.06em;
    }
  }
}

.league-view-enter-active,
.league-view-leave-active {
  transition: opacity 0.3s ease, transform 0.3s ease;
}

.league-view-enter-from {
  opacity: 0;
  transform: translateX(1.5rem);
}

.league-view-leave-to {
  opacity: 0;
  transform: translateX(-1.5rem);
}

// Phones: fewer columns, slimmer game rows.
@media (max-width: #{$breakpoint-lg - 1px}) {
  .league__window {
    height: 42dvh;
  }

  .league__view {
    padding: $spacing-2 $spacing-3;
  }

  // The top three on a podium, second and third either side; the rest as rows below.
  .league__table {
    align-items: center;
  }

  .pcards {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 6px;
  }

  .pcard--rank-1 { order: 2; }
  .pcard--rank-2 { order: 1; }
  .pcard--rank-3 { order: 3; }

  .pcard:nth-child(n + 4) {
    order: 4;
    grid-column: 1 / -1;
    flex-direction: row;
    align-items: center;
    padding: 5px $spacing-2;

    .pcard__portrait,
    .pcard__signal,
    .pcard__stats,
    .pcard__signature {
      display: none;
    }

    .pcard__seal {
      position: static;
      flex: none;
      width: 24px;
      height: 24px;
      font-size: 0.7rem;
    }

    .pcard__body {
      flex-direction: row;
      justify-content: space-between;
      margin: 0;
      padding: 0 0 0 $spacing-2;
    }

    .pcard__name {
      font-size: 0.85rem;
    }

    .pcard__rating {
      font-size: 1rem;
    }
  }

  .pcard__seal {
    width: 26px;
    height: 26px;
    font-size: 0.72rem;
  }

  .pcard__body {
    margin-top: -1.4rem;
    padding: 0 4px 6px;
  }

  .pcard__name {
    font-size: 0.85rem;
  }

  .pcard__rating {
    font-size: 1.05rem;
  }

  .pcard__signal,
  .pcard__signature,
  .pcard__stat:nth-child(n + 3) {
    display: none;
  }

  .pcard__stat {
    grid-column: span 3;
  }

  // Game rows reduced to place, player and commander; no hover card.
  .gcard__rating,
  .gcard__rank,
  .gcard__mmr,
  .gcard__length,
  .gcard__id,
  .peek,
  .league__cursor {
    display: none;
  }

  .gcard__art {
    width: 72px;
  }

  .gcard__others {
    height: 30px;
  }

  .gcard__body {
    padding: $spacing-2 $spacing-3;
  }

  .gcard__player {
    grid-template-columns: 1.1rem minmax(0, 0.7fr) minmax(0, 1.3fr);
    gap: $spacing-2;
    padding: 6px 4px;
  }
}

@media (max-width: #{$breakpoint-lg - 1px}) and (max-height: 700px) {
  .league__window {
    height: 40dvh;
  }

  .pcard:nth-child(n + 5) {
    display: none;
  }
}

@keyframes league-timer {
  from { transform: scaleX(0); }
}

@media (prefers-reduced-motion: reduce) {
  .league__timer {
    display: none;
  }

  .pcard,
  .pcard__portrait::before {
    animation: none;
  }
}
</style>
