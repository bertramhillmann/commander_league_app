<script setup lang="ts">
import { FBLTHP_CLICK, formatCounter, type CardToken, type TableCard } from '~/utils/play'
import fblthpImage from '~/assets/img/player_icons/fblthp_2.webp'

// tapLeft: the controller taps a quarter turn left (-90°) instead of right.
// tokens: what this card can make; each gets a small button on the card's right edge while hovered.
// turned: the card faces an owner across the table: everything on it turns with the face, to the
// same place on the card, so upside down and at the opposite edge as you see it.
// transformable: the viewer may transform this card; a double-faced one face up on the battlefield
// or the stack then gets a small button in its top left corner while hovered (as Shift+F does).
const props = defineProps<{ card: TableCard, movable: boolean, tapLeft?: boolean, tokens?: CardToken[], turned?: boolean, transformable?: boolean }>()
const emit = defineEmits<{ token: [token: CardToken], counter: [name: string, delta: number], transform: [] }>()
const face = computed(() => props.card.transformed ? props.card.backImage : props.card.image)
const transformButton = computed(() => props.transformable && Boolean(props.card.backImage) && !props.card.faceDown && ['battlefield', 'stack'].includes(props.card.zone))
// Face down, the card shows its owner's sleeve, if they put one on.
const sleeveOf = useSleeveOf()
const sleeve = computed(() => props.card.faceDown ? sleeveOf(props.card.owner) : undefined)
// Fblthp, hiding on the back of a card just flipped face down (unlock ARE YOU LOST TOO?): the
// table page sends the click; the first one gets him.
const clickFblthp = inject(FBLTHP_CLICK, undefined)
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

// The counters on a battlefield card you can move are clicked to change them: left +1, right −1.
// Power/toughness counters run through zero: on +1/+1 a right-click adds a −1/−1, which cancels
// one, and below zero they become −1/−1 counters (and the other way round). A counter that
// reaches 0 keeps a "0" chip while the pointer stays on the counters, so you can click on past it.
const PT_NAMES = ['+1/+1', '-1/-1']
const countable = computed(() => props.movable && props.card.zone === 'battlefield')
const ghost = ref<{ name: string, index: number }>()
const shownCounters = computed(() => {
  const list = [...(props.card.counters ?? [])]
  const zero = ghost.value
  const pt = zero && PT_NAMES.includes(zero.name)
  if (zero && !list.some(entry => pt ? PT_NAMES.includes(entry.name) : entry.name.toLowerCase() === zero.name.toLowerCase())) {
    list.splice(Math.min(zero.index, list.length), 0, { name: zero.name, value: 0 })
  }
  return list
})
// On a planeswalker (the face showing), its loyalty counter is the loyalty shield in the card's
// lower right corner, over the printed one, rather than a chip.
const LOYALTY = /^loyal(ty)?$/i
const walker = computed(() => {
  const faces = props.card.typeLine?.split(' // ') ?? []
  return !props.card.faceDown && /\bPlaneswalker\b/.test(faces[props.card.transformed ? 1 : 0] ?? '')
})
const loyaltyCounter = computed(() => walker.value ? shownCounters.value.find(entry => LOYALTY.test(entry.name)) : undefined)
const chipCounters = computed(() => shownCounters.value.filter(entry => entry !== loyaltyCounter.value))
const counterLabel = (counter: { name: string, value: number }) => counter.value === 0 && PT_NAMES.includes(counter.name) ? '0/0' : formatCounter(counter)
const counterTitle = (counter: { name: string }) => PT_NAMES.includes(counter.name)
  ? 'Click: +1/+1 · right-click: −1/−1'
  : `Click: one more ${counter.name} counter · right-click: one fewer`
function bumpCounter(event: MouseEvent, counter: { name: string, value: number }, index: number, up: boolean) {
  if (!countable.value) return
  event.preventDefault()
  event.stopPropagation()
  if (PT_NAMES.includes(counter.name)) {
    const net = counter.name === '+1/+1' ? counter.value : -counter.value
    ghost.value = net + (up ? 1 : -1) === 0 ? { name: '+1/+1', index } : undefined
    emit('counter', up ? '+1/+1' : '-1/-1', 1)
    return
  }
  const next = counter.value + (up ? 1 : -1)
  if (next < 0) return
  ghost.value = next === 0 ? { name: counter.name, index } : undefined
  emit('counter', counter.name, up ? 1 : -1)
}
// Pressing a counter neither starts a hold on the card nor reaches its menu.
function holdCounter(event: PointerEvent) {
  if (countable.value) event.stopPropagation()
}

