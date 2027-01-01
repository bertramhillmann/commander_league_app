<script setup lang="ts">
import { AIMED_EMOTES, TABLE_EMOTES, emoteInfo } from '~/utils/play'
import type { AimedEmoteId, CursorSpot, EmoteId, TableEmote, TablePlayer } from '~/utils/play'
import { PLAYER_COLORS, locateSpot } from '~/utils/playSpot'
import splatImage from '~/assets/img/emotes/splat.svg'

const { displayName } = usePlayerNames()

// Quick reactions other players send, drawn over the table: bubbles in the inner corner of
// their seats, things thrown from one seat to another, pings on the table, and cheers from the
// spectators.
const props = defineProps<{
  players: TablePlayer[]
  you: string
  viewport?: HTMLElement
}>()

// How long each kind of emote stays, in ms, fading out during the last FADE of it.
const BUBBLE = 3500
const THINK = 6000
const WAIT = 5000
const LANDED = 3000
const FLIGHT = 900
const PING = 2500
const FLOAT = 3000
const SPLAT = 4500
const FADE = 400
// How wide the diamond of an emote is, in px: the loud "wait" is bigger.
const GEM = 176
const GEM_LOUD = 216
const GEM_THROWN = 104
const GEM_CHEER = 76
const MAX_FLOATS = 12

type Bubble = {
  kind: 'bubble', id: number, key: string, emote: EmoteId, label: string, from?: string, color: string,
  mood: '' | 'think' | 'wait', fx: '' | 'shake' | 'wiggle', toYou: boolean, life: number, until: number
}
type Flight = { kind: 'flight', id: number, from: string, to: string, emote: AimedEmoteId, label: string, sender: string, color: string, toYou: boolean, at: number, until: number }
// turn: how the splash lies, in degrees; dx, dy: where on the seat it hit, -1 to 1 from its middle.
type Splat = { kind: 'splat', id: number, key: string, turn: number, dx: number, dy: number, life: number, until: number }
type Ping = { kind: 'ping', id: number, by: string, spot: CursorSpot, name: string, color: string, life: number, until: number }
type Float = { kind: 'float', id: number, emote: EmoteId, name: string, dx: number, life: number, until: number }
type Item = Bubble | Flight | Splat | Ping | Float

const gemOf = (bubble: Bubble) => bubble.mood === 'wait' ? GEM_LOUD : GEM

// What is on screen. Positions change every frame, so they go straight to the elements.
const items = shallowRef<Item[]>([])
const elements = new Map<number, HTMLElement>()
const announcement = ref('')
let counter = 0
let frame = 0
let announced = false

const reduced = () => import.meta.client && window.matchMedia('(prefers-reduced-motion: reduce)').matches

function say(text: string) {
  // The same words twice in a row still need a change for a screen reader to speak them again.
  announced = !announced
  announcement.value = announced ? text : `${text}​`
}

function playerOf(key: string) {
  const index = props.players.findIndex(player => player.key === key)
  const player = props.players[index]
  return { name: player ? displayName(player.name) : '', color: PLAYER_COLORS[Math.max(0, index) % PLAYER_COLORS.length]! }
}

type Anchor = {
  x: number, y: number, top: number, bottom: number, width: number, height: number
  // A seat corner: the bubble stays between these edges and opens into the seat.
  left?: number, right?: number, below?: boolean
  // The middle of a seat: the shorter side of what shows of its battlefield.
  span?: number
  // The middle of a seat: the bubble sits centred on it, without a tail.
  centre?: boolean
}

// A seat needs at least three times this much of it on screen to show its emotes there.
const SEAT_INSET = 14

// Where a player's emotes show: in the middle of their battlefield, so everyone sees whose
// they are. Only the part of it on screen counts.
function seatAnchor(key: string): Anchor | undefined {
  const seat = document.querySelector(`[data-seat="${CSS.escape(key)}"]`)
  const box = (seat?.querySelector('.seat__field') ?? seat)?.getBoundingClientRect()
  if (!box?.width) return undefined
  const view = props.viewport?.getBoundingClientRect() ?? { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight }
  const left = Math.max(box.left, view.left)
  const right = Math.min(box.right, view.right)
  const top = Math.max(box.top, view.top)
  const bottom = Math.min(box.bottom, view.bottom)
  if (right - left < 3 * SEAT_INSET || bottom - top < 3 * SEAT_INSET) return undefined
  const x = (left + right) / 2
  const y = (top + bottom) / 2
  return { x, y, top: y, bottom: y, width: 0, height: 0, left, right, centre: true, span: Math.min(right - left, bottom - top) }
}

