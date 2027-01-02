<script setup lang="ts">
// Every player as a card, in order of placement, in one row that scrolls sideways.
// The cards carry what the player cards on /play show, plus the league record.
// They lead to the player's page, or with `pick` choose that player.
import { NuxtLink } from '#components'
import { podDiffSummary, POD_DIFF_TITLE } from '~/utils/ratingFactorPoints'
import type { LeagueStanding } from '~/composables/useLeagueState'
import type { PlayerCommanderStats } from '~/composables/usePlayerCommanderStats'
import type { FeaturedPlayerSignal } from '~/utils/featuredPlayer'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import { winRatePercent } from '~/utils/winRate'
import { iconUrl } from '~/composables/usePlayerIcons'
import { rollHerobrine, vanishWithHerobrine } from '~/composables/unlocks/useHerobrine'

const props = defineProps<{
  /** Ordered by rank. */
  entries: Array<PlayerCommanderStats & {
    player: LeagueStanding
    portrait: string | null
    signal: FeaturedPlayerSignal | null
  }>
  pick?: boolean
}>()

const emit = defineEmits<{ pick: [playerName: string] }>()

const { displayName } = usePlayerNames()
const { you, connected } = useReadyPod()
const { presenceOf } = usePlayerPresence()
const { settings } = useLeagueSettings()

const cards = computed(() => props.entries.map((entry) => {
  const { player } = entry
  const key = normalizeDeckIdentityKey(player.name)
  const played = player.gamesPlayed > 0
  const podDiff = podDiffSummary(player.ratingBreakdown, player.gamesPlayed, settings.value.playerRating)
  return {
    ...entry,
    name: displayName(player.name),
    status: key === you.value ? 'you' as const : presenceOf(player.name),
    games: player.gamesPlayed,
    winRate: played ? `${winRatePercent(player)}%` : '—',
    podDiff: podDiff?.value ?? '—',
    podDiffTitle: podDiff?.title ?? POD_DIFF_TITLE,
    commanderMmr: played ? Math.round(entry.averageMmr.value) : '—',
    peakMmr: played && entry.peakMmr !== null ? Math.round(entry.peakMmr) : '—',
  }
}))

const hasSignals = computed(() => props.entries.some(entry => entry.signal || entry.player.provisional))

const STATUS_LABELS = { you: 'You', ...PRESENCE_LABELS }

// THE MISSING PLAYER (composables/unlocks/useHerobrine): now and then at night, one card more.
const { user } = useAuth()
const herobrineAt = ref<number | null>(null)
const herobrineShown = computed(() => (herobrineAt.value !== null && !isUnlockFound('herobrine') ? herobrineAt.value : null))
const herobrinePortrait = iconUrl('herobrine')
// The cards, with his in its place when he is there (`card` null).
const slots = computed(() => {
  const list: Array<{ card: typeof cards.value[number] | null }> = cards.value.map(card => ({ card }))
  if (herobrineShown.value !== null) list.splice(herobrineShown.value, 0, { card: null })
  return list
})
onMounted(() => {
  if (!props.pick && user.value) herobrineAt.value = rollHerobrine(props.entries.length)
})
function followHerobrine() {
  if (user.value) void vanishWithHerobrine(normalizeDeckIdentityKey(user.value))
}

// ── Scrolling ──────────────────────────────────────────────────────────────────

const track = ref<HTMLElement | null>(null)
// Both true: everything fits (or nothing is measured yet), so no arrows.
const atStart = ref(true)
const atEnd = ref(true)

function measure() {
  const el = track.value
  if (!el) return
  atStart.value = el.scrollLeft <= 2
  atEnd.value = el.scrollLeft + el.clientWidth >= el.scrollWidth - 2
}

function page(direction: -1 | 1) {
  const el = track.value
  if (!el) return
  wheelTarget = null
  // Not quite a full view, so the card at the edge stays in sight.
  const goal = el.scrollLeft + direction * el.clientWidth * 0.8
  // Stop at the nearest card, clear of the faded edge.
  const inset = Number.parseFloat(getComputedStyle(el).scrollPaddingLeft) || 0
  const stops = Array.from(el.children, card => (card as HTMLElement).offsetLeft - inset)
  el.scrollTo({ left: stops.reduce((best, stop) => Math.abs(stop - goal) < Math.abs(best - goal) ? stop : best, 0) })
}

// Where the wheel is heading: quick turns add up instead of restarting from
// wherever the smooth scroll has got to.
let wheelTarget: number | null = null

