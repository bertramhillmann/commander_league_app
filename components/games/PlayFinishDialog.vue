<script setup lang="ts">
import { MIN_RECORDED_PLAYERS, type PlayPlacement, type TableCard, type TablePlayer } from '~/utils/play'

const { displayName } = usePlayerNames()

const props = defineProps<{
  players: TablePlayer[]
  cards: TableCard[]
  connected: boolean
  recording: boolean
  message: string
  // Admins alone may end a game without a result.
  canDiscard: boolean
  // Other players at the table confirm the result before it is recorded.
  needsConfirm: boolean
}>()
const emit = defineEmits<{ cancel: [], submit: [placements: PlayPlacement[], comment: string], discard: [] }>()

// A two-player game ends like any other, but the game history never records it.
const recorded = computed(() => props.players.length >= MIN_RECORDED_PLAYERS)

// What the finisher writes about the game; saved with it, so only a recorded game has one.
const comment = ref('')
const { toStoredComment } = useGameComments()
const playerNames = computed(() => props.players.map(player => player.name))
const commanderNames = computed(() => props.players.flatMap(player => player.commanders.map(commander => commander.name)))

// Shown only while open: the table behind stays put.
useScrollLock(true)

// Closes the table for everyone and writes nothing to the game history.
const { askConfirm } = useConfirmDialog()
async function discard() {
  const confirmed = await askConfirm({
    title: 'End this game without a result?',
    message: 'The table closes for everyone and nothing is saved to the game history.',
    confirmLabel: 'End game',
  })
  if (confirmed) emit('discard')
}

const places = ref<Record<string, number | ''>>(Object.fromEntries(props.players.map(player => [player.key, ''])))
// Victim key → the key of the player who eliminated them.
const kills = ref<Record<string, string>>({})
const killCount = (key: string) => Object.values(kills.value).filter(killer => killer === key).length
const nameOf = (key: string) => displayName(props.players.find(player => player.key === key)?.name ?? '')

// Each player's commander faces: the art saved with the seat, else a visible copy of the card.
const faces = computed(() => props.players.map(player => ({
  player,
  commanders: player.commanders.map(commander => ({
    ...commander,
    image: commander.image ?? props.cards.find(card => card.commander && card.owner === player.key && card.name === commander.name)?.image,
  })),
})))

// ── Elimination lines ───────────────────────────────────────────────────────

const stage = ref<HTMLElement>()
const boxes = ref<Record<string, { x: number, y: number, w: number, h: number }>>({})
const drag = ref<{ from: string, x: number, y: number, pointer: number }>()

function measure() {
  const root = stage.value
  if (!root) return
  const origin = root.getBoundingClientRect()
  const next: typeof boxes.value = {}
  for (const element of root.querySelectorAll<HTMLElement>('[data-player]')) {
    const rect = element.getBoundingClientRect()
    next[element.dataset.player!] = {
      x: rect.left - origin.left + rect.width / 2,
      y: rect.top - origin.top + rect.height / 2,
      w: rect.width / 2,
      h: rect.height / 2,
    }
  }
  boxes.value = next
}

let observer: ResizeObserver | undefined
onMounted(() => {
  observer = new ResizeObserver(measure)
  if (stage.value) observer.observe(stage.value)
  measure()
})
onBeforeUnmount(() => observer?.disconnect())

// How far along the ray from a card's centre its edge lies, padded a little.
function edge(box: { w: number, h: number }, dx: number, dy: number, pad = 6) {
  const scale = Math.min(dx ? (box.w + pad) / Math.abs(dx) : Infinity, dy ? (box.h + pad) / Math.abs(dy) : Infinity)
  return Number.isFinite(scale) ? scale : 0
}

