<template>
  <section v-if="cards.length" class="table-stats" aria-labelledby="table-stats-title">
    <header class="table-stats__head">
      <h2 id="table-stats-title" class="table-stats__title">At the Table</h2>
      <p class="table-stats__sub">Records from {{ tableGameCount }} games played on the online table</p>
    </header>

    <div v-for="group in groups" :key="group.key" class="table-stats__group">
      <h3 class="table-stats__group-title">{{ group.label }}</h3>
      <div class="table-stats__grid">
      <article
        v-for="card in group.cards"
        :key="card.key"
        class="tcard"
        :class="[`tcard--${card.color}`, { 'tcard--personal': card.personal, 'tcard--clickable': card.gameId, 'tcard--seats': card.seats }]"
        :tabindex="card.gameId ? 0 : undefined"
        :role="card.gameId ? 'button' : undefined"
        :aria-label="card.gameId ? `${card.title}: open the game` : undefined"
        @pointermove="tiltCard"
        @pointerleave="resetTilt"
        @pointerenter="noteInteraction"
        @focusin="noteInteraction"
        @click="noteInteraction(); card.gameId && emit('open-game', card.gameId)"
        @keydown.enter="card.gameId && emit('open-game', card.gameId)"
      >
        <div class="tcard__tilt">
          <div class="tcard__art" :class="{ 'tcard__art--seats': card.seats }">
            <div v-if="card.seats" class="tcard__seats">
              <div v-for="seat in card.seats" :key="seat.seat" class="tcard__seat">
                <span class="tcard__seat-label">{{ ordinal(seat.seat) }}</span>
                <span class="tcard__seat-track" :title="`${seat.games} games · fair share ${pct(seat.fairRate)}`">
                  <span class="tcard__seat-fill" :class="{ 'tcard__seat-fill--up': seat.winRate >= seat.fairRate }" :style="{ width: barWidth(seat.winRate, card.seats) }" />
                  <span class="tcard__seat-fair" :style="{ left: barWidth(seat.fairRate, card.seats) }" />
                </span>
                <span class="tcard__seat-value">{{ pct(seat.winRate) }}</span>
              </div>
              <div class="tcard__seats-legend"><span class="tcard__seats-legend-mark" /> fair share</div>
            </div>
            <template v-else>
              <img
                v-if="artOf(card) && artUrls[artOf(card)!]"
                :src="artUrls[artOf(card)!]"
                :alt="artOf(card)"
                class="tcard__art-img"
                loading="lazy"
              />
              <div v-else class="tcard__art-placeholder" />
            </template>
          </div>

          <h3 class="tcard__name">{{ card.title }}</h3>
          <span v-if="card.personal" class="tcard__stamp">You</span>

          <div class="tcard__body">
            <NuxtLink
              v-if="card.player"
              class="tcard__caption"
              :to="`/players/${encodeURIComponent(card.player)}`"
              @click.stop
            >
              <PlayersPlayerPortrait :name="card.player" :size="34" :tone="card.personal ? 'gold' : 'default'" />
              <span class="tcard__caption-text">
                <span class="tcard__caption-player">{{ displayName(card.player) }}</span>
                <span v-if="card.commander" class="tcard__caption-commander">{{ card.commander }}</span>
              </span>
            </NuxtLink>

            <div class="tcard__type">
              <span>{{ card.type }}</span>
            </div>

            <div class="tcard__text">
              <p class="tcard__rules">{{ withKnownDisplayNames(card.text) }}</p>
              <ol v-if="card.runnersUp?.length" class="tcard__runners" :start="2">
                <li v-for="runner in card.runnersUp" :key="runner.name" class="tcard__runner">
                  <span class="tcard__runner-name">{{ withKnownDisplayNames(runner.name) }}</span>
                  <span class="tcard__runner-value">{{ runner.value }}</span>
                </li>
              </ol>
              <p v-if="card.flavor" class="tcard__flavor">{{ withKnownDisplayNames(card.flavor) }}</p>
            </div>

            <footer class="tcard__foot">
              <span class="tcard__collector">
                <template v-if="card.gameId">Open game ›</template>
                <template v-else>LCL · {{ String(numberOf[card.key]).padStart(2, '0') }}/{{ String(cards.length).padStart(2, '0') }}</template>
              </span>
              <span class="tcard__pt">
                <strong class="tcard__pt-value">{{ card.value }}</strong>
                <small class="tcard__pt-unit">{{ card.unit }}</small>
              </span>
            </footer>
          </div>

          <span class="tcard__foil" aria-hidden="true" />
          <span class="tcard__glare" aria-hidden="true" />
        </div>
      </article>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { TABLE_STAT_GROUPS, computeTableStatCards, type TableStatCard, type TableStatsGame } from '~/utils/tableStats'

