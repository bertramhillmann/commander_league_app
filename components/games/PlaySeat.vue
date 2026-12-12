<script setup lang="ts">
import { CARD_BACK_IMAGE, PLAY_ZONES, type PlayZone, type TableCard, type TableFelt, type TablePlayer } from '~/utils/play'

const props = defineProps<{
  player: TablePlayer
  you: string
  cards: TableCard[]
  current: boolean
  // Seats in the upper row keep their name plate on the outer (top) edge.
  top?: boolean
  // Which edge of the seat holds the graveyard, exile, library and command zone.
  zones?: 'left' | 'right'
  canPlay: boolean
  // The viewer's own choice of battlefield cloth, and the seat's playing mat if it is shown.
  felt?: TableFelt
  playmat?: string
  // Battlefield cards picked with the selection rectangle or Ctrl-click.
  selected?: ReadonlySet<string>
  // Zones in a single row under the battlefield, graveyard and exile showing only their top card.
  compact?: boolean
}>()
const emit = defineEmits<{
  menu: [card: TableCard, event: MouseEvent]
  hover: [card: TableCard | null]
  drag: [card: TableCard, event: DragEvent]
  drop: [event: DragEvent, zone: PlayZone, player: string]
  view: [zone: 'graveyard' | 'exile' | 'library', player: string]
  dragTop: [event: DragEvent]
  compact: [value: boolean]
}>()

// A mat that does not load leaves the felt showing instead of a broken image.
const matFailed = ref(false)
watch(() => props.playmat, () => { matFailed.value = false })

const field = computed(() => props.cards.filter(card => card.zone === 'battlefield' && card.controller === props.player.key))
const piles = computed(() => (['command', 'graveyard', 'exile'] as const).map((zone) => {
  const cards = props.cards.filter(card => card.zone === zone && card.owner === props.player.key).reverse()
  // Compact piles show only the newest card; the count and the list still cover the whole pile.
  return { zone, cards, shown: props.compact && zone !== 'command' ? cards.slice(0, 1) : cards }
}))
// Commander names with their current tax, when the commander card is visible to you.
const commanderLine = computed(() => props.player.commanders.map((commander) => {
  const card = props.cards.find(entry => entry.commander && entry.owner === props.player.key && entry.name === commander.name)
  return card?.casts ? `${commander.name} (tax +${card.casts * 2})` : commander.name
}).join(' / '))
</script>