// A note shows on the card, up to three lines; only one cut short there gets the whole text as
// its tooltip, worked out as the pointer comes onto it (the card's size can change at any time).
function noteTitle(event: PointerEvent) {
  const element = event.currentTarget as HTMLElement
  element.title = element.scrollHeight > element.clientHeight + 1 ? props.card.note ?? '' : ''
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
      'table-card--pt': Boolean(card.pt),
      'table-card--loyalty': Boolean(loyaltyCounter),
    }"
    :draggable="movable"
    :aria-label="card.faceDown ? (card.name ? `Face down, ${card.name}` : 'Face-down card') : card.name"
    @pointermove="tiltFoil"
    @pointerleave="untiltFoil"
    @pointerdown="untiltFoil"
    @pointercancel="untiltFoil"
  >
    <template v-if="card.faceDown">
      <GamesPlaySleeve :sleeve="sleeve" />
      <span
        v-if="card.fblthp" class="table-card__fblthp" role="button" title="Are you lost too?"
        @pointerdown.stop @mousedown.stop @dragstart.prevent @click.stop="clickFblthp?.(card.id)"
      ><img :src="fblthpImage" alt="Fblthp" draggable="false"></span>
    </template>
    <span v-else-if="face" class="table-card__face">
      <img class="table-card__art" :src="face" alt="" draggable="false">
      <UIFoilSheen v-if="card.foil" class="table-card__sheen" />
      <span v-if="card.copy" class="table-card__copy">copy</span>
    </span>
    <span v-else class="table-card__plate">
      <strong>{{ card.name }}</strong>
      <small v-if="card.note">{{ card.note }}</small>
    </span>
    <span v-if="card.faceDown && card.name" class="table-card__peek">{{ card.name }}</span>
    <span v-if="card.commander" class="table-card__commander" title="Commander" />
    <span v-if="card.commander && card.casts" class="table-card__tax" :title="`Commander tax: ${card.casts * 2} more mana`">+{{ card.casts * 2 }}</span>
    <span v-if="card.pt" class="table-card__pt" :title="`Base power and toughness set to ${card.pt.power}/${card.pt.toughness}`">{{ card.pt.power }}/{{ card.pt.toughness }}</span>
    <span v-if="card.note && (face || card.faceDown)" class="table-card__note" @pointerenter="noteTitle">{{ card.note }}</span>
    <span
      v-if="loyaltyCounter" class="table-card__loyalty" :class="{ 'table-card__loyalty--live': countable, 'table-card__loyalty--zero': !loyaltyCounter.value }"
      :role="countable ? 'button' : undefined" :title="countable ? `Loyalty ${loyaltyCounter.value} · click: +1 · right-click: −1` : `Loyalty ${loyaltyCounter.value}`"
      @click="bumpCounter($event, loyaltyCounter, shownCounters.indexOf(loyaltyCounter), true)"
      @contextmenu="bumpCounter($event, loyaltyCounter, shownCounters.indexOf(loyaltyCounter), false)"
      @pointerdown="holdCounter" @pointerleave="ghost = undefined"
    ><span>{{ loyaltyCounter.value }}</span></span>
    <span v-if="chipCounters.length" class="table-card__counters" :class="{ 'table-card__counters--live': countable }" @pointerleave="ghost = undefined">
      <span
        v-for="counter in chipCounters" :key="counter.name"
        :class="{
          'table-card__pt--up': counter.name === '+1/+1' && counter.value,
          'table-card__pt--down': counter.name === '-1/-1' && counter.value,
          'table-card__counter--zero': !counter.value,
        }"
        :role="countable ? 'button' : undefined" :title="countable ? counterTitle(counter) : undefined"
        @click="bumpCounter($event, counter, shownCounters.indexOf(counter), true)" @contextmenu="bumpCounter($event, counter, shownCounters.indexOf(counter), false)"
        @pointerdown="holdCounter"
      >{{ counterLabel(counter) }}</span>
    </span>
    <span v-if="tokenButtons.length" class="table-card__tokens">
      <span
        v-for="token in tokenButtons" :key="token.id" role="button" tabindex="0" class="table-card__token"
        :title="`Create a ${token.name} token`" :aria-label="`Create a ${token.name} token`"
        @click.stop="emit('token', token)" @keydown.enter.stop.prevent="emit('token', token)"
        @contextmenu.stop.prevent @pointerdown.stop
      >+</span>
    </span>
    <span
      v-if="transformButton" role="button" tabindex="0" class="table-card__transform"
      :title="card.transformed ? 'Transform it back to its front face (Shift+F)' : 'Transform it to its back face (Shift+F)'"
      aria-label="Transform"
      @click.stop="emit('transform')" @keydown.enter.stop.prevent="emit('transform')"
      @contextmenu.stop.prevent @pointerdown.stop
    ><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M13.5 6.5A5.5 5.5 0 0 0 3.2 4.6M2.5 9.5a5.5 5.5 0 0 0 10.3 1.9" /><path d="M2.6 1.8v3.2h3.2M13.4 14.2v-3.2h-3.2" /></svg></span>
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
  // Not clipped: the art, sleeve and plate clip themselves, and the counter chips hang over the
  // card's edge.
  overflow: visible;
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

  &--tapped { transform: rotate(90deg); }
  &--tapped-left { transform: rotate(-90deg); }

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