// A gentle curve, bowed to one side, so A→B and B→A never sit on top of each other.
function curve(from: { x: number, y: number, w: number, h: number }, to: { x: number, y: number, w?: number, h?: number }) {
  const dx = to.x - from.x
  const dy = to.y - from.y
  const length = Math.hypot(dx, dy) || 1
  const start = edge(from, dx, dy)
  const end = to.w === undefined ? 0 : edge({ w: to.w, h: to.h! }, dx, dy, 10)
  if (start + end >= 0.92) return ''
  const sx = from.x + dx * start
  const sy = from.y + dy * start
  const ex = to.x - dx * end
  const ey = to.y - dy * end
  const bow = Math.min(60, length * 0.18)
  const cx = (sx + ex) / 2 - (dy / length) * bow
  const cy = (sy + ey) / 2 + (dx / length) * bow
  return `M ${sx.toFixed(1)} ${sy.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}`
}

const lines = computed(() => Object.entries(kills.value).flatMap(([victim, killer]) => {
  const from = boxes.value[killer]
  const to = boxes.value[victim]
  const path = from && to ? curve(from, to) : ''
  return path ? [{ victim, killer, path }] : []
}))

const draft = computed(() => {
  const current = drag.value
  const from = current && boxes.value[current.from]
  return current && from ? curve(from, current) : ''
})

function point(event: PointerEvent) {
  const origin = stage.value!.getBoundingClientRect()
  return { x: event.clientX - origin.left, y: event.clientY - origin.top }
}

function startLine(key: string, event: PointerEvent) {
  if (props.recording || event.button !== 0 || !stage.value) return
  event.preventDefault()
  measure()
  stage.value.setPointerCapture(event.pointerId)
  drag.value = { from: key, pointer: event.pointerId, ...point(event) }
}

function moveLine(event: PointerEvent) {
  if (drag.value?.pointer !== event.pointerId) return
  Object.assign(drag.value, point(event))
}

function endLine(event: PointerEvent) {
  const current = drag.value
  if (current?.pointer !== event.pointerId) return
  drag.value = undefined
  const target = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('[data-player]')?.dataset.player
  if (target && target !== current.from) kills.value = { ...kills.value, [target]: current.from }
}

function setKiller(victim: string, killer: string) {
  const next = { ...kills.value }
  if (killer) next[victim] = killer
  else delete next[victim]
  kills.value = next
}

function submit() {
  emit('submit', props.players.map(player => ({
    key: player.key,
    placement: Number(places.value[player.key]),
    eliminations: null,
    eliminatedBy: kills.value[player.key] ?? null,
  })), recorded.value ? toStoredComment(comment.value, playerNames.value) : '')
}

const form = ref<HTMLFormElement>()
onMounted(() => form.value?.querySelector<HTMLInputElement>('input')?.focus())
</script>