const props = defineProps<{
  /** The signed-in player, for the personal cards; empty when nobody is signed in. */
  viewer?: string | null
}>()

const emit = defineEmits<{ (e: 'open-game', gameId: string): void }>()

const { displayName, withKnownDisplayNames } = usePlayerNames()
const { preloadCommanderImages, getCachedCommanderImage } = useImageCache()

const { data: games } = useLazyFetch<TableStatsGame[]>('/api/games/table-stats', { server: false, default: () => [] })

const tableGameCount = computed(() => games.value.filter(game => game.playStats).length)
// Empty (and the section hidden) until the league has enough table games; see TABLE_STATS_MIN_TABLE_GAMES.
const cards = computed(() => computeTableStatCards(games.value, props.viewer))

/** The cards in their rows (You, Combat, …), empty rows left out. */
const groups = computed(() => TABLE_STAT_GROUPS
  .map(group => ({ ...group, cards: cards.value.filter(card => card.group === group.key) }))
  .filter(group => group.cards.length))
/** Each card's number in the collector line, counted across the rows. */
const numberOf = computed(() => Object.fromEntries(groups.value.flatMap(group => group.cards).map((card, index) => [card.key, index + 1])))

/** The commander whose art the card shows. */
const artOf = (card: TableStatCard) => card.art ?? card.commander

const artUrls = reactive<Record<string, string>>({})
watch(
  () => [...new Set(cards.value.map(artOf).filter((name): name is string => Boolean(name)))],
  async (names) => {
    const missing = names.filter(name => !artUrls[name])
    if (!missing.length) return
    await preloadCommanderImages(missing, ['art_crop'])
    for (const name of missing) artUrls[name] = getCachedCommanderImage(name, 'art_crop') ?? ''
  },
  { immediate: true },
)

const pct = (rate: number) => `${Math.round(rate * 100)}%`
const ordinal = (n: number) => `${n}${n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'}`

/** Bar widths scaled so the best seat (or its fair share) nearly fills the track. */
function barWidth(rate: number, seats: NonNullable<TableStatCard['seats']>) {
  const max = Math.max(...seats.map(seat => Math.max(seat.winRate, seat.fairRate)), 0.01)
  return `${Math.min(100, (rate / max) * 92)}%`
}

// ── 3D tilt towards the mouse, like the single cards in the shop (pages/shop.vue) ──
// The article stays flat and is measured; only the card inside it turns. Styles are set on the
// element itself, so moving the mouse does not re-render. The foil and glare follow the pointer
// through --mx/--my.
// The first player ever to touch one of these cards unlocks Data (server/utils/dataUnlock).
// Told once per page; the server decides.
let interactionNoted = false
function noteInteraction() {
  if (isUnlockFound('data')) return // somebody has it already
  if (interactionNoted) return
  interactionNoted = true
  void $fetch('/api/unlocks/data', { method: 'POST' }).catch(() => { interactionNoted = false })
}

