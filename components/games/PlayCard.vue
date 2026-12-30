<script setup lang="ts">
import { formatCounter, type CardToken, type TableCard } from '~/utils/play'

// tapLeft: the controller taps a quarter turn left (-90°) instead of right.
// tokens: what this card can make; each gets a small button on the card's right edge while hovered.
// turned: the face is upside down, facing an owner across the table; counters and badges stay readable.
const props = defineProps<{ card: TableCard, movable: boolean, tapLeft?: boolean, tokens?: CardToken[], turned?: boolean }>()
const emit = defineEmits<{ token: [token: CardToken] }>()
const face = computed(() => props.card.transformed ? props.card.backImage : props.card.image)
// Face down, the card shows its owner's sleeve, if they put one on.
const sleeveOf = useSleeveOf()
const sleeve = computed(() => props.card.faceDown ? sleeveOf(props.card.owner) : undefined)
// The same token can be listed more than once (one per printing); one button per name.
const tokenButtons = computed(() => props.card.faceDown ? [] : [...new Map((props.tokens ?? []).map(token => [token.name, token])).values()].slice(0, 4))

// A foil card's face turns a little towards the mouse and its sheen follows it: a gentler take on
// useFoilTilt (the shop, the stat cards), small enough not to get in the way of play. Only the face
// inside the button turns; the button's own transform taps, fans and drags the card. Mouse only,
// not while a button is held, and nothing under prefers-reduced-motion.
const foil = computed(() => props.card.foil && !props.card.faceDown && Boolean(face.value))
const faceOf = (event: PointerEvent) => (event.currentTarget as HTMLElement).querySelector<HTMLElement>('.table-card__face')

function tiltFoil(event: PointerEvent) {
  if (!foil.value || event.pointerType !== 'mouse' || event.buttons) return
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const element = faceOf(event)
  const bounds = (event.currentTarget as HTMLElement).getBoundingClientRect()
  if (!element || !bounds.width || !bounds.height) return
  // The pointer from the centre, -0.5 to 0.5 on screen; a tapped card lies on its side, so turn
  // that back into the card's own axes.
  const sx = (event.clientX - bounds.left) / bounds.width - 0.5
  const sy = (event.clientY - bounds.top) / bounds.height - 0.5
  const turn = props.card.tapped ? (props.tapLeft ? -1 : 1) : 0
  const x = turn ? sy * turn : sx
  const y = turn ? -sx * turn : sy
  // At most about 6° in a corner; the perspective scales with the card so small cards still show it.
  const angle = Math.hypot(x, y) * 9
  element.style.transform = `perspective(calc(var(--w) * 5)) rotate3d(${y}, ${-x}, 0, ${angle}deg)`
  element.style.setProperty('--mx', `${(x + 0.5) * 100}%`)
  element.style.setProperty('--my', `${(y + 0.5) * 100}%`)
}

function untiltFoil(event: PointerEvent) {
  const element = faceOf(event)
  if (!element) return
  element.style.removeProperty('transform')
  element.style.removeProperty('--mx')
  element.style.removeProperty('--my')
}
</script>

<template>
  <button
    type="button"
    class="table-card"
    :class="{
      'table-card--tapped': card.tapped,
      'table-card--tapped-left': card.tapped && tapLeft,
      'table-card--back': card.faceDown,
      'table-card--sleeved': Boolean(sleeve),
      'table-card--plate': !card.faceDown && !face,
      'table-card--commander': card.commander,
      'table-card--turned': turned,
    }"
    :draggable="movable"
    :aria-label="card.faceDown ? (card.name ? `Face down, ${card.name}` : 'Face-down card') : card.name"
    @pointermove="tiltFoil"
    @pointerleave="untiltFoil"
    @pointerdown="untiltFoil"
    @pointercancel="untiltFoil"
  >
    <GamesPlaySleeve v-if="card.faceDown" :sleeve="sleeve" />
    <span v-else-if="face" class="table-card__face">
      <img class="table-card__art" :src="face" alt="" draggable="false">
      <UIFoilSheen v-if="card.foil" class="table-card__sheen" />
    </span>
    <span v-else class="table-card__plate">
      <strong>{{ card.name }}</strong>
      <small v-if="card.note">{{ card.note }}</small>
    </span>
    <span v-if="card.faceDown && card.name" class="table-card__peek">{{ card.name }}</span>
    <span v-if="card.commander" class="table-card__commander" title="Commander" />
    <span v-if="card.commander && card.casts" class="table-card__tax" :title="`Commander tax: ${card.casts * 2} more mana`">+{{ card.casts * 2 }}</span>
    <span v-if="card.note && (face || card.faceDown)" class="table-card__note" :title="card.note">✎</span>
    <span v-if="card.counters?.length" class="table-card__counters">
      <span
        v-for="counter in card.counters" :key="counter.name"
        :class="{ 'table-card__pt--up': counter.name === '+1/+1', 'table-card__pt--down': counter.name === '-1/-1' }"
      >{{ formatCounter(counter) }}</span>
    </span>
    <span v-if="tokenButtons.length" class="table-card__tokens">
      <span
        v-for="token in tokenButtons" :key="token.id" role="button" tabindex="0" class="table-card__token"
        :title="`Create a ${token.name} token`" :aria-label="`Create a ${token.name} token`"
        @click.stop="emit('token', token)" @keydown.enter.stop.prevent="emit('token', token)"
        @contextmenu.stop.prevent @pointerdown.stop
      >+</span>
    </span>
  </button>