function onWheel(event: WheelEvent) {
  const el = track.value
  // Ctrl + wheel zooms the page.
  if (!el || event.ctrlKey || !event.cancelable) return
  // Sideways (trackpad, shift + wheel) already scrolls the row by itself.
  if (Math.abs(event.deltaX) >= Math.abs(event.deltaY)) {
    wheelTarget = null
    return
  }
  const from = wheelTarget ?? el.scrollLeft
  const target = Math.min(Math.max(from + event.deltaY, 0), el.scrollWidth - el.clientWidth)
  // Nothing left on that side: the page scrolls on.
  if (Math.abs(target - from) < 1) return
  event.preventDefault()
  wheelTarget = target
  el.scrollTo({ left: target })
}

function onScrollEnd() {
  wheelTarget = null
  measure()
}

let resizeObserver: ResizeObserver | null = null
onMounted(() => {
  resizeObserver = new ResizeObserver(measure)
  if (track.value) resizeObserver.observe(track.value)
})
onBeforeUnmount(() => resizeObserver?.disconnect())
watch(() => props.entries.length, measure, { flush: 'post' })
watch(herobrineShown, measure, { flush: 'post' })
</script>

<template>
  <section class="carousel" aria-label="Players by placement">
    <button
      v-if="!(atStart && atEnd)" type="button" class="carousel__arrow carousel__arrow--prev"
      :disabled="atStart" aria-label="Show better placed players" @click="page(-1)"
    >
      <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M7.5 2.5 4 6l3.5 3.5" /></svg>
    </button>

    <ol
      ref="track" class="carousel__track"
      :class="{ 'carousel__track--more-before': !atStart, 'carousel__track--more-after': !atEnd }"
      @scroll.passive="measure" @scrollend.passive="onScrollEnd" @wheel="onWheel"
    >
      <template v-for="{ card } in slots" :key="card?.player.name ?? 'herobrine'">
      <li v-if="!card" class="carousel__item">
        <button type="button" class="pcard" @click="followHerobrine">
          <span class="pcard__portrait">
            <img v-if="herobrinePortrait" :src="herobrinePortrait" alt="" class="pcard__img" draggable="false">
            <span v-else class="pcard__fallback" aria-hidden="true">??</span>
          </span>
          <span class="pcard__seal">?</span>
          <span class="pcard__body">
            <span class="pcard__name">???</span>
            <span class="pcard__status pcard__status--offline"><i aria-hidden="true" />???</span>
            <span class="pcard__rating"><IconsPlayerRatingIcon :size="22" />???</span>
            <span v-if="hasSignals" class="pcard__signal">???</span>
            <span class="pcard__stats">
              <span class="pcard__stat"><span>Games</span><b>???</b></span>
              <span class="pcard__stat"><span>Win %</span><b>???</b></span>
              <span class="pcard__stat"><span>Pod diff</span><b>???</b></span>
              <span class="pcard__stat pcard__stat--mmr"><span>Avg Cmdr MMR</span><b>???</b></span>
              <span class="pcard__stat pcard__stat--mmr"><span>Top Cmdr MMR</span><b>???</b></span>
            </span>
            <span class="pcard__signature"><span>???</span></span>
          </span>
        </button>
      </li>
      <li v-else class="carousel__item">
        <component
          :is="pick ? 'button' : NuxtLink"
          class="pcard"
          :class="[`pcard--rank-${card.player.rank}`, { 'pcard--self': card.status === 'you' }]"
          v-bind="pick ? { type: 'button' } : { to: `/players/${encodeURIComponent(card.player.name)}` }"
          v-on="pick ? { click: () => emit('pick', card.player.name) } : {}"
        >
          <span class="pcard__portrait">
            <img v-if="card.portrait" :src="card.portrait" alt="" class="pcard__img" draggable="false">
            <span v-else class="pcard__fallback" aria-hidden="true">{{ card.name.slice(0, 2).toUpperCase() }}</span>
          </span>
          <span class="pcard__seal" :title="`Placement ${card.player.rank}`">{{ card.player.rank }}</span>

          <span class="pcard__body">
            <span class="pcard__name">{{ card.name }}<UIRingMark :name="card.player.name" /></span>
            <span
              class="pcard__status" :class="[`pcard__status--${card.status}`, { 'pcard__status--unknown': card.status !== 'you' && !connected }]"
            ><i aria-hidden="true" />{{ STATUS_LABELS[card.status] }}</span>
            <span class="pcard__rating" title="Player rating">
              <IconsPlayerRatingIcon :size="22" />{{ Math.round(card.player.totalScore) }}
            </span>
            <span v-if="hasSignals" class="pcard__signal" :class="{ 'pcard__signal--muted': !card.signal }" :title="card.signal?.summary">
              {{ card.signal?.title ?? (card.player.provisional ? 'Provisional' : '') }}
            </span>

            <span class="pcard__stats">
              <span class="pcard__stat"><span>Games</span><b>{{ card.games }}</b></span>
              <span class="pcard__stat"><span>Win %</span><b>{{ card.winRate }}</b></span>
              <span class="pcard__stat" :title="card.podDiffTitle"><span>Pod diff</span><b>{{ card.podDiff }}</b></span>
              <span
                class="pcard__stat pcard__stat--mmr"
                :title="card.averageMmr.estimated ? 'Average commander MMR (projected with fallback slots)' : 'Average commander MMR'"
              ><span>Avg Cmdr MMR</span><b>{{ card.commanderMmr }}</b></span>
              <span
                class="pcard__stat pcard__stat--mmr"
                title="Top commander MMR: the highest MMR any of their commanders has ever reached"
              ><span>Top Cmdr MMR</span><b>{{ card.peakMmr }}</b></span>
            </span>

            <span
              v-if="card.topCommander" class="pcard__signature"
              :title="`Top commander: ${card.topCommander.commander} (${Math.round(card.topCommander.mmr)} MMR)`"
            >
              <IconsTierIcon :tier="card.topCommander.tier" :size="16" />
              <span>{{ card.topCommander.commander }}</span>
            </span>
          </span>
        </component>
      </li>
      </template>
    </ol>

    <button
      v-if="!(atStart && atEnd)" type="button" class="carousel__arrow carousel__arrow--next"
      :disabled="atEnd" aria-label="Show lower placed players" @click="page(1)"
    >
      <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M4.5 2.5 8 6 4.5 9.5" /></svg>
    </button>
  </section>