function tiltCard(event: PointerEvent) {
  if (event.pointerType !== 'mouse' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const frame = event.currentTarget as HTMLElement
  const card = frame.querySelector<HTMLElement>('.tcard__tilt')
  if (!card) return
  const bounds = frame.getBoundingClientRect()
  const x = event.clientX - bounds.left - bounds.width / 2
  const y = event.clientY - bounds.top - bounds.height / 2
  const angle = Math.log(Math.max(1, Math.hypot(x, y))) * 3
  card.style.transform = `scale3d(1.06, 1.06, 1.06) rotate3d(${y / 100}, ${-x / 100}, 0, ${angle}deg)`
  card.style.setProperty('--mx', `${((event.clientX - bounds.left) / bounds.width) * 100}%`)
  card.style.setProperty('--my', `${((event.clientY - bounds.top) / bounds.height) * 100}%`)
}

function resetTilt(event: PointerEvent) {
  const card = (event.currentTarget as HTMLElement).querySelector<HTMLElement>('.tcard__tilt')
  if (!card) return
  card.style.removeProperty('transform')
  card.style.removeProperty('--mx')
  card.style.removeProperty('--my')
}
</script>

<style lang="scss" scoped>
.table-stats {
  margin: $spacing-12 0;

  &__head {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: $spacing-2 $spacing-4;
    margin-bottom: $spacing-6;
  }

  &__title {
    display: flex;
    flex: 1 1 auto;
    align-items: center;
    gap: $spacing-3;
    margin: 0;
    @include ui-label(0.78rem);
    letter-spacing: 0.22em;
    color: $color-accent;

    &::after {
      content: '';
      flex: 1;
      min-width: 2rem;
      height: 1px;
      background: linear-gradient(90deg, rgba($color-accent, 0.4), transparent);
    }
  }

  &__sub {
    flex-basis: 100%;
    margin: 0;
    font-size: $font-size-sm;
    color: $color-text-muted;
  }

  &__group + &__group {
    margin-top: $spacing-8;
  }

  // Row label: small gilt caps between hairlines, centred.
  &__group-title {
    display: flex;
    align-items: center;
    gap: $spacing-3;
    margin: 0 0 $spacing-4;
    @include ui-label(0.64rem);
    letter-spacing: 0.24em;
    color: rgba($color-accent, 0.85);

    &::before,
    &::after {
      content: '';
      flex: 1;
      height: 1px;
      background: linear-gradient(90deg, transparent, rgba($color-accent, 0.3));
    }

    &::after {
      background: linear-gradient(90deg, rgba($color-accent, 0.3), transparent);
    }
  }

  &__grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
    gap: $spacing-8 $spacing-6;
  }

  // Phones: one row of cards to swipe through, like a hand.
  @media (max-width: $breakpoint-sm) {
    &__grid {
      grid-auto-flow: column;
      grid-template-columns: none;
      grid-auto-columns: 74%;
      overflow-x: auto;
      scroll-snap-type: x mandatory;
      padding: $spacing-2 $spacing-1 $spacing-4;
    }
  }
}