</template>

<style lang="scss" scoped>
// Size comes from --card-w, which each zone sets for the cards it holds.
.table-card {
  --w: var(--card-w, 72px);
  position: relative;
  display: block;
  flex: 0 0 auto;
  width: var(--w);
  height: calc(var(--w) * 1.397);
  padding: 0;
  border: 0;
  border-radius: calc(var(--w) * 0.05);
  overflow: hidden;
  background: #0d0c0a;
  color: $color-text;
  font-family: $font-family-base;
  cursor: var(--cursor-pointer, pointer);
  box-shadow: 0 4px 10px -3px rgba(0, 0, 0, 0.9), 0 0 0 1px rgba(0, 0, 0, 0.6);
  transition: transform $transition-base, box-shadow $transition-fast;

  &[draggable='true'] { cursor: grab; }

  &:hover {
    box-shadow:
      0 0 0 1px rgba($color-accent, 0.9),
      0 0 16px rgba($color-accent, 0.3),
      0 8px 18px -4px rgba(0, 0, 0, 0.95);
  }

  &:focus-visible {
    outline: 2px solid $color-accent;
    outline-offset: 2px;
  }

  &--tapped { transform: rotate(90deg) scale(0.87); }
  &--tapped-left { transform: rotate(-90deg) scale(0.87); }

  // A sleeved back has the square corners of the sleeve.
  &--sleeved { border-radius: 0; }

  &--commander { box-shadow: 0 0 0 1px rgba($color-accent, 0.55), 0 4px 10px -3px rgba(0, 0, 0, 0.9); }
}

// Only the face turns, so a tapped card still turns the way its controller taps.
.table-card--turned > :is(.table-card__plate, .sleeve, .sleeve-plain),
.table-card--turned > .table-card__face > .table-card__art { transform: rotate(180deg); }