<template>
  <div class="finish" @click.stop @keydown.esc.stop="!recording && emit('cancel')">
    <form
      ref="form" class="finish__panel" role="dialog" aria-modal="true" aria-labelledby="finish-game-title"
      @submit.prevent="submit"
    >
      <header class="finish__head">
        <div>
          <p class="finish__eyebrow">{{ recorded ? 'Record result' : 'Not recorded' }}</p>
          <h2 id="finish-game-title">Finish game</h2>
        </div>
        <button type="button" class="finish__cancel" :disabled="recording" @click="emit('cancel')">Cancel</button>
      </header>
      <p class="finish__note">
        <template v-if="!recorded">Games with two players are not recorded in the game history. </template>
        Enter final places. Tied players share a place.
        <strong>Drag from one commander to another</strong> to record who eliminated whom. Click a line to remove it.
      </p>

      <div
        ref="stage" class="finish__stage" :class="{ 'finish__stage--drawing': drag }"
        @pointermove="moveLine" @pointerup="endLine" @pointercancel="drag = undefined"
      >
        <svg class="finish__lines" aria-hidden="true">
          <defs>
            <marker id="finish-arrow" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M 0 0 L 10 5 L 0 10 z" class="finish__arrowhead" />
            </marker>
          </defs>
          <g v-for="line in lines" :key="line.victim" class="finish__line" @click="!recording && setKiller(line.victim, '')">
            <title>{{ nameOf(line.killer) }} eliminated {{ nameOf(line.victim) }}. Click to remove.</title>
            <path :d="line.path" class="finish__line-hit" />
            <path :d="line.path" class="finish__line-glow" />
            <path :d="line.path" class="finish__line-stroke" marker-end="url(#finish-arrow)" />
          </g>
          <path v-if="draft" :d="draft" class="finish__line-stroke finish__line-stroke--draft" marker-end="url(#finish-arrow)" />
        </svg>

        <div v-for="{ player, commanders } in faces" :key="player.key" class="finish__seat" :class="{ 'finish__seat--out': kills[player.key] }">
          <button
            type="button" class="finish__card" :data-player="player.key"
            :class="{ 'finish__card--source': drag?.from === player.key, 'finish__card--partner': commanders.length > 1 }"
            :aria-label="`${displayName(player.name)}: drag to the player they eliminated`" :disabled="recording"
            @pointerdown="startLine(player.key, $event)"
          >
            <span v-for="(commander, index) in commanders" :key="commander.id" class="finish__face" :style="{ '--i': index }">
              <img v-if="commander.image" :src="commander.image" :alt="commander.name" draggable="false">
              <span v-else class="finish__plate">{{ commander.name }}</span>
            </span>
            <span class="finish__label">{{ displayName(player.name) }}</span>
            <span v-if="killCount(player.key)" class="finish__kills" :title="`${killCount(player.key)} elimination(s)`">
              ☠ {{ killCount(player.key) }}
            </span>
            <span v-if="kills[player.key]" class="finish__fallen">Out</span>
          </button>

          <label class="finish__place">
            <span>Place</span>
            <input v-model.number="places[player.key]" :disabled="recording" type="number" min="1" :max="players.length" required>
          </label>
          <label class="finish__by">
            <span>Eliminated by</span>
            <select :value="kills[player.key] ?? ''" :disabled="recording" @change="setKiller(player.key, ($event.target as HTMLSelectElement).value)">
              <option value="">Nobody</option>
              <option v-for="other in players.filter(entry => entry.key !== player.key)" :key="other.key" :value="other.key">{{ displayName(other.name) }}</option>
            </select>
          </label>
        </div>
      </div>

      <GamesGameCommentField
        v-if="recorded" v-model="comment" class="finish__comment"
        :players="playerNames" :cards="commanderNames" :disabled="recording"
      />

      <p v-if="message" class="finish__error" role="alert">{{ message }}</p>
      <button type="submit" class="finish__submit" :disabled="!connected || recording">
        {{ recording ? 'Sending result…' : needsConfirm ? 'Ask the table to confirm' : recorded ? 'Record result and finish' : 'Finish game' }}
      </button>
      <p v-if="needsConfirm" class="finish__note finish__note--center">
        The game {{ recorded ? 'is recorded' : 'ends' }} once every player still at the table confirms these places.
      </p>
      <button v-if="canDiscard && recorded" type="button" class="finish__discard" :disabled="!connected || recording" @click="discard">
        End without recording
      </button>
    </form>
  </div>
</template>

<style lang="scss" scoped>
$card-radius: unquote("4.5% / 3.2%");

.finish {
  position: fixed;
  inset: 0;
  z-index: 60;
  display: grid;
  place-items: center;
  padding: 1rem;
  background: radial-gradient(ellipse at center, rgba(6, 5, 4, 0.7), rgba(2, 2, 2, 0.9));
}

.finish__panel {
  display: grid;
  gap: $spacing-3;
  width: min(100%, 64rem);
  max-height: calc(100vh - 2rem);
  padding: $spacing-4 $spacing-6;
  overflow: auto;
  background: rgba(10, 9, 8, 0.7);
  border: 1px solid rgba($color-accent, 0.35);
  box-shadow: 0 2rem 5rem rgba(0, 0, 0, 0.7), inset 0 0 0 4px rgba(10, 9, 8, 0.6), inset 0 0 0 5px rgba($color-accent, 0.12);
  backdrop-filter: blur(16px) saturate(1.1);
}