// ── The card ────────────────────────────────────────────────────────────────
// Smoked glass with the commander's art fading into it, a thin edge in the record's mana
// colour and a holographic foil. It turns towards the mouse like the shop's single cards.
.tcard {
  --tint: 190, 190, 200;

  position: relative;
  width: 100%;
  max-width: 290px;
  justify-self: center;
  perspective: 900px;
  scroll-snap-align: center;

  &:hover {
    z-index: 1; // the raised card lies over its neighbours
  }

  &--w { --tint: 236, 226, 196; }
  &--u { --tint: 96, 170, 240; }
  &--b { --tint: 170, 140, 190; }
  &--r { --tint: 240, 110, 80; }
  &--g { --tint: 100, 200, 130; }
  &--c { --tint: 190, 196, 205; }
  &--personal { --tint: 243, 205, 138; }

  &--clickable {
    cursor: pointer;
  }

  &:focus-visible {
    outline: none;

    .tcard__tilt {
      box-shadow: 0 0 0 2px $color-accent, 0 10px 28px 6px rgba(0, 0, 0, 0.7);
    }
  }

  &__tilt {
    --mx: 50%;
    --my: 35%;

    position: relative;
    isolation: isolate;
    aspect-ratio: 63 / 88;
    overflow: hidden;
    border-radius: 4.75% / 3.5%;
    background:
      radial-gradient(120% 70% at 50% 100%, rgba(var(--tint), 0.10), transparent 60%),
      linear-gradient(180deg, rgba(14, 12, 11, 0.55), rgba(6, 5, 5, 0.78));
    backdrop-filter: blur(10px) saturate(1.2);
    -webkit-backdrop-filter: blur(10px) saturate(1.2);
    box-shadow:
      inset 0 0 0 1px rgba(var(--tint), 0.28),
      inset 0 1px 0 rgba(255, 255, 255, 0.10),
      0 8px 22px rgba(0, 0, 0, 0.6);
    transition: transform 300ms ease-out, box-shadow 300ms ease-out;
  }

  &:hover &__tilt {
    box-shadow:
      inset 0 0 0 1px rgba(var(--tint), 0.5),
      inset 0 1px 0 rgba(255, 255, 255, 0.16),
      0 10px 28px 6px rgba(0, 0, 0, 0.7),
      0 0 34px -6px rgba(var(--tint), 0.35);
    transition-duration: 150ms;
  }

  // The signed-in player's own cards: a gilt edge.
  &--personal &__tilt {
    box-shadow:
      inset 0 0 0 1.5px rgba(var(--tint), 0.75),
      inset 0 1px 0 rgba(255, 255, 255, 0.18),
      0 8px 22px rgba(0, 0, 0, 0.6),
      0 0 26px -8px rgba(var(--tint), 0.45);
  }

  // Art across the top half, fading into the glass at both ends.
  &__art {
    position: absolute;
    inset: 0 0 auto 0;
    height: 58%;
    z-index: 0;
    -webkit-mask-image: linear-gradient(180deg, rgba(0, 0, 0, 0.55) 0%, #000 22%, #000 55%, transparent 100%);
    mask-image: linear-gradient(180deg, rgba(0, 0, 0, 0.55) 0%, #000 22%, #000 55%, transparent 100%);

    &--seats {
      display: flex;
      align-items: center;
      height: 57%;
      padding-top: 16%;
      -webkit-mask-image: none;
      mask-image: none;
    }
  }

  &__art-img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: center 30%;
    filter: saturate(1.08) contrast(1.04);
  }

  &__art-placeholder {
    width: 100%;
    height: 100%;
    background: radial-gradient(70% 60% at 50% 45%, rgba(var(--tint), 0.25), transparent 70%);
  }

  // Name across the top, over the art.
  &__name {
    position: absolute;
    inset: 0 0 auto 0;
    z-index: 2;
    margin: 0;
    padding: 9% 10px 14px;
    background: linear-gradient(180deg, rgba(0, 0, 0, 0.72), transparent);
    font-family: $font-family-base;
    font-size: 1.08rem;
    font-weight: $font-weight-semibold;
    letter-spacing: 0.01em;
    text-transform: none;
    line-height: 1.2;
    text-align: center;
    color: $color-text;
    text-shadow: 0 1px 3px rgba(0, 0, 0, 0.9);
  }

  // Room for the stamp on both sides, so the name stays centred.
  &--personal &__name {
    padding-inline: 46px;
  }

  &__stamp {
    position: absolute;
    top: 3.5%;
    right: 5%;
    z-index: 3;
    padding: 1px 6px;
    @include ui-label(0.52rem);
    letter-spacing: 0.18em;
    color: #1a1206;
    background: linear-gradient(180deg, #f3cd8a, #c9933f);
    border-radius: 2px;
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.7);
  }

  // Everything under the art: who, what, the record and its figure.
  &__body {
    position: absolute;
    inset: 41% 0 0 0;

    // The turn-order card has bars instead of art and no player: they need more height.
    .tcard--seats & {
      top: 57%;
    }

    z-index: 2;
    display: flex;
    flex-direction: column;
    padding: 0 12px 10px;
  }

  &__caption {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 34px;
    color: $color-text;
    text-decoration: none;

    :deep(> *:first-child) {
      flex: none;
      filter: drop-shadow(0 2px 4px rgba(0, 0, 0, 0.9));
    }

    &:hover .tcard__caption-player {
      color: $color-accent-light;
    }
  }

  &__caption-text {
    display: flex;
    flex-direction: column;
    min-width: 0;
    line-height: 1.15;
    text-shadow: 0 1px 3px rgba(0, 0, 0, 0.95);
  }

  &__caption-player {
    font-family: $font-family-ui;
    font-size: 0.82rem;
    font-weight: $font-weight-semibold;
    transition: color $transition-fast;
  }

  &__caption-commander {
    overflow: hidden;
    font-size: 0.68rem;
    color: rgba($color-text, 0.75);
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  // Type line between two hairlines in the card's colour.
  &__type {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 7px 0 6px;
    @include ui-label(0.56rem);
    letter-spacing: 0.16em;
    color: rgba(var(--tint), 0.9);
    white-space: nowrap;

    &::before,
    &::after {
      content: '';
      flex: 1;
      height: 1px;
      background: linear-gradient(90deg, transparent, rgba(var(--tint), 0.45));
    }

    &::after {
      background: linear-gradient(90deg, rgba(var(--tint), 0.45), transparent);
    }

    span {
      overflow: hidden;
      text-overflow: ellipsis;
    }
  }

  &__text {
    flex: 1 1 auto;
    min-height: 0;
    overflow: hidden;
    font-size: 0.76rem;
    line-height: 1.38;
    color: rgba($color-text, 0.92);
  }

  &__rules {
    margin: 0;
  }

  &__runners {
    margin: 5px 0 0;
    padding: 0;
    list-style-position: inside;
    font-size: 0.68rem;
    color: $color-text-muted;
  }

  &__runner {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;

    &::marker {
      font-family: $font-family-ui;
      font-size: 0.62rem;
    }
  }

  &__runner-name {
    margin-right: 4px;
  }

  &__runner-value {
    color: $color-text;
    font-variant-numeric: tabular-nums;
  }

  &__flavor {
    margin: 6px 0 0;
    font-size: 0.7rem;
    font-style: italic;
    color: rgba($color-text, 0.6);
  }

  &__foot {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: $spacing-2;
    padding-top: 6px;
  }

  &__collector {
    min-width: 0;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    @include ui-label(0.54rem);
    letter-spacing: 0.12em;
    color: rgba($color-text, 0.4);

    .tcard--clickable & {
      color: $color-accent;
    }

    .tcard--clickable:hover & {
      color: $color-accent-light;
    }
  }

  // The figure on its own, glowing, with its unit under it.
  &__pt {
    flex: none;
    display: flex;
    flex-direction: column;
    align-items: flex-end;
  }

  &__pt-value {
    font-family: $font-family-display;
    font-size: 1.6rem;
    font-weight: $font-weight-bold;
    line-height: 1;
    color: $color-accent-light;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    text-shadow:
      0 2px 4px rgba(0, 0, 0, 0.9),
      0 0 14px rgba($color-accent, 0.55),
      0 0 28px rgba($color-accent, 0.25);
  }

  &__pt-unit {
    margin-top: 2px;
    @include ui-label(0.52rem);
    color: rgba($color-text, 0.6);
    white-space: nowrap;
    text-shadow: 0 1px 3px rgba(0, 0, 0, 0.9);
  }

  // Holographic foil: rainbow bands that slide with the pointer, faint at rest.
  &__foil {
    position: absolute;
    inset: 0;
    z-index: 4;
    pointer-events: none;
    background-image:
      repeating-linear-gradient(
        115deg,
        hsl(0 90% 65%) 0%,
        hsl(50 95% 62%) 6%,
        hsl(110 80% 60%) 12%,
        hsl(180 90% 62%) 18%,
        hsl(230 90% 68%) 24%,
        hsl(290 85% 68%) 30%,
        hsl(360 90% 65%) 36%
      ),
      repeating-linear-gradient(
        25deg,
        rgba(255, 255, 255, 0.12) 0 1px,
        transparent 1px 4px
      );
    background-size: 320% 320%, 100% 100%;
    background-position: var(--mx) var(--my), 0 0;
    mix-blend-mode: color-dodge;
    opacity: 0.08;
    filter: saturate(0.85);
    transition: opacity 300ms ease-out;
  }

  // Light catching the card where the pointer is.
  &__glare {
    position: absolute;
    inset: 0;
    z-index: 5;
    pointer-events: none;
    background: radial-gradient(circle at var(--mx) var(--my), rgba(255, 255, 255, 0.28), rgba(255, 255, 255, 0.04) 35%, transparent 60%);
    mix-blend-mode: soft-light;
    opacity: 0.35;
    transition: opacity 300ms ease-out;
  }

  &:hover &__foil {
    opacity: 0.28;
    transition-duration: 150ms;
  }

  &:hover &__glare {
    opacity: 1;
    transition-duration: 150ms;
  }

  &--personal &__foil {
    opacity: 0.16;
  }

  &--personal:hover &__foil {
    opacity: 0.32;
  }

  // Turn-order bars, in place of art.
  &__seats {
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 5px;
    width: 100%;
    padding: 6px 14px;
  }

  &__seat {
    display: grid;
    grid-template-columns: 2.1em 1fr 2.6em;
    align-items: center;
    gap: 6px;
    font-family: $font-family-ui;
    font-size: 0.68rem;
    color: $color-text-muted;
  }

  &__seat-label {
    @include ui-label(0.6rem);
  }

  &__seat-track {
    position: relative;
    height: 8px;
    background: rgba(255, 255, 255, 0.06);
    box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.06);
  }

  &__seat-fill {
    position: absolute;
    inset: 0 auto 0 0;
    background: linear-gradient(90deg, rgba(var(--tint), 0.25), rgba(var(--tint), 0.5));

    &--up {
      background: linear-gradient(90deg, rgba($color-accent, 0.5), $color-accent-light);
    }
  }

  &__seat-fair {
    position: absolute;
    top: -3px;
    bottom: -3px;
    width: 2px;
    margin-left: -1px;
    background: $color-text;
    opacity: 0.8;
  }

  &__seat-value {
    text-align: right;
    color: $color-text;
    font-variant-numeric: tabular-nums;
  }

  &__seats-legend {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 5px;
    font-size: 0.6rem;
    color: $color-text-muted;
  }

  &__seats-legend-mark {
    width: 2px;
    height: 9px;
    background: $color-text;
    opacity: 0.8;
  }
}

@media (prefers-reduced-motion: reduce) {
  .tcard__tilt,
  .tcard__foil,
  .tcard__glare {
    transition: none;
  }
}
</style>