// The middle of a seat's battlefield; the portrait when the seat is not on the board.
// Spectators cheer from the "watching" chip.
function anchorOf(key: string): Anchor | undefined {
  const seat = seatAnchor(key)
  if (seat) return seat
  const el = document.querySelector(`[data-emote-anchor="${CSS.escape(key)}"]`)
  const bounds = el?.getBoundingClientRect()
  if (!bounds?.width) return undefined
  return { x: bounds.left + bounds.width / 2, y: bounds.top + bounds.height / 2, top: bounds.top, bottom: bounds.bottom, width: bounds.width, height: bounds.height }
}

function spectatorsAnchor() {
  const bounds = document.querySelector('[data-emote-spectators]')?.getBoundingClientRect()
  if (bounds?.width) return { x: bounds.left + bounds.width / 2, y: bounds.bottom }
  return { x: window.innerWidth / 2, y: window.innerHeight - 40 }
}

// One bubble per player: a new one takes the place of the old.
function put(list: Item[], item: Item) {
  return [...list.filter(entry => !(item.kind === 'bubble' && entry.kind === 'bubble' && entry.key === item.key)), item]
}

function landing(flight: Flight, now: number): Item[] {
  // A tomato says nothing: it bursts on the target's board.
  if (flight.emote === 'tomato') {
    const spread = () => Math.random() * 2 - 1
    return [{ kind: 'splat', id: ++counter, key: flight.to, turn: Math.round(Math.random() * 360), dx: spread(), dy: spread(), life: SPLAT, until: now + SPLAT }]
  }
  const life = LANDED
  const bubble: Bubble = {
    kind: 'bubble', id: ++counter, key: flight.to, emote: flight.emote, label: flight.label, from: flight.sender, color: flight.color,
    mood: '', fx: flight.emote === 'coming' ? 'shake' : flight.emote === 'hurry' ? 'wiggle' : '', toYou: flight.toYou, life, until: now + life,
  }
  return [bubble]
}

function receive(event: TableEmote) {
  if (!import.meta.client) return
  const now = Date.now()
  const { emote } = event
  const info = emoteInfo(emote)
  let list = items.value

  if (event.spectator) {
    const dx = Math.round((Math.random() - 0.5) * 80)
    list = [...list, { kind: 'float', id: ++counter, emote, name: event.name, dx, life: FLOAT, until: now + FLOAT }]
    const floats = list.filter((item): item is Float => item.kind === 'float')
    if (floats.length > MAX_FLOATS) {
      const dropped = new Set<Item>(floats.slice(0, floats.length - MAX_FLOATS))
      list = list.filter(item => !dropped.has(item))
    }
    say(`${event.name} (watching): ${info.label}`)
  } else if (emote === 'ping') {
    if (!event.spot) return
    const { name, color } = playerOf(event.by)
    const life = PING
    list = [...list.filter(item => !(item.kind === 'ping' && item.by === event.by)), { kind: 'ping', id: ++counter, by: event.by, spot: event.spot, name: name || event.name, color, life, until: now + life }]
    say(`${name || event.name}: ${info.label}`)
  } else if (Object.hasOwn(AIMED_EMOTES, emote)) {
    const to = event.to
    // A portrait that is hidden gets nothing.
    if (!to || !anchorOf(event.by) || !anchorOf(to)) return
    const sender = playerOf(event.by)
    const flight: Flight = {
      kind: 'flight', id: ++counter, from: event.by, to, emote: emote as AimedEmoteId, label: info.label,
      sender: sender.name || event.name, color: sender.color, toYou: to === props.you, at: now, until: now + FLIGHT,
    }
    // Without motion the thing simply is there.
    if (reduced()) for (const item of landing(flight, now)) list = put(list, item)
    else list = [...list, flight]
    say(`${sender.name || event.name} to ${playerOf(to).name}: ${info.label}`)
  } else if (Object.hasOwn(TABLE_EMOTES, emote)) {
    if (!anchorOf(event.by)) return
    const { name, color } = playerOf(event.by)
    const mood = emote === 'think' ? 'think' : emote === 'wait' ? 'wait' : ''
    const life = mood === 'think' ? THINK : mood === 'wait' ? WAIT : BUBBLE
    list = put(list, {
      kind: 'bubble', id: ++counter, key: event.by, emote, label: info.label, color, mood,
      fx: mood === 'wait' ? 'shake' : '', toYou: false, life, until: now + life,
    })
    say(`${name || event.name}: ${info.label}`)
  } else return

  items.value = list
  start()
}