// A copied card says so across its art, in plain white letters; the shadow only keeps them
// readable on pale art.
.table-card__copy {
  position: absolute;
  top: 30%;
  left: 0;
  right: 0;
  transform: translateY(-50%);
  color: #fff;
  font-family: $font-family-ui;
  font-size: max(9px, calc(var(--w) * 0.17));
  font-weight: $font-weight-bold;
  line-height: 1;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  text-align: center;
  text-shadow: 0 1px 2px rgba(0, 0, 0, 0.9), 0 0 6px rgba(0, 0, 0, 0.6);
  pointer-events: none;
}

// Your own face-down cards show their name on a strip across the back.
// Fblthp peeking out of the card's back: he sits over the sleeve, and is clickable.
.table-card__fblthp {
  position: absolute;
  inset: 12% 8%;
  z-index: 3;
  display: grid;
  place-items: center;
  cursor: pointer;
  animation: fblthp-peek 1.6s ease-in-out infinite alternate;

  img {
    width: 100%;
    height: 100%;
    object-fit: contain;
    filter: drop-shadow(0 2px 6px rgba(0, 0, 0, 0.8));
    pointer-events: none;
  }
}

@keyframes fblthp-peek {
  from { transform: translateY(2%) rotate(-3deg); }
  to { transform: translateY(-2%) rotate(3deg); }
}

@media (prefers-reduced-motion: reduce) {
  .table-card__fblthp { animation: none; }
}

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

// On a turned card the commander diamond and tax stay in its name corner, lower right as you see it.
.table-card--turned .table-card__commander {
  top: auto;
  left: auto;
  bottom: calc(var(--w) * 0.06);
  right: calc(var(--w) * 0.06);
}

.table-card--turned .table-card__tax {
  top: auto;
  left: auto;
  bottom: calc(var(--w) * 0.03);
  right: calc(var(--w) * 0.22);
  transform: rotate(180deg);
}

// The rest turn the same way: "copy" low on the art, the note mid-card, a face-down card's name
// strip high, Fblthp upside down, and the token buttons on the left edge.
.table-card--turned .table-card__copy {
  top: 70%;
  transform: translateY(-50%) rotate(180deg);
}

.table-card--turned .table-card__note { transform: translateY(-50%) rotate(180deg); }

.table-card--turned .table-card__peek {
  inset: 18% 0 auto 0;
  transform: rotate(180deg);
}

.table-card--turned .table-card__fblthp img { transform: rotate(180deg); }

.table-card--turned .table-card__tokens {
  right: auto;
  left: 2px;
}

// The note across the middle of the art, three lines at most, then "…".
.table-card__note {
  position: absolute;
  top: 50%;
  left: 7%;
  right: 7%;
  display: -webkit-box;
  padding: calc(var(--w) * 0.03) calc(var(--w) * 0.05);
  overflow: hidden;
  transform: translateY(-50%);
  border: 1px solid rgba($color-accent, 0.55);
  border-radius: calc(var(--w) * 0.03);
  background: rgba(6, 5, 5, 0.86);
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.7);
  color: $color-accent-light;
  font-family: $font-family-ui;
  font-size: max(8px, calc(var(--w) * 0.1));
  font-weight: $font-weight-semibold;
  line-height: 1.25;
  text-align: center;
  overflow-wrap: anywhere;
  white-space: pre-line;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
  line-clamp: 3;
}