<template>
  <section
    class="seat"
    :class="{ 'seat--top': top, 'seat--zones-left': zones === 'left', 'seat--current': current, 'seat--out': player.conceded, 'seat--self': player.key === you, 'seat--ember': felt === 'ember', 'seat--compact': compact }"
  >
    <header class="seat__head">
      <PlayersPlayerPortrait
        class="seat__portrait" :name="player.name" :size="38" alt=""
        :tone="current ? 'gold' : 'default'" :muted="player.conceded || player.online === false"
      />
      <div class="seat__who">
        <h2>
          {{ player.name }}
          <span v-if="player.key === you" class="seat__tag seat__tag--you">You</span>
          <span v-if="player.conceded" class="seat__tag">Conceded</span>
          <span v-else-if="player.online === false" class="seat__tag seat__tag--offline" title="This player's table is closed. They can rejoin from Play.">Disconnected</span>
          <span v-else-if="current" class="seat__tag seat__tag--turn">On turn</span>
        </h2>
        <p>{{ commanderLine }}</p>
      </div>

      <!-- The table fills in this player's life and commander damage, right beside the name. -->
      <slot name="life" />

      <button
        type="button" class="seat__compact" :aria-pressed="Boolean(compact)"
        :title="compact ? 'Expand the zones beside the battlefield' : 'Collapse the zones into a row under the battlefield'"
        @click.stop="emit('compact', !compact)"
      >
        Zones <span aria-hidden="true">{{ compact ? '▸' : '▾' }}</span>
      </button>

      <div class="seat__hand" :title="`${player.handCount} card(s) in hand`">
        <span class="seat__hand-backs" aria-hidden="true">
          <i v-for="n in Math.min(player.handCount, 7)" :key="n" :style="{ backgroundImage: `url(${CARD_BACK_IMAGE})` }" />
        </span>
        <span class="seat__stat-label">Hand</span>
        <strong>{{ player.handCount }}</strong>
      </div>
    </header>

    <div
      class="seat__field" :class="{ 'seat__field--mat': playmat && !matFailed }"
      @dragover.prevent @drop.prevent.stop="emit('drop', $event, 'battlefield', player.key)"
    >
      <span v-if="playmat && !matFailed" class="seat__mat" aria-hidden="true">
        <img :src="playmat" alt="" referrerpolicy="no-referrer" draggable="false" @error="matFailed = true">
      </span>
      <span class="seat__mark" aria-hidden="true">{{ player.name }}</span>
      <i class="seat__probe" aria-hidden="true" />
      <div
        v-for="(card, index) in field"
        :key="card.id"
        class="seat__card" :class="{ 'seat__card--selected': selected?.has(card.id) }" :data-card-id="card.id"
        :style="{ left: `${card.x ?? (index % 6) * 15}%`, top: `${card.y ?? Math.min(58, Math.floor(index / 6) * 29)}%` }"
      >
        <GamesPlayCard
          :card="card" :movable="card.controller === you" :tap-left="player.tapLeft"
          @contextmenu.prevent.stop="emit('menu', card, $event)" @click.stop="emit('menu', card, $event)"
          @mouseenter="emit('hover', card)" @mouseleave="emit('hover', null)"
          @dragstart="emit('drag', card, $event)"
        />
      </div>
    </div>

    <div class="seat__zones">
      <section
        v-for="pile in piles" :key="pile.zone" class="zone" :class="`zone--${pile.zone}`"
        @dragover.prevent @drop.prevent.stop="emit('drop', $event, pile.zone, player.key)"
      >
        <h3 v-if="pile.zone === 'command'">{{ PLAY_ZONES[pile.zone] }} <span>{{ pile.cards.length }}</span></h3>
        <h3 v-else>
          <button type="button" class="zone__open" :title="`Show ${player.name}'s ${PLAY_ZONES[pile.zone].toLowerCase()} in order`" @click.stop="emit('view', pile.zone, player.key)">
            {{ PLAY_ZONES[pile.zone] }} <span>{{ pile.cards.length }}</span>
          </button>
        </h3>
        <div class="zone__cards">
          <GamesPlayCard
            v-for="(card, index) in pile.shown" :key="card.id" :card="card" :movable="card.controller === you"
            :style="{ '--z': pile.shown.length - index }"
            @contextmenu.prevent.stop="emit('menu', card, $event)" @click.stop="emit('menu', card, $event)"
            @mouseenter="emit('hover', card)" @mouseleave="emit('hover', null)"
            @dragstart="emit('drag', card, $event)"
          />
          <span v-if="!pile.cards.length" class="zone__empty" />
        </div>
      </section>
      <section class="zone zone--library" @dragover.prevent @drop.prevent.stop="emit('drop', $event, 'library', player.key)">
        <h3 v-if="player.key !== you || !canPlay">Library <span>{{ player.libraryCount }}</span></h3>
        <h3 v-else>
          <button type="button" class="zone__open" title="Show your library in order" @click.stop="emit('view', 'library', player.key)">
            Library <span>{{ player.libraryCount }}</span>
          </button>
        </h3>
        <div class="zone__cards">
          <button
            v-if="player.libraryCount && player.key === you && canPlay" type="button"
            aria-label="Your library: click to list it in order, or drag the top card anywhere"
            title="Click to list your library · drag to move the top card"
            class="zone__deck" :class="{ 'zone__deck--thin': player.libraryCount < 10 }" draggable="true"
            @click.stop="emit('view', 'library', player.key)" @dragstart="emit('dragTop', $event)"
          >
            <img :src="CARD_BACK_IMAGE" alt="" draggable="false">
          </button>
          <span v-else-if="player.libraryCount" class="zone__deck" :class="{ 'zone__deck--thin': player.libraryCount < 10 }">
            <img :src="CARD_BACK_IMAGE" alt="" draggable="false">
          </span>
          <span v-else class="zone__empty" />
        </div>
      </section>
    </div>
  </section>