</template>

<style lang="scss" scoped>
.carousel {
  --fade: 3.5rem;

  position: relative;
  margin-bottom: $spacing-8;

  &__track {
    display: flex;
    gap: $spacing-4;
    margin: 0;
    // Room for the hover lift and the card shadows, which the scroll box would cut off.
    padding: $spacing-3 2px $spacing-8;
    overflow-x: auto;
    overscroll-behavior-x: contain;
    // Cards stop clear of the faded edges.
    scroll-padding-inline: var(--fade);
    scrollbar-width: none;
    list-style: none;

    &::-webkit-scrollbar { display: none; }

    // Swiping only: snapping would pull single wheel steps back.
    @media (pointer: coarse) {
      scroll-snap-type: x proximity;
    }

    // More cards on that side: the edge fades out.
    --fade-before: 0px;
    --fade-after: 0px;
    mask-image: linear-gradient(90deg, transparent, #000 var(--fade-before), #000 calc(100% - var(--fade-after)), transparent);

    &--more-before { --fade-before: var(--fade); }
    &--more-after { --fade-after: var(--fade); }

    @media (prefers-reduced-motion: no-preference) {
      scroll-behavior: smooth;
    }
  }

  &__item {
    display: flex;
    flex: 0 0 237px; // whole pixels for the six columns of the stats
    min-width: 0;
    scroll-snap-align: start;

    // Centred while all cards fit, without cutting off the first when they do not.
    &:first-child { margin-left: auto; }
    &:last-child { margin-right: auto; }
  }

  &__arrow {
    position: absolute;
    top: calc(50% - #{$spacing-3});
    z-index: 3;
    display: grid;
    place-items: center;
    width: 46px;
    height: 46px;
    padding: 0;
    border: 0;
    transform: translateY(-50%);
    background: linear-gradient(135deg, $color-accent-light, $color-accent-dark);
    color: #0b0907;
    clip-path: polygon(50% 0, 100% 50%, 50% 100%, 0 50%);
    cursor: pointer;
    transition: filter $transition-fast, opacity $transition-base;

    &--prev { left: -14px; }
    &--next { right: -14px; }

    &:hover:not(:disabled),
    &:focus-visible { filter: brightness(1.2); }

    &:disabled {
      opacity: 0;
      pointer-events: none;
    }

    svg {
      width: 18px;
      height: 18px;
      fill: none;
      stroke: currentColor;
      stroke-width: 1.6;
    }
  }
}

// ── Player card (after the one on /play) ───────────────────────────────────────

.pcard {
  --metal: #{$color-accent-dark};
  --metal-dark: #4a361a;
  --rating: #{$color-accent-light};

  position: relative;
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
  padding: 0;
  border: 1px solid $border-color;
  background: #050404;
  color: $color-text;
  font: inherit;
  text-align: center;
  text-decoration: none;
  cursor: pointer;
  box-shadow: 0 16px 24px -14px rgba(0, 0, 0, 0.95);
  transition: transform $transition-base, border-color $transition-base;

  &::before {
    content: '';
    position: absolute;
    top: -1px;
    left: -1px;
    right: -1px;
    height: 3px;
    z-index: 2;
    background: linear-gradient(90deg, var(--metal-dark), var(--metal) 50%, var(--metal-dark));
  }

  &:hover {
    transform: translateY(-5px);
    border-color: var(--metal);

    .pcard__img { transform: scale(1.04); }
  }

  &:focus-visible {
    outline: 1px solid $color-accent;
    outline-offset: -3px;
  }

  &--rank-1 { --metal: #f3cd8a; --rating: #f3cd8a; --metal-dark: #8a6a28; }
  &--rank-2 { --metal: #e6e8ec; --rating: #e6e8ec; --metal-dark: #6d7076; }
  &--rank-3 { --metal: #e9a774; --rating: #e9a774; --metal-dark: #6b3c1d; }

  &--self { border-color: rgba($color-accent, 0.55); }

  &__portrait {
    position: relative;
    display: block;
    aspect-ratio: 4 / 4.4;
    overflow: hidden;

    &::after {
      content: '';
      position: absolute;
      inset: 0;
      background: linear-gradient(180deg, transparent 45%, rgba(5, 4, 4, 0.96) 100%);
    }
  }

  &__img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: center top;
    filter: saturate(0.9) contrast(1.05);
    transition: transform 600ms ease;
  }

  &__fallback {
    display: grid;
    place-items: center;
    height: 100%;
    background: linear-gradient(160deg, #1a1714, #080707);
    font-family: $font-family-display;
    font-size: 3rem;
    color: var(--metal);
  }

  &__seal {
    position: absolute;
    top: $spacing-3;
    left: $spacing-3;
    z-index: 2;
    display: grid;
    place-items: center;
    width: 40px;
    height: 40px;
    background: linear-gradient(135deg, var(--metal), var(--metal-dark));
    color: #0b0907;
    font-family: $font-family-display;
    font-weight: $font-weight-bold;
    clip-path: polygon(50% 0, 100% 50%, 50% 100%, 0 50%);
  }

  &__body {
    position: relative;
    z-index: 1;
    display: flex;
    flex: 1;
    flex-direction: column;
    align-items: center;
    gap: 5px;
    margin-top: -2.4rem;
    padding: 0 $spacing-3 $spacing-4;
  }

  &__name {
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-family: $font-family-display;
    font-size: 1.35rem;
    font-weight: $font-weight-semibold;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: #f6eddc;
    text-shadow: 0 2px 8px rgba(0, 0, 0, 0.9);
  }

  &__status {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    @include ui-label(0.6rem);
    color: $color-secondary;

    i {
      width: 6px;
      height: 6px;
      transform: rotate(45deg);
      background: currentColor;
      box-shadow: 0 0 6px rgba($color-secondary, 0.7);
    }

    &--away,
    &--playing,
    &--offline {
      i { box-shadow: none; }
    }

    &--away { color: $color-warning; }

    &--playing { color: $color-primary-light; }

    &--offline {
      color: $color-text-muted;

      i { opacity: 0.5; }
    }

    // Not connected to Play: nobody's presence is known. The line keeps its height.
    &--unknown { visibility: hidden; }
  }

  &__rating {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    margin-block: 2px 4px;
    font-family: $font-family-display;
    font-size: 1.75rem;
    font-weight: $font-weight-semibold;
    line-height: 1;
    color: var(--rating);
    font-variant-numeric: tabular-nums;
  }

  // Keeps its line on cards without one, so the stats line up across the cards.
  &__signal {
    max-width: 100%;
    min-height: 1.5em;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: $font-size-xs;
    line-height: 1.5;
    color: $color-primary-light;

    &--muted { color: $color-warning; }
  }

  &__stats {
    display: grid;
    grid-template-columns: repeat(6, minmax(0, 1fr));
    gap: 1px;
    width: 100%;
    border: 1px solid $border-color;
    background: $border-color;
  }

  &__stat {
    display: flex;
    flex-direction: column;
    grid-column: span 2;
    padding: 4px 2px;
    background: #070606;

    span {
      @include ui-label(0.56rem);
      color: $color-text-muted;
    }

    b {
      font-family: $font-family-ui;
      font-size: $font-size-sm;
      font-weight: $font-weight-semibold;
      font-variant-numeric: tabular-nums;
    }

    &--mmr {
      grid-column: span 3;

      b { color: $color-mmr; }
    }
  }

  &__signature {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    max-width: 100%;
    margin-top: auto;
    padding-top: $spacing-1;
    font-size: $font-size-xs;
    color: $color-text-muted;

    span {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  }
}

// Phones swipe: no arrows, and the next card always peeks in.
@media (max-width: $breakpoint-md) {
  .carousel {
    --fade: 1.5rem;

    &__arrow { display: none; }

    &__item { flex-basis: min(237px, 72vw); }
  }
}
</style>