// Power/toughness counters are chips raised off the card: lit top edge, a darker ledge under it
// and a drop shadow. +1/+1 is gold with black numbers.
.table-card__counters .table-card__pt--up {
  position: relative;
  background: linear-gradient(180deg, #fff09a 0%, #f7cf2a 45%, #dca906 100%);
  border-color: #6e5000;
  border-radius: 2px;
  color: #0b0a08;
  font-weight: $font-weight-bold;
  text-shadow: 0 1px 0 rgba(255, 255, 255, 0.45);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.75),
    inset 0 -1px 0 rgba(120, 80, 0, 0.55),
    0 2px 0 #6e5000,
    0 4px 7px rgba(0, 0, 0, 0.8);
  transform: translateY(-1px);
}

// -1/-1 is purple with white numbers.
.table-card__counters .table-card__pt--down {
  position: relative;
  background: linear-gradient(180deg, #a070d8 0%, #6b34a8 45%, #4a1f7c 100%);
  border-color: #230b3f;
  border-radius: 2px;
  color: #fff;
  font-weight: $font-weight-bold;
  text-shadow: 0 -1px 0 rgba(20, 5, 40, 0.6);
  box-shadow:
    inset 0 1px 0 rgba(235, 215, 255, 0.6),
    inset 0 -1px 0 rgba(25, 5, 50, 0.6),
    0 2px 0 #230b3f,
    0 4px 7px rgba(0, 0, 0, 0.8);
  transform: translateY(-1px);
}

// Base power and toughness set at the table, over the printed box in the card's lower right
// corner: a pale stone plate with a dark rim, as on the card frame. On a card turned towards its
// owner across the table, that box is in the upper left, and the numbers are upside down with it.
.table-card__pt {
  position: absolute;
  right: 5%;
  bottom: 3.4%;
  min-width: 18%;
  padding: 0 calc(var(--w) * 0.035);
  border: max(1px, calc(var(--w) * 0.012)) solid #1b1712;
  border-radius: calc(var(--w) * 0.04) / calc(var(--w) * 0.06);
  background: linear-gradient(180deg, #f3eee4 0%, #d9d2c5 55%, #b8b0a2 100%);
  box-shadow:
    0 0 0 max(1px, calc(var(--w) * 0.008)) rgba(236, 226, 205, 0.55),
    0 1px 3px rgba(0, 0, 0, 0.75),
    inset 0 1px 0 rgba(255, 255, 255, 0.85);
  color: #111;
  font-family: $font-family-ui;
  font-size: max(8px, calc(var(--w) * 0.105));
  font-weight: $font-weight-bold;
  line-height: 1.2;
  text-align: center;
  white-space: nowrap;
}

.table-card--turned .table-card__pt {
  top: 3.4%;
  right: auto;
  bottom: auto;
  left: 5%;
  transform: rotate(180deg);
}

// Counters keep clear of the box and the loyalty shield.
.table-card:is(.table-card--pt, .table-card--loyalty):not(.table-card--turned) .table-card__counters { right: 26%; }
.table-card:is(.table-card--pt, .table-card--loyalty).table-card--turned .table-card__counters { left: 26%; }

// A planeswalker's loyalty, as on the card: a dark shield with a pale rim and the number in
// white, over the printed one in the lower right corner (upper left on a turned card).
.table-card__loyalty {
  --shield: polygon(0 10%, 50% 0, 100% 10%, 100% 70%, 50% 100%, 0 70%);
  position: absolute;
  right: 4.5%;
  bottom: 2.2%;
  display: grid;
  width: calc(var(--w) * 0.19);
  height: calc(var(--w) * 0.2);
  padding: max(1px, calc(var(--w) * 0.014));
  background: linear-gradient(180deg, #f2efe8, #a8a196);
  clip-path: var(--shield);
  filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.8));

  > span {
    display: grid;
    place-items: center;
    padding-bottom: 12%;
    background: linear-gradient(180deg, #2b2824, #0b0a09);
    clip-path: var(--shield);
    color: #fff;
    font-family: $font-family-ui;
    font-size: max(8px, calc(var(--w) * 0.11));
    font-weight: $font-weight-bold;
    line-height: 1;
    font-variant-numeric: tabular-nums;
  }

  &--live {
    cursor: var(--cursor-pointer, pointer);

    &:hover { background: linear-gradient(180deg, $color-accent-light, $color-accent); }
  }

  &--zero > span { color: $color-text-muted; }

  .table-card--turned & {
    top: 2.2%;
    right: auto;
    bottom: auto;
    left: 4.5%;
    transform: rotate(180deg);
  }
}

// Down to nothing, kept while the pointer is on the counters.
.table-card__counters .table-card__counter--zero {
  border-style: dashed;
  background: rgba(10, 9, 8, 0.9);
  color: $color-text-muted;
}

// Your own: each counter is a button, lit under the pointer.
.table-card__counters--live > span {
  cursor: var(--cursor-pointer, pointer);
  transition: border-color $transition-fast, filter $transition-fast;

  &:hover {
    border-color: $color-accent-light;
    filter: brightness(1.25);
  }
}

// The transform button sits in the top left corner (below a commander's diamond), shown while the
// card is hovered or focused; on a turned card, in the same corner of the card as it faces its owner.
.table-card__transform {
  position: absolute;
  top: 2px;
  left: 2px;
  display: grid;
  place-items: center;
  width: max(16px, calc(var(--w) * 0.2));
  height: max(16px, calc(var(--w) * 0.2));
  border: 1px solid rgba($color-accent, 0.8);
  border-radius: 999px;
  background: rgba(10, 9, 8, 0.92);
  color: $color-accent-light;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.8), 0 0 8px -2px rgba($color-accent, 0.6);
  cursor: var(--cursor-pointer, pointer);
  opacity: 0;
  pointer-events: none;
  transition: opacity $transition-fast;

  svg {
    width: 68%;
    height: 68%;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.8;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .table-card:is(:hover, :focus-within) & {
    opacity: 1;
    pointer-events: auto;
  }

  &:hover,
  &:focus-visible {
    outline: none;
    background: $color-accent;
    color: #120f0b;
  }

  .table-card--commander & { top: max(18px, calc(var(--w) * 0.22)); }

  .table-card--turned & {
    top: auto;
    left: auto;
    bottom: 2px;
    right: 2px;
    transform: rotate(180deg);
  }

  .table-card--turned.table-card--commander & { bottom: max(18px, calc(var(--w) * 0.22)); }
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

// The chips hang over the card's lower edge, a little over a third of them below it.
.table-card__counters {
  --chip-drop: calc(max(8px, var(--w) * 0.11) * -0.55);
  position: absolute;
  inset: auto 2px var(--chip-drop);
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

// On a turned card the counters sit on its lower end (the top edge as you see it), upside down
// with the face.
.table-card--turned .table-card__counters {
  inset: var(--chip-drop) 2px auto;
  transform: rotate(180deg);
}

// The counters are turned upside down there, so the chips' light and ledge are flipped back to
// keep them lit from above and raised towards the viewer.
.table-card--turned .table-card__counters .table-card__pt--up {
  background: linear-gradient(0deg, #fff09a 0%, #f7cf2a 45%, #dca906 100%);
  text-shadow: 0 -1px 0 rgba(255, 255, 255, 0.45);
  box-shadow:
    inset 0 -1px 0 rgba(255, 255, 255, 0.75),
    inset 0 1px 0 rgba(120, 80, 0, 0.55),
    0 -2px 0 #6e5000,
    0 -4px 7px rgba(0, 0, 0, 0.8);
  transform: translateY(1px);
}

.table-card--turned .table-card__counters .table-card__pt--down {
  background: linear-gradient(0deg, #a070d8 0%, #6b34a8 45%, #4a1f7c 100%);
  text-shadow: 0 1px 0 rgba(20, 5, 40, 0.6);
  box-shadow:
    inset 0 -1px 0 rgba(235, 215, 255, 0.6),
    inset 0 1px 0 rgba(25, 5, 50, 0.6),
    0 -2px 0 #230b3f,
    0 -4px 7px rgba(0, 0, 0, 0.8);
  transform: translateY(1px);
}
</style>