.table-card__art {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

// The face holds the art and, on a foil card, its sheen (UIFoilSheen); tiltFoil turns it.
.table-card__face {
  position: absolute;
  inset: 0;
  display: block;
  border-radius: inherit;
  overflow: hidden;
  transition: transform 150ms ease-out;
}

// The sheen stops drifting while the face may tilt: a running animation inside the 3D turn makes
// Chrome raster the face at the card's unscaled size, so a raised, enlarged hand card turns pixelated.
.table-card:hover :deep(.foil-sheen__foil) { animation: none; }

@media (prefers-reduced-motion: reduce) {
  .table-card__face { transition: none; }
}

// Tokens and cards without art: a gilt-framed name plate.
.table-card__plate {
  position: absolute;
  inset: calc(var(--w) * 0.05);
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: calc(var(--w) * 0.05);
  padding: calc(var(--w) * 0.06);
  border: 1px solid rgba($color-accent, 0.55);
  background:
    radial-gradient(ellipse at 50% 0%, rgba($color-accent, 0.16), transparent 70%),
    linear-gradient(180deg, #1b1712, #0c0a08);
  text-align: center;
  overflow: hidden;

  strong {
    font-family: $font-family-ui;
    font-size: max(8px, calc(var(--w) * 0.12));
    font-weight: $font-weight-semibold;
    line-height: 1.15;
    letter-spacing: 0.03em;
    text-transform: uppercase;
    color: $color-accent-light;
    overflow-wrap: anywhere;
  }

  small {
    font-size: max(7px, calc(var(--w) * 0.1));
    line-height: 1.2;
    color: $color-text-muted;
    overflow-wrap: anywhere;
  }
}

// Your own face-down cards show their name on a strip across the back.
.table-card__peek {
  position: absolute;
  inset: auto 0 18% 0;
  padding: 2px 4px;
  background: rgba(6, 5, 5, 0.85);
  border-block: 1px solid rgba($color-accent, 0.5);
  color: $color-accent-light;
  font-family: $font-family-ui;
  font-size: max(7px, calc(var(--w) * 0.1));
  line-height: 1.2;
  text-align: center;
  overflow-wrap: anywhere;
}

.table-card__commander {
  position: absolute;
  top: calc(var(--w) * 0.06);
  left: calc(var(--w) * 0.06);
  width: max(7px, calc(var(--w) * 0.11));
  height: max(7px, calc(var(--w) * 0.11));
  transform: rotate(45deg);
  background: linear-gradient(135deg, $color-accent-light, $color-accent-dark);
  box-shadow: 0 0 0 1px #000, 0 0 8px rgba($color-accent, 0.7);
}

.table-card__tax {
  position: absolute;
  top: calc(var(--w) * 0.03);
  left: calc(var(--w) * 0.22);
  padding: 0 4px;
  background: rgba($color-primary-dark, 0.95);
  border: 1px solid rgba($color-primary-light, 0.8);
  color: $color-text;
  font-family: $font-family-ui;
  font-size: max(9px, calc(var(--w) * 0.13));
  font-weight: $font-weight-bold;
  line-height: 1.3;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.8);
}

.table-card__note {
  position: absolute;
  top: calc(var(--w) * 0.04);
  right: calc(var(--w) * 0.04);
  padding: 0 3px;
  background: rgba(6, 5, 5, 0.9);
  border: 1px solid rgba($color-accent, 0.5);
  color: $color-accent-light;
  font-size: max(8px, calc(var(--w) * 0.11));
  line-height: 1.3;
}

.table-card__counters .table-card__pt--up {
  background: rgba(#1d4a35, 0.95);
  border-color: rgba($color-secondary, 0.75);
}

.table-card__counters .table-card__pt--down {
  background: rgba(#3a1414, 0.95);
  border-color: rgba($color-primary-light, 0.8);
}

// Token buttons hug the right edge, shown while the card is hovered or focused.
.table-card__tokens {
  position: absolute;
  top: 50%;
  right: 2px;
  display: grid;
  gap: 3px;
  transform: translateY(-50%);
  opacity: 0;
  pointer-events: none;
  transition: opacity $transition-fast;

  .table-card:is(:hover, :focus-within) & {
    opacity: 1;
    pointer-events: auto;
  }
}

.table-card__token {
  display: grid;
  grid-auto-flow: column;
  place-items: center;
  gap: 1px;
  min-width: max(16px, calc(var(--w) * 0.22));
  height: max(16px, calc(var(--w) * 0.2));
  padding: 0 3px;
  border: 1px solid rgba($color-accent, 0.8);
  border-radius: 999px;
  background: rgba(10, 9, 8, 0.92);
  color: $color-accent-light;
  font-family: $font-family-ui;
  font-size: max(10px, calc(var(--w) * 0.14));
  font-weight: $font-weight-bold;
  line-height: 1;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.8), 0 0 8px -2px rgba($color-accent, 0.6);
  cursor: var(--cursor-pointer, pointer);

  &:hover,
  &:focus-visible {
    outline: none;
    background: $color-accent;
    color: #120f0b;
  }
}

.table-card__counters {
  position: absolute;
  inset: auto 2px 2px;
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 2px;

  span {
    padding: 0 3px;
    background: rgba($color-primary-dark, 0.95);
    border: 1px solid rgba($color-primary-light, 0.7);
    color: $color-text;
    font-family: $font-family-ui;
    font-size: max(8px, calc(var(--w) * 0.11));
    font-weight: $font-weight-semibold;
    line-height: 1.35;
    white-space: nowrap;
  }
}
</style>