.finish__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: $spacing-3;

  h2 {
    font-size: $font-size-xl;
    letter-spacing: 0.12em;
  }
}

.finish__eyebrow {
  @include ui-label(0.62rem);
  color: $color-text-muted;
  letter-spacing: 0.18em;
}

.finish__note {
  color: $color-text-muted;
  font-size: $font-size-sm;
  line-height: 1.5;

  strong { color: $color-accent-light; font-weight: $font-weight-semibold; }

  &--center { text-align: center; }
}

// ── Stage: the commanders in front, the lines drawn over and between them ───

.finish__stage {
  position: relative;
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: $spacing-6 clamp(1.5rem, 4vw, 3.5rem);
  padding: $spacing-4 $spacing-2 $spacing-2;
  user-select: none;

  &--drawing { cursor: crosshair; }
}

.finish__lines {
  position: absolute;
  inset: 0;
  z-index: 3;
  width: 100%;
  height: 100%;
  overflow: visible;
  pointer-events: none;
}

.finish__arrowhead { fill: #d0473b; }

.finish__line {
  pointer-events: auto;
  cursor: var(--cursor-pointer, pointer);

  &:hover .finish__line-stroke { stroke: $color-primary-light; stroke-dasharray: 6 5; }

  // While a new line is drawn, the old ones never stand between the pointer and a card.
  .finish__stage--drawing & { pointer-events: none; }
}

.finish__line-hit {
  fill: none;
  stroke: transparent;
  stroke-width: 16;
}

.finish__line-glow {
  fill: none;
  stroke: rgba(#d0473b, 0.35);
  stroke-width: 7;
  stroke-linecap: round;
  filter: blur(3px);
}

.finish__line-stroke {
  fill: none;
  stroke: #e2694f;
  stroke-width: 2.5;
  stroke-linecap: round;

  &--draft {
    stroke: $color-accent-light;
    stroke-dasharray: 7 6;
    animation: finish-march 0.6s linear infinite;
  }
}

.finish__seat {
  display: grid;
  justify-items: center;
  gap: $spacing-2;
  width: clamp(8rem, 13vw, 11rem);
  transition: opacity $transition-base;
}

// The commander card, styled like a picked commander in the cardpool.
.finish__card {
  position: relative;
  z-index: 2;
  display: block;
  width: 100%;
  aspect-ratio: 63 / 88;
  padding: 0;
  border: 0;
  background: none;
  cursor: grab;
  touch-action: none;
  transition: transform $transition-fast;

  &:hover:not(:disabled) { transform: translateY(-3px); }
  &:disabled { cursor: var(--cursor-disabled, not-allowed); }

  &--source {
    cursor: grabbing;
    transform: translateY(-3px) scale(1.03);
  }
}

.finish__face {
  position: absolute;
  inset: 0;
  overflow: hidden;
  border-radius: $card-radius;
  background: $color-bg-elevated;
  outline: 2px solid color-mix(in srgb, #{$color-accent} 80%, transparent);
  outline-offset: 2px;
  box-shadow: 0 14px 28px -10px rgba(0, 0, 0, 0.95);
  transition: outline-color $transition-fast, box-shadow $transition-fast, filter $transition-base;

  img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
    pointer-events: none;
  }

  // Partner commanders fan out behind the first.
  .finish__card--partner & {
    transform: translate(calc(var(--i) * 12%), calc(var(--i) * -6%)) rotate(calc(var(--i) * 5deg));
    z-index: calc(2 - var(--i));
  }
}

.finish__card:hover:not(:disabled) .finish__face,
.finish__card--source .finish__face,
.finish__stage--drawing .finish__card:hover .finish__face {
  outline-color: $color-accent-light;
  box-shadow: 0 0 24px -4px rgba($color-accent, 0.6), 0 14px 28px -10px rgba(0, 0, 0, 0.95);
}

.finish__stage--drawing .finish__card:not(.finish__card--source):hover .finish__face {
  outline-color: $color-primary-light;
  box-shadow: 0 0 26px -2px rgba($color-primary-light, 0.7), 0 14px 28px -10px rgba(0, 0, 0, 0.95);
}

.finish__seat--out .finish__face { filter: grayscale(0.75) brightness(0.7); }

.finish__plate {
  display: flex;
  align-items: flex-end;
  height: 100%;
  padding: $spacing-3;
  background: radial-gradient(ellipse at 50% 30%, rgba($color-accent, 0.14), transparent 70%), #13110f;
  color: $color-text;
  font-family: $font-family-ui;
  font-weight: $font-weight-semibold;
  text-align: left;
}

.finish__label,
.finish__kills,
.finish__fallen {
  position: absolute;
  z-index: 3;
  padding: 1px 6px;
  background: rgba(3, 3, 3, 0.85);
  font-family: $font-family-ui;
  font-size: 0.7rem;
  font-weight: $font-weight-bold;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.finish__label {
  top: 6px;
  left: 6px;
  max-width: calc(100% - 20px);
  overflow: hidden;
  color: $color-accent;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.finish__kills {
  right: 6px;
  bottom: 6px;
  border: 1px solid rgba($color-primary-light, 0.5);
  color: $color-primary-light;
}

.finish__fallen {
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%) rotate(-12deg);
  padding: 3px 12px;
  border: 1px solid rgba($color-primary-light, 0.7);
  color: $color-primary-light;
  font-size: 0.85rem;
  letter-spacing: 0.24em;
}

.finish__place,
.finish__by {
  display: grid;
  gap: 3px;
  width: 100%;

  span {
    @include ui-label(0.56rem);
    color: $color-text-muted;
  }

  input,
  select {
    width: 100%;
    min-width: 0;
    padding: 4px 8px;
    border: 1px solid rgba($color-accent, 0.22);
    border-radius: $border-radius-md;
    background: $color-bg-sunken;
    color: $color-text;
    font: inherit;
    font-size: $font-size-sm;

    &:focus {
      outline: none;
      border-color: $color-accent;
    }
  }
}

.finish__place input {
  font-family: $font-family-ui;
  font-size: 1.1rem;
  font-weight: $font-weight-bold;
  text-align: center;
}

.finish__comment {
  justify-self: center;
  max-width: 40rem;
}

.finish__error {
  padding: $spacing-2 $spacing-3;
  border: 1px solid rgba($color-danger, 0.35);
  background: rgba($color-danger, 0.1);
  color: $color-primary-light;
  font-size: $font-size-sm;
}

.finish__cancel {
  padding: 4px 12px;
  border: 1px solid rgba($color-accent, 0.28);
  border-radius: $border-radius-md;
  background: linear-gradient(180deg, #17140f, #0b0a08);
  color: $color-text;
  @include ui-label(0.64rem);
  cursor: var(--cursor-pointer, pointer);

  &:hover:not(:disabled) { border-color: $color-accent; color: $color-accent-light; }
  &:disabled { opacity: 0.4; cursor: var(--cursor-disabled, not-allowed); }
}

.finish__submit {
  justify-self: center;
  min-width: min(100%, 22rem);
  min-height: 40px;
  @include button-major(0.74rem, 0.16em);

  &:disabled { opacity: 0.45; cursor: var(--cursor-disabled, not-allowed); }
}

.finish__discard {
  justify-self: center;
  padding: 4px 12px;
  border: 1px solid rgba($color-danger, 0.4);
  border-radius: $border-radius-md;
  background: transparent;
  color: $color-danger;
  @include ui-label(0.62rem);
  cursor: var(--cursor-pointer, pointer);

  &:hover:not(:disabled) { background: rgba($color-danger, 0.12); border-color: $color-danger; color: $color-primary-light; }
  &:disabled { opacity: 0.4; cursor: var(--cursor-disabled, not-allowed); }
}

@keyframes finish-march {
  to { stroke-dashoffset: -13; }
}

@media (prefers-reduced-motion: reduce) {
  .finish__line-stroke--draft { animation: none; }
}
</style>