</template>

<style lang="scss" scoped>
.seat {
  container: seat / size;
  position: relative;
  display: grid;
  grid-template-areas: 'field zones' 'head head';
  grid-template-rows: minmax(0, 1fr) auto;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 6px;
  min-width: 0;
  min-height: 0;
  padding: 6px;
  background: linear-gradient(180deg, rgba(16, 14, 12, 0.92), rgba(8, 7, 6, 0.94));
  border: 1px solid rgba($color-accent, 0.16);
  box-shadow: inset 0 0 0 3px rgba(8, 7, 6, 0.9), inset 0 0 0 4px rgba($color-accent, 0.06);
  transition: border-color $transition-base, box-shadow $transition-base, opacity $transition-base;

  &--top {
    grid-template-areas: 'head head' 'field zones';
    grid-template-rows: auto minmax(0, 1fr);
  }

  &--zones-left {
    grid-template-areas: 'zones field' 'head head';
    grid-template-columns: auto minmax(0, 1fr);
  }

  &--top.seat--zones-left { grid-template-areas: 'head head' 'zones field'; }

  &--current {
    border-color: rgba($color-accent, 0.75);
    box-shadow:
      inset 0 0 0 3px rgba(8, 7, 6, 0.9),
      inset 0 0 0 4px rgba($color-accent, 0.2),
      0 0 26px -6px rgba($color-accent, 0.45);
  }

  &--out {
    opacity: 0.5;
    filter: grayscale(0.7);
  }
}

// ── Name plate ──────────────────────────────────────────────────────────────

.seat__head {
  grid-area: head;
  display: flex;
  align-items: center;
  gap: $spacing-3;
  min-width: 0;
  padding: 2px 4px;
}

.seat__portrait {
  margin-right: -4px;
}

.seat__who {
  flex: 0 1 auto;
  min-width: 0;
  // A long name or a row of tags gives way before the life strip beside it.
  overflow: hidden;

  h2 {
    display: flex;
    align-items: center;
    gap: $spacing-2;
    margin: 0;
    font-size: 0.95rem;
    color: $color-accent-light;
    white-space: nowrap;
  }

  p {
    margin: 0;
    overflow: hidden;
    color: $color-text-muted;
    font-size: $font-size-xs;
    line-height: 1.3;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
}

.seat__tag {
  padding: 1px 6px;
  border: 1px solid rgba($color-text-muted, 0.4);
  color: $color-text-muted;
  @include ui-label(0.58rem);

  &--you {
    border-color: rgba($color-primary-light, 0.6);
    background: rgba($color-primary, 0.35);
    color: $color-text;
  }

  &--offline {
    border-color: rgba($color-primary-light, 0.55);
    color: $color-primary-light;
  }

  &--turn {
    border-color: rgba($color-accent, 0.7);
    background: rgba($color-accent, 0.12);
    color: $color-accent-light;
  }
}

.seat__compact {
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-height: 0;
  padding: 2px 7px;
  border: 1px solid rgba($color-accent, 0.22);
  border-radius: $border-radius-md;
  background: rgba(3, 3, 3, 0.5);
  color: $color-text-muted;
  @include ui-label(0.55rem);
  white-space: nowrap;
  cursor: pointer;
  transition: border-color $transition-fast, color $transition-fast;

  &:hover {
    border-color: $color-accent;
    color: $color-accent-light;
  }

  &[aria-pressed='true'] { color: $color-accent; }
}

.seat__stat-label {
  @include ui-label(0.55rem);
  color: $color-text-muted;
}

.seat__hand {
  display: flex;
  align-items: center;
  gap: 6px;

  strong {
    font-family: $font-family-ui;
    font-size: 0.95rem;
    color: $color-text;
    font-variant-numeric: tabular-nums;
  }
}

.seat__hand-backs {
  display: flex;

  i {
    display: block;
    width: 11px;
    height: 15px;
    border-radius: 1px;
    background-size: cover;
    box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.8);

    & + i { margin-left: -6px; }
  }
}