function clear() {
  cancelAnimationFrame(frame)
  frame = 0
  items.value = []
  elements.clear()
}

defineExpose({ receive, clear })

function start() {
  if (frame || !items.value.length || !import.meta.client) return
  frame = requestAnimationFrame(tick)
}

type Placement = { el: HTMLElement, x: number, y: number, extra?: Record<string, string>, below?: boolean, centre?: boolean }

function tick() {
  frame = 0
  const now = Date.now()
  // Thrown things land, and what has had its time goes.
  const landed: Item[] = []
  let list = items.value.filter((item) => {
    if (item.kind === 'flight' && now >= item.at + FLIGHT) {
      landed.push(...landing(item, now))
      return false
    }
    return now < item.until
  })
  for (const item of landed) list = put(list, item)
  if (landed.length || list.length !== items.value.length) items.value = list

  // Everything is measured before anything moves, so the page lays out once a frame.
  const placed: Placement[] = []
  const hidden: HTMLElement[] = []
  for (const item of list) {
    const el = elements.get(item.id)
    if (!el) continue
    if (item.kind === 'bubble' || item.kind === 'splat') {
      const anchor = anchorOf(item.key)
      if (!anchor) hidden.push(el)
      else if (item.kind === 'splat') {
        // On a battlefield the splash takes a good part of it, a little off its middle; at a
        // portrait it covers the portrait.
        const size = anchor.span ? Math.max(140, Math.min(340, anchor.span * 0.62)) : Math.max(anchor.width, anchor.height, 72) * 1.6
        const reach = anchor.span ? anchor.span * 0.14 : 0
        placed.push({ el, x: anchor.x + item.dx * reach, y: anchor.y + item.dy * reach, extra: { '--size': `${Math.round(size)}px` } })
      }
      else if (anchor.centre) placed.push({ el, x: anchor.x, y: anchor.y, centre: true, extra: { '--shift': '0px' } })
      else {
        // At a portrait: above
        // it, or below it when there is no room up there, kept on screen.
        const below = anchor.below ?? anchor.top < GEM + 24
        const plate = el.firstElementChild as HTMLElement | null
        const half = (plate?.offsetWidth ?? 0) / 2 + 8
        const min = (anchor.left ?? 0) + half
        const max = (anchor.right ?? window.innerWidth) - half
        const shift = (min > max ? (min + max) / 2 : Math.max(min, Math.min(max, anchor.x))) - anchor.x
        placed.push({ el, x: anchor.x, y: below ? anchor.bottom : anchor.top, below, extra: { '--shift': `${shift.toFixed(1)}px` } })
      }
    } else if (item.kind === 'flight') {
      const from = anchorOf(item.from)
      const to = anchorOf(item.to)
      if (!from || !to) {
        hidden.push(el)
        continue
      }
      const linear = Math.min(1, (now - item.at) / FLIGHT)
      const eased = 1 - (1 - linear) ** 3
      const lift = Math.min(160, Math.hypot(to.x - from.x, to.y - from.y) * 0.35) * Math.sin(Math.PI * linear)
      const scale = 1 + 0.5 * Math.sin(Math.PI * linear)
      placed.push({ el, x: from.x + (to.x - from.x) * eased, y: from.y + (to.y - from.y) * eased - lift, extra: { '--scale': scale.toFixed(2) } })
    } else if (item.kind === 'ping') {
      const spot = locateSpot(props.viewport, item.spot)
      if (spot) placed.push({ el, x: spot.x, y: spot.y })
      else hidden.push(el)
    } else {
      const anchor = spectatorsAnchor()
      placed.push({ el, x: anchor.x, y: anchor.y, extra: { '--dir': anchor.y < window.innerHeight / 2 ? '1' : '-1' } })
    }
  }
  for (const el of hidden) delete el.dataset.placed
  for (const { el, x, y, extra, below, centre } of placed) {
    el.dataset.placed = ''
    if (below) el.dataset.below = ''
    else delete el.dataset.below
    if (centre) el.dataset.centre = ''
    else delete el.dataset.centre
    el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`
    if (extra) for (const name in extra) el.style.setProperty(name, extra[name]!)
  }
  if (list.length) frame = requestAnimationFrame(tick)
}

function bind(id: number, el: unknown) {
  if (el instanceof HTMLElement) elements.set(id, el)
  else elements.delete(id)
}

onMounted(preloadEmoteArt)

onBeforeUnmount(() => {
  cancelAnimationFrame(frame)
  frame = 0
})
</script>

<template>
  <div>
    <div class="play-emotes" aria-hidden="true">
      <div
        v-for="item in items" :key="item.id" :ref="el => bind(item.id, el)"
        class="emote" :class="`emote--${item.kind}`"
        :style="item.kind === 'splat' ? undefined : item.kind === 'flight' ? { '--emote': item.color } : { '--life': `${item.life}ms`, '--emote': item.kind === 'float' ? undefined : item.color, '--dx': item.kind === 'float' ? `${item.dx}px` : undefined }"
      >
        <template v-if="item.kind === 'bubble'">
          <div class="emote-bubble__pos">
            <div
              class="emote-bubble"
              :class="[
                item.mood && `emote-bubble--${item.mood}`,
                item.fx && `emote-bubble--${item.fx}`,
                item.toYou && 'emote-bubble--to-you',
              ]"
              :style="{ '--gem': `${gemOf(item)}px` }"
            >
              <PlayersPlayerPortrait v-if="emoteArt(item.emote)" class="emote-bubble__gem" name="" :src="emoteArt(item.emote)" :size="gemOf(item)" alt="" />
              <GamesPlayEmoteIcon v-else class="emote-bubble__icon" :emote="item.emote" />
              <span class="emote-bubble__text">
                <span class="emote-bubble__label">
                  {{ item.mood === 'think' ? item.label.replace(/…$/, '') : item.label }}
                  <span v-if="item.mood === 'think'" class="emote-dots"><i /><i /><i /></span>
                </span>
                <small v-if="item.from">from {{ item.from }}</small>
              </span>
            </div>
          </div>
        </template>

        <template v-else-if="item.kind === 'flight'">
          <span class="emote-flight">
            <PlayersPlayerPortrait v-if="emoteArt(item.emote)" class="emote-flight__gem" name="" :src="emoteArt(item.emote)" :size="GEM_THROWN" alt="" />
            <GamesPlayEmoteIcon v-else class="emote-flight__icon" :class="`emote-flight__icon--${item.emote}`" :emote="item.emote" />
          </span>
        </template>

        <template v-else-if="item.kind === 'splat'">
          <span class="emote-splat" :style="{ '--life': `${item.life}ms` }"><img :src="splatImage" alt="" :style="{ transform: `rotate(${item.turn}deg)` }"></span>
        </template>

        <template v-else-if="item.kind === 'ping'">
          <span class="emote-ping__ring" />
          <span class="emote-ping__ring emote-ping__ring--late" />
          <span class="emote-ping__pin">📍</span>
          <span class="emote-ping__name">{{ item.name }}</span>
        </template>

        <template v-else>
          <span class="emote-float__body">
            <PlayersPlayerPortrait v-if="emoteArt(item.emote)" class="emote-float__gem" name="" :src="emoteArt(item.emote)" :size="GEM_CHEER" alt="" />
            <GamesPlayEmoteIcon v-else class="emote-float__icon" :emote="item.emote" />
            <small>{{ item.name }}</small>
          </span>
        </template>
      </div>
    </div>
    <p class="emote-live" aria-live="polite">{{ announcement }}</p>
  </div>
</template>

<style lang="scss" scoped>
$fade: 0.4s;

// Above the cursors (42) and below the toasts and banners (45, 46), so a new turn still
// takes the middle of the screen.
.play-emotes {
  position: fixed;
  inset: 0;
  z-index: 43;
  overflow: hidden;
  pointer-events: none;
}

.emote-live {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  padding: 0;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}

.emote {
  position: absolute;
  top: 0;
  left: 0;
  visibility: hidden;
  will-change: transform;

  &[data-placed] { visibility: visible; }
}

// ── Bubbles ─────────────────────────────────────────────────────────────────

// The emote hangs above its portrait; --shift keeps it on screen.
.emote-bubble__pos {
  position: absolute;
  bottom: 100%;
  left: 0;
  margin-bottom: 10px;
  transform: translateX(calc(-50% + var(--shift, 0px)));
}

.emote[data-below] .emote-bubble__pos {
  top: 100%;
  bottom: auto;
  margin: 10px 0 0;
}

// In the middle of a seat: centred on the spot, growing from its middle.
.emote[data-centre] .emote-bubble__pos {
  top: 0;
  bottom: auto;
  margin: 0;
  transform: translate(-50%, -50%);
}

.emote[data-centre] .emote-bubble {
  transform-origin: 50% 50%;
}

// A diamond like the players' portraits, framed in the sender's colour, and a box of words
// that comes out of it to the right.
.emote-bubble {
  --tint: var(--emote, #{$color-accent});
  --edge: color-mix(in srgb, var(--tint) 65%, transparent);
  --gem: 176px;
  position: relative;
  display: flex;
  align-items: center;
  color: $color-text;
  font-size: 1.75rem;
  white-space: nowrap;
  transform-origin: 50% 100%;
  animation: emote-pop 0.22s ease-out, emote-fade #{$fade} ease-in calc(var(--life) - #{$fade}) forwards;

  small {
    display: block;
    margin-top: 2px;
    color: $color-text-muted;
    font-size: 1.05rem;
    letter-spacing: 0.1em;
    text-transform: uppercase;
  }
}

.emote[data-below] .emote-bubble {
  transform-origin: 50% 0;
}

// The frame's metal (components/players/PlayerPortrait) takes the sender's colour.
.emote-bubble .emote-bubble__gem,
.emote-flight .emote-flight__gem {
  --metal-light: color-mix(in srgb, var(--tint) 50%, #fff);
  --metal: var(--tint);
  --metal-dark: color-mix(in srgb, var(--tint) 50%, #000);
}

.emote-bubble__gem {
  z-index: 1;
}

// An emote without art shows its emoji where the diamond would be.
.emote-bubble__icon {
  position: relative;
  z-index: 1;
  font-size: 5rem;
  line-height: 1;
}

// The box starts behind the diamond's middle, so its left end is hidden, and about half as
// high: the diamond stands out above and below it.
.emote-bubble__text {
  display: flex;
  flex-direction: column;
  justify-content: center;
  min-height: calc(var(--gem) * 0.46);
  margin-left: calc(var(--gem) * -0.5);
  padding: 12px 38px 12px calc(var(--gem) * 0.5 + 16px);
  border: 1px solid var(--edge);
  background: rgba(10, 9, 8, 0.86);
  box-shadow: 0 12px 30px -8px rgba(0, 0, 0, 0.9), 0 0 24px -8px var(--edge);
  backdrop-filter: blur(10px);
  line-height: 1.25;
  animation: emote-emerge 0.36s cubic-bezier(0.2, 0.8, 0.2, 1) 0.12s both;
}

.emote-bubble__icon + .emote-bubble__text {
  margin-left: -0.9em;
  padding-left: 1.5em;
}

.emote-bubble__label {
  font-family: $font-family-ui;
  font-weight: $font-weight-semibold;
}

// Aimed at you: a gold frame and a stronger glow, so you notice it is yours.
.emote-bubble--to-you {
  --tint: #{$color-accent};
  --edge: #{$color-accent};

  .emote-bubble__text { box-shadow: 0 12px 30px -8px rgba(0, 0, 0, 0.9), 0 0 34px -4px rgba($color-accent, 0.8); }
  small { color: $color-accent-light; }
}

// Loud: bigger, red, and it shakes once on arrival.
.emote-bubble--wait {
  --tint: #{$color-danger};
  --edge: #{$color-danger};
  font-size: 2.2rem;

  .emote-bubble__icon { font-size: 6.4rem; }

  .emote-bubble__text {
    padding-right: 50px;
    border-width: 2px;
    background: rgba(34, 8, 6, 0.92);
    box-shadow: 0 12px 30px -8px rgba(0, 0, 0, 0.9), 0 0 36px -2px rgba($color-danger, 0.85);
  }

  .emote-bubble__label { color: #ffb4a8; text-transform: uppercase; letter-spacing: 0.06em; }
}

.emote-bubble--shake {
  animation: emote-pop 0.22s ease-out, emote-shake 0.5s ease-in-out 0.2s, emote-fade #{$fade} ease-in calc(var(--life) - #{$fade}) forwards;
}

.emote-bubble--wiggle {
  animation: emote-pop 0.22s ease-out, emote-wiggle 0.7s ease-in-out 0.2s, emote-fade #{$fade} ease-in calc(var(--life) - #{$fade}) forwards;
}

.emote-dots {
  display: inline-flex;
  gap: 4px;
  margin-left: 4px;

  i {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: currentcolor;
    animation: emote-dot 1.2s ease-in-out infinite;

    &:nth-child(2) { animation-delay: 0.2s; }
    &:nth-child(3) { animation-delay: 0.4s; }
  }
}

// ── Thrown things ───────────────────────────────────────────────────────────

.emote-flight {
  position: absolute;
  top: 0;
  left: 0;
  --tint: var(--emote, #{$color-accent});
  display: block;
  font-size: 3.6rem;
  line-height: 1;
  filter: drop-shadow(0 6px 6px rgba(0, 0, 0, 0.6));
  transform: translate(-50%, -50%) scale(var(--scale, 1));
}

// Thrown card art is a diamond in the thrower's colour (.emote-flight__gem, above); the tomato
// flies as itself.
.emote-flight__icon {
  display: block;

  // The tomato turns over and over on its way.
  &--tomato { animation: emote-spin 0.9s ease-out; }
}

// The burst tomato: a red splash on the target's board (assets/img/emotes/splat.svg).
.emote-splat {
  position: absolute;
  top: calc(var(--size, 160px) / -2);
  left: calc(var(--size, 160px) / -2);
  width: var(--size, 160px);
  height: var(--size, 160px);
  filter: drop-shadow(0 3px 5px rgba(0, 0, 0, 0.55));
  animation: emote-splat var(--life) ease-out forwards;

  img {
    display: block;
    width: 100%;
    height: 100%;
  }
}

// ── Pings ───────────────────────────────────────────────────────────────────

.emote-ping__ring {
  position: absolute;
  top: -28px;
  left: -28px;
  width: 56px;
  height: 56px;
  border: 3px solid var(--emote);
  border-radius: 50%;
  box-shadow: 0 0 12px var(--emote), inset 0 0 12px var(--emote);
  opacity: 0;
  animation: emote-ring 1.1s ease-out 2 both;

  &--late { animation-delay: 0.45s; }
}

.emote-ping__pin {
  position: absolute;
  bottom: 0;
  left: -0.5em;
  font-size: 1.6rem;
  line-height: 1;
  filter: drop-shadow(0 2px 3px rgba(0, 0, 0, 0.7));
  animation: emote-drop 0.3s ease-out, emote-fade #{$fade} ease-in calc(var(--life) - #{$fade}) forwards;
}

.emote-ping__name {
  position: absolute;
  top: 8px;
  left: 14px;
  padding: 1px 7px;
  border-radius: 999px;
  background: var(--emote);
  color: #111;
  font-size: 11px;
  font-weight: 600;
  line-height: 16px;
  white-space: nowrap;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.5);
  animation: emote-fade #{$fade} ease-in calc(var(--life) - #{$fade}) forwards;
}

// ── Spectators ──────────────────────────────────────────────────────────────

.emote-float__body {
  position: absolute;
  top: 0;
  left: 0;
  display: grid;
  justify-items: center;
  transform: translateX(-50%);
  animation: emote-float var(--life) ease-out forwards;

  small {
    max-width: 8rem;
    overflow: hidden;
    color: $color-text-muted;
    font-size: 0.65rem;
    text-overflow: ellipsis;
    text-shadow: 0 1px 3px rgba(0, 0, 0, 0.9);
    white-space: nowrap;
  }
}

.emote-float__icon {
  font-size: 1.8rem;
  line-height: 1;
  filter: drop-shadow(0 2px 4px rgba(0, 0, 0, 0.6));
}


// ── Motion ──────────────────────────────────────────────────────────────────

@keyframes emote-pop {
  from { opacity: 0; transform: scale(0.6); }
  to { opacity: 1; transform: scale(1); }
}

@keyframes emote-fade {
  to { opacity: 0; }
}

// The words slide out from behind the diamond. The end state leaves room for the glow.
@keyframes emote-emerge {
  from { opacity: 0; clip-path: inset(0 100% 0 0); transform: translateX(calc(var(--gem) * -0.3)); }
  to { opacity: 1; clip-path: inset(-40px -40px -40px 0); transform: none; }
}

@keyframes emote-shake {
  0%, 100% { transform: translateX(0); }
  15%, 55% { transform: translateX(-9px) rotate(-2deg); }
  35%, 75% { transform: translateX(9px) rotate(2deg); }
}

@keyframes emote-wiggle {
  0%, 100% { transform: rotate(0); }
  20% { transform: rotate(-6deg) scale(1.06); }
  40% { transform: rotate(6deg) scale(1.06); }
  60% { transform: rotate(-4deg); }
  80% { transform: rotate(4deg); }
}

@keyframes emote-dot {
  0%, 60%, 100% { opacity: 0.25; transform: translateY(0); }
  30% { opacity: 1; transform: translateY(-3px); }
}

@keyframes emote-spin {
  to { transform: rotate(720deg); }
}

// It bursts open at once, stays, then runs down a little as it fades.
@keyframes emote-splat {
  0% { opacity: 0; transform: scale(0.2); }
  4% { opacity: 0.95; transform: scale(1.08); }
  8% { transform: scale(1); }
  70% { opacity: 0.9; transform: scale(1); }
  100% { opacity: 0; transform: scale(1.03) translateY(10px); }
}

@keyframes emote-ring {
  0% { opacity: 0.9; transform: scale(0.2); }
  100% { opacity: 0; transform: scale(1.8); }
}

@keyframes emote-drop {
  from { opacity: 0; transform: translateY(-14px); }
  to { opacity: 1; transform: translateY(0); }
}

@keyframes emote-float {
  0% { opacity: 0; transform: translate(-50%, 0) scale(0.7); }
  12% { opacity: 1; transform: translate(-50%, calc(var(--dir, -1) * 16px)) scale(1); }
  100% { opacity: 0; transform: translate(calc(-50% + var(--dx, 0px)), calc(var(--dir, -1) * 150px)) scale(1); }
}

// No flying, shaking or floating: things appear where they end up and fade.
@media (prefers-reduced-motion: reduce) {
  .emote-bubble,
  .emote-bubble--shake,
  .emote-bubble--wiggle {
    animation: emote-fade #{$fade} ease-in calc(var(--life) - #{$fade}) forwards;
  }

  .emote-bubble__text,
  .emote-dots i,
  .emote-ping__ring,
  .emote-flight__icon { animation: none; }

  .emote-ping__ring { opacity: 0.5; transform: scale(1.2); }

  .emote-ping__pin { animation: emote-fade #{$fade} ease-in calc(var(--life) - #{$fade}) forwards; }

  .emote-splat { animation: emote-fade var(--life) ease-out forwards; }

  .emote-float__body {
    transform: translate(-50%, calc(var(--dir, -1) * 50px));
    animation: emote-fade var(--life) ease-in forwards;
  }
}
</style>