// ── Battlefield ─────────────────────────────────────────────────────────────

.seat__field {
  grid-area: field;
  container-type: size;
  position: relative;
  min-width: 0;
  min-height: 0;
  // Battlefield cards scale with the field so a bigger window means bigger cards.
  --card-w: clamp(38px, min(20cqh, 11cqw), 140px);
  // Matte green felt: a soft centre light, fine grain and a dark rim.
  background:
    url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 0.1  0 0 0 0 0.16  0 0 0 0 0.12  0 0 0 0.35 0'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>"),
    radial-gradient(ellipse at 50% 50%, #34503f, #263b2f 62%, #1c2c23);
  border: 1px solid rgba(0, 0, 0, 0.55);
  box-shadow: inset 0 0 36px rgba(0, 0, 0, 0.55), inset 0 0 0 1px rgba($color-accent, 0.08);
}

// Embers and ash: a charcoal cloth with a dim red glow, for players who prefer it to the felt.
.seat--ember .seat__field {
  background:
    url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 0.16  0 0 0 0 0.06  0 0 0 0 0.05  0 0 0 0.4 0'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>"),
    radial-gradient(ellipse at 50% 55%, rgba($color-primary, 0.32), transparent 70%),
    radial-gradient(ellipse at 50% 50%, #1d1110, #120b0a 62%, #0a0706);
  box-shadow: inset 0 0 40px rgba(0, 0, 0, 0.7), inset 0 0 0 1px rgba($color-primary-light, 0.12);

  .seat__mark { color: rgba($color-accent, 0.05); }
}

// The player's own mat fills the battlefield, dimmed at the rim so cards stay readable.
.seat__mat {
  position: absolute;
  inset: 0;
  overflow: hidden;
  pointer-events: none;

  img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
    user-select: none;
  }

  &::after {
    content: '';
    position: absolute;
    inset: 0;
    background: radial-gradient(ellipse at 50% 50%, rgba(0, 0, 0, 0.08), rgba(0, 0, 0, 0.5));
    box-shadow: inset 0 0 36px rgba(0, 0, 0, 0.6);
  }
}

.seat__field--mat .seat__mark { display: none; }

.seat__mark {
  position: absolute;
  inset: 50% 0 auto;
  transform: translateY(-50%);
  overflow: hidden;
  color: rgba(#e8f0e4, 0.06);
  font-family: $font-family-ornament;
  font-size: clamp(1.5rem, 22cqh, 7rem);
  line-height: 1;
  text-align: center;
  white-space: nowrap;
  pointer-events: none;
  user-select: none;
}

// Measured on drop, so a dropped card lands where the pointer let go of it.
.seat__probe {
  position: absolute;
  width: var(--card-w);
  height: calc(var(--card-w) * 1.397);
  visibility: hidden;
  pointer-events: none;
}

.seat__card {
  position: absolute;

  &:is(:hover, :focus-within) { z-index: 1; }

  // A selected card wears a bright gilt ring until the selection is cleared.
  &--selected > .table-card {
    box-shadow:
      0 0 0 2px $color-accent-light,
      0 0 16px 2px rgba($color-accent, 0.6),
      0 6px 14px -4px rgba(0, 0, 0, 0.9);
  }
}

// ── Graveyard, exile, command zone, library ─────────────────────────────────

.seat__zones {
  grid-area: zones;
  --card-w: clamp(26px, 10cqh, 68px);
  display: grid;
  grid-template-areas: 'command library' 'graveyard graveyard' 'exile exile';
  grid-template-columns: minmax(0, 1fr) auto;
  align-content: start;
  gap: 4px;
  width: clamp(130px, 24cqw, 280px);
  min-height: 0;
  overflow: hidden auto;
  scrollbar-width: thin;
}

.seat--zones-left .seat__zones {
  grid-template-areas: 'library command' 'graveyard graveyard' 'exile exile';
  grid-template-columns: auto minmax(0, 1fr);
}

// Compact: the zones leave the side of the battlefield for one low row beneath it,
// kept on the seat's outer edge. Doubled classes outrank the left-zones layouts above.
.seat.seat--compact {
  grid-template-areas: 'field' 'zones' 'head';
  grid-template-rows: minmax(0, 1fr) auto auto;
  grid-template-columns: minmax(0, 1fr);

  &.seat--top {
    grid-template-areas: 'head' 'field' 'zones';
    grid-template-rows: auto minmax(0, 1fr) auto;
  }

  .seat__zones {
    --card-w: clamp(26px, 8cqh, 50px);
    display: flex;
    justify-content: flex-end;
    align-items: stretch;
    width: auto;
    overflow: auto hidden;
  }

  &.seat--zones-left .seat__zones {
    flex-direction: row-reverse;
  }

  .zone {
    flex: none;
    padding: 2px 4px 4px;

    h3 { margin-bottom: 2px; }
  }

  // A single top card per pile, so the header sets the zone's width.
  .zone__cards {
    justify-content: center;
    overflow: visible;
  }
}

.zone {
  min-width: 0;
  padding: 3px 5px 5px;
  background: rgba(3, 3, 3, 0.65);
  border: 1px solid rgba($color-accent, 0.12);

  h3 {
    display: flex;
    justify-content: space-between;
    gap: 4px;
    margin: 0 0 3px;
    color: $color-text-muted;
    @include ui-label(0.55rem);
    line-height: 1.4;

    span { color: $color-accent; }
  }

  &--command { grid-area: command; }
  &--library { grid-area: library; }
  &--graveyard { grid-area: graveyard; }
  &--exile { grid-area: exile; }
}

.zone__open {
  display: flex;
  justify-content: space-between;
  gap: 4px;
  width: 100%;
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  letter-spacing: inherit;
  text-transform: inherit;
  cursor: pointer;

  &:hover { color: $color-accent-light; }
}

.zone__cards {
  display: flex;
  min-height: calc(var(--card-w) * 1.397);
  overflow-x: auto;
  scrollbar-width: thin;

  // A pile fans its cards; the newest sits on the left, fully visible.
  > .table-card {
    z-index: var(--z);

    & + .table-card { margin-left: calc(var(--card-w) * -0.66); }

    &:is(:hover, :focus-visible) { z-index: 99; }
  }
}

.zone__empty {
  display: block;
  width: var(--card-w);
  height: calc(var(--card-w) * 1.397);
  border: 1px dashed rgba($color-accent, 0.18);
  border-radius: calc(var(--card-w) * 0.05);
}

.zone__deck {
  position: relative;
  display: block;
  padding: 0;
  border: 0;
  background: none;
  cursor: default;

  &:is(button) { cursor: grab; }
  &:is(button):hover { outline: 1px solid $color-accent; }

  width: var(--card-w);
  height: calc(var(--card-w) * 1.397);
  margin-right: 4px;
  border-radius: calc(var(--card-w) * 0.05);
  box-shadow: 1px 1px 0 #1a1612, 2px 2px 0 #0b0a08, 3px 3px 0 #1a1612, 4px 4px 0 #0b0a08, 4px 6px 10px rgba(0, 0, 0, 0.8);

  &--thin { box-shadow: 1px 1px 0 #1a1612, 2px 2px 0 #0b0a08, 2px 4px 8px rgba(0, 0, 0, 0.8); }

  img {
    display: block;
    width: 100%;
    height: 100%;
    border-radius: inherit;
  }
}
</style>
