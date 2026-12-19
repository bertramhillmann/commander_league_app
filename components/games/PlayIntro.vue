<script setup lang="ts">
// The fight intro when a game starts: every player's commander art slams in across the whole
// screen, their names drop onto it, VS stamps between them, then ROUND 1, FIGHT! and on to
// the opening hand. Flames burn along the bottom and swallow the screen at the end.
// Browsers keep sound asleep until the page is clicked; if it is asleep, a PRESS START
// screen waits for that click first, so the punches can be heard.
import type { IntroStage } from '~/composables/useTableSounds'

export type IntroFighter = {
  key: string
  name: string
  you: boolean
  commanders: Array<{ name: string, image?: string }>
}

const props = defineProps<{
  fighters: IntroFighter[]
  // Sound effects volume, 0 while they are off.
  volume: number
  prime: () => Promise<boolean>
  stage: () => IntroStage | undefined
}>()
const emit = defineEmits<{ done: [] }>()

type Phase = 'loading' | 'gate' | 'play' | 'leaving'
const phase = ref<Phase>('loading')
// How far the show has got: panels in, names landed, VS stamps shown.
const entered = ref(0)
const named = ref(0)
const versus = ref(0)
const round = ref(false)
const fight = ref(false)

const root = ref<HTMLElement>()
const shaker = ref<HTMLElement>()
const call = ref<HTMLElement>()
const flash = ref<HTMLElement>()
const fire = ref<HTMLCanvasElement>()

const count = computed(() => props.fighters.length)
const tag = (index: number) => `P${index + 1}`

// Scryfall's art without the card frame, when the image is one of theirs.
function artOf(image?: string) {
  if (!image) return undefined
  return /cards\.scryfall\.io\/(small|normal|large|png|border_crop)\//.test(image)
    ? image.replace(/\/(small|normal|large|png|border_crop)\//, '/art_crop/').replace(/\.png(\?|$)/, '.jpg$1')
    : image
}
const panels = computed(() => props.fighters.map(fighter => ({
  ...fighter,
  arts: fighter.commanders.map(commander => artOf(commander.image)).filter((art): art is string => Boolean(art)),
  line: fighter.commanders.map(commander => commander.name).join(' & '),
})))

// ── Timeline ────────────────────────────────────────────────────────────────

const timers: Array<ReturnType<typeof setTimeout>> = []
const later = (ms: number, run: () => void) => timers.push(setTimeout(run, ms))
let sounds: IntroStage | undefined
let reducedMotion = false

const PANEL_MS = 820
function play() {
  if (phase.value === 'play' || phase.value === 'leaving') return
  phase.value = 'play'
  sounds = props.stage()
  const start = 200
  const end = start + count.value * PANEL_MS + 150
  sounds?.roar((end + 2200) / 1000)
  props.fighters.forEach((fighter, index) => {
    const at = start + index * PANEL_MS
    later(at, () => { entered.value = index + 1; sounds?.whoosh() })
    // The panel lands, then the name falls onto it a moment later.
    later(at + 190, () => { sounds?.punch(); shake(9, 260) })
    later(at + 330, () => { named.value = index + 1 })
    later(at + 470, () => { sounds?.punch(true); shake(18, 360); say(fighter.name) })
    if (index < count.value - 1) later(at + 640, () => { versus.value = index + 1 })
    if (index < count.value - 1) later(at + 760, () => { sounds?.slam(); shake(12, 300) })
  })
  later(end, () => { round.value = true; say('Round one') })
  later(end + 800, () => {
    fight.value = true
    surge = true
    sounds?.fight()
    shake(30, 650)
    blink()
    say('Fight!')
  })
  later(end + 2300, leave)
}

function leave() {
  if (phase.value === 'leaving') return
  phase.value = 'leaving'
  for (const timer of timers.splice(0)) clearTimeout(timer)
  sounds?.stop()
  embers = false
  setTimeout(() => emit('done'), 450)
}

// ── Screen shake and flash ──────────────────────────────────────────────────

function shake(strength: number, ms: number) {
  if (reducedMotion || !shaker.value) return
  const frames: Keyframe[] = []
  for (let step = 0; step < 8; step++) {
    const fade = 1 - step / 8
    frames.push({ transform: `translate(${(Math.random() * 2 - 1) * strength * fade}px, ${(Math.random() * 2 - 1) * strength * fade}px) rotate(${(Math.random() * 2 - 1) * strength * 0.04 * fade}deg)` })
  }
  frames.push({ transform: 'none' })
  for (const element of [shaker.value, call.value]) element?.animate(frames, { duration: ms, easing: 'ease-out' })
}
function blink() {
  if (reducedMotion) return
  flash.value?.animate([{ opacity: 0.95 }, { opacity: 0 }], { duration: 420, easing: 'ease-out' })
}

// ── The announcer: the browser's own voice, deep and slow ───────────────────

function say(text: string) {
  if (!sounds || !props.volume || !('speechSynthesis' in window)) return
  const line = new SpeechSynthesisUtterance(text)
  line.pitch = 0.2
  line.rate = 0.9
  line.volume = Math.min(1, props.volume * 1.4)
  const voice = window.speechSynthesis.getVoices().find(entry => /^en(-|_)/i.test(entry.lang))
  if (voice) line.voice = voice
  window.speechSynthesis.speak(line)
}

// ── Fire: the old flame-spreading trick on a small grid, stretched over the screen ──

const FIRE_W = 160
const FIRE_H = 100
const HOT = 36
let surge = false
let embers = true
let fireFrame = 0
function startFire() {
  const canvas = fire.value
  const context = canvas?.getContext('2d')
  if (!canvas || !context) return
  canvas.width = FIRE_W
  canvas.height = FIRE_H
  const heat = new Uint8Array(FIRE_W * FIRE_H)
  // Black to deep red to orange to yellow to white; the coolest steps see-through.
  const palette = Array.from({ length: HOT + 1 }, (_, index) => {
    const t = index / HOT
    const clamp = (value: number) => Math.max(0, Math.min(1, value))
    return [255 * clamp(t * 2.1), 255 * clamp((t - 0.38) * 1.9), 255 * clamp((t - 0.78) * 4.5), 255 * clamp(t * 3.2)]
  })
  const image = context.createImageData(FIRE_W, FIRE_H)
  let last = 0
  const frame = (time: number) => {
    fireFrame = requestAnimationFrame(frame)
    if (time - last < 33) return
    last = time
    // The bottom row feeds the flames until the intro is over.
    for (let x = 0; x < FIRE_W; x++) heat[(FIRE_H - 1) * FIRE_W + x] = embers ? HOT : Math.max(0, heat[(FIRE_H - 1) * FIRE_W + x]! - 3)
    // Low flames while the panels come in, a blaze up the whole screen on FIGHT.
    const cooling = surge && embers ? 0.32 : embers ? 0.82 : 1
    for (let x = 0; x < FIRE_W; x++) {
      for (let y = 1; y < FIRE_H; y++) {
        const from = y * FIRE_W + x
        const value = heat[from]!
        if (!value) {
          heat[from - FIRE_W] = 0
          continue
        }
        const drift = (Math.random() * 3.5) | 0
        const to = Math.max(FIRE_W, Math.min(heat.length - 1, from - drift + 1))
        heat[to - FIRE_W] = Math.max(0, value - (Math.random() < cooling ? 1 : 0) - (drift === 3 && !embers ? 1 : 0))
      }
    }
    for (let index = 0; index < heat.length; index++) {
      const color = palette[heat[index]!]!
      image.data[index * 4] = color[0]!
      image.data[index * 4 + 1] = color[1]!
      image.data[index * 4 + 2] = color[2]!
      image.data[index * 4 + 3] = color[3]!
    }
    context.putImageData(image, 0, 0)
  }
  fireFrame = requestAnimationFrame(frame)
}

// ── Start: art loaded, then sound if it can be had ──────────────────────────

function preload() {
  const arts = panels.value.flatMap(panel => panel.arts)
  return Promise.race([
    Promise.all(arts.map(src => new Promise<void>((resolve) => {
      const image = new Image()
      image.onload = image.onerror = () => resolve()
      image.src = src
    }))),
    new Promise(resolve => setTimeout(resolve, 2500)),
  ])
}

// Any key or click starts it from PRESS START; once it runs, Escape, Enter or Space skip it.
// Keys stay with the intro while it is up, away from the table's shortcuts.
function onKey(event: KeyboardEvent) {
  event.stopPropagation()
  if (phase.value === 'gate') {
    event.preventDefault()
    if (event.key === 'Escape') leave()
    else void startFromGate()
  } else if (phase.value === 'play' && ['Escape', 'Enter', ' '].includes(event.key)) {
    event.preventDefault()
    leave()
  }
}
async function startFromGate() {
  if (phase.value !== 'gate') return
  phase.value = 'loading'
  await props.prime()
  play()
}

onMounted(async () => {
  reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  window.addEventListener('keydown', onKey, true)
  // Voices load late in some browsers; asking once starts that.
  if ('speechSynthesis' in window) window.speechSynthesis.getVoices()
  startFire()
  root.value?.focus()
  const [, audible] = await Promise.all([preload(), props.volume ? props.prime() : Promise.resolve(true)])
  if (phase.value !== 'loading') return
  if (audible) play()
  else phase.value = 'gate'
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey, true)
  for (const timer of timers.splice(0)) clearTimeout(timer)
  cancelAnimationFrame(fireFrame)
  sounds?.stop()
  if ('speechSynthesis' in window) window.speechSynthesis.cancel()
})
</script>

<template>
  <Teleport to="body">
    <div
      ref="root" class="intro" :class="[`intro--${phase}`, { 'intro--fight': fight }]" :style="{ '--count': count }"
      role="dialog" aria-modal="true" aria-label="Game intro" tabindex="-1"
      @click="phase === 'gate' && startFromGate()"
    >
      <div class="intro__backdrop">
        <UIFirestormBackground />
      </div>

      <div ref="shaker" class="intro__stage">
        <div class="intro__panels">
          <section
            v-for="(panel, index) in panels" :key="panel.key" class="intro__panel"
            :class="{ 'intro__panel--in': index < entered, 'intro__panel--low': index % 2 === 1, 'intro__panel--you': panel.you }"
            :aria-label="`${panel.name}: ${panel.line}`"
          >
            <div class="intro__art">
              <div v-for="art in panel.arts" :key="art" class="intro__art-piece" :style="{ backgroundImage: `url(${JSON.stringify(art)})` }" />
              <div v-if="!panel.arts.length" class="intro__art-piece intro__art-piece--blank" />
            </div>
            <span class="intro__tag">{{ tag(index) }}<em v-if="panel.you"> · You</em></span>
            <div v-if="index < named" class="intro__name">
              <strong>{{ panel.name }}</strong>
              <small>{{ panel.line }}</small>
            </div>
          </section>
        </div>

        <span
          v-for="index in versus" :key="`vs-${index}`" class="intro__vs" aria-hidden="true"
          :style="{ '--at': index / count }"
        >VS</span>
      </div>

      <canvas ref="fire" class="intro__fire" aria-hidden="true" />
      <!-- Above the flames, which climb the whole screen behind FIGHT! -->
      <div v-if="round" ref="call" class="intro__call" aria-live="assertive">
        <span class="intro__round">Round 1</span>
        <strong v-if="fight" class="intro__fight">FIGHT!</strong>
      </div>
      <div ref="flash" class="intro__flash" aria-hidden="true" />

      <div v-if="phase === 'gate'" class="intro__gate">
        <strong>Press start</strong>
        <small>Click or press any key · Esc skips</small>
      </div>
      <button v-if="phase === 'play'" type="button" class="intro__skip" @click.stop="leave">Skip ▸</button>
    </div>
  </Teleport>
</template>

<style lang="scss" scoped>
$impact: 'Impact', 'Haettenschweiler', 'Arial Narrow Bold', 'Franklin Gothic Heavy', $font-family-display;

.intro {
  position: fixed;
  z-index: 400;
  inset: 0;
  overflow: hidden;
  background: radial-gradient(120% 90% at 50% 110%, #5a1206, #1a0503 55%, #050101);
  outline: none;
  color: #fff;
  user-select: none;
  animation: intro-in 0.35s ease-out;
}

.intro--leaving {
  opacity: 0;
  transform: scale(1.06);
  transition: opacity 0.45s ease-in, transform 0.45s ease-in;
}

.intro__backdrop {
  position: absolute;
  inset: 0;
  opacity: 0.9;
}

.intro__stage {
  position: absolute;
  inset: 0;
}

// ── Panels: slanted slices of commander art, side by side ───────────────────

.intro__panels {
  position: absolute;
  inset: 0;
  display: flex;
}

.intro__panel {
  --slant: 5vw;
  position: relative;
  flex: 1 1 0;
  min-width: 0;
  margin-inline: calc(var(--slant) / -2);
  clip-path: polygon(var(--slant) 0, 100% 0, calc(100% - var(--slant)) 100%, 0 100%);
  opacity: 0;
  transform: translateY(-110%) skewY(-4deg);

  &:first-child {
    margin-left: 0;
    clip-path: polygon(0 0, 100% 0, calc(100% - var(--slant)) 100%, 0 100%);
  }

  &:last-child {
    margin-right: 0;
    clip-path: polygon(var(--slant) 0, 100% 0, 100% 100%, 0 100%);
  }
}

.intro__panel--low { transform: translateY(110%) skewY(-4deg); }

.intro__panel--in {
  opacity: 1;
  transform: none;
  transition: transform 0.19s cubic-bezier(0.3, 0, 0.9, 0.6), opacity 0.05s linear;
}

.intro__art {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  background: #120403;

  // Burnt edges and a red glow from below, so the names stand out.
  &::after {
    position: absolute;
    inset: 0;
    background:
      linear-gradient(to top, rgba(10, 0, 0, 0.92) 0%, rgba(60, 6, 0, 0.55) 32%, transparent 58%),
      linear-gradient(to bottom, rgba(0, 0, 0, 0.55), transparent 22%),
      radial-gradient(120% 60% at 50% 100%, rgba(255, 90, 0, 0.35), transparent 70%);
    content: '';
  }
}

.intro__art-piece {
  flex: 1 1 0;
  background-position: center 30%;
  background-size: cover;
  filter: saturate(1.35) contrast(1.15);

  & + & { border-top: 3px solid #000; }
}

.intro__art-piece--blank {
  background: repeating-linear-gradient(-45deg, #2a0805 0 18px, #1a0402 18px 36px);
}

.intro__panel--in .intro__art-piece { animation: art-zoom 4s ease-out both; }

// A fighting-game player tag, top left of each panel.
.intro__tag {
  position: absolute;
  top: 3.5vh;
  left: calc(var(--slant) + 1vw);
  color: #ffd23f;
  font-family: $impact;
  font-size: clamp(1.1rem, 2.6vh, 2rem);
  font-style: italic;
  letter-spacing: 0.06em;
  text-shadow: 3px 3px 0 #000, -1px -1px 0 #000;

  em {
    color: #fff;
    font-style: inherit;
  }
}

.intro__panel:first-child .intro__tag { left: 2vw; }

.intro__name {
  position: absolute;
  right: var(--slant);
  bottom: 9vh;
  left: var(--slant);
  display: grid;
  justify-items: center;
  gap: 0.6vh;
  text-align: center;
  animation: name-drop 0.14s cubic-bezier(0.5, 0, 1, 0.5) both;

  strong {
    position: relative;
    max-width: 100%;
    overflow: hidden;
    background: linear-gradient(180deg, #fff6b0 0%, #ffd23f 35%, #ff7a00 62%, #d81e05 100%);
    -webkit-background-clip: text;
    background-clip: text;
    color: transparent;
    filter: drop-shadow(4px 4px 0 #000) drop-shadow(-3px 0 0 rgba(255, 0, 60, 0.7)) drop-shadow(3px 0 0 rgba(0, 220, 255, 0.55));
    font-family: $impact;
    font-size: clamp(2rem, calc(19vw / var(--count)), 11vh);
    font-style: italic;
    font-weight: 900;
    line-height: 1;
    padding-inline: 0.12em;
    text-overflow: ellipsis;
    text-transform: uppercase;
    white-space: nowrap;
    -webkit-text-stroke: 2px #000;
  }

  small {
    max-width: 100%;
    overflow: hidden;
    color: #fff;
    font-family: $impact;
    font-size: clamp(0.85rem, calc(5vw / var(--count)), 2.6vh);
    font-style: italic;
    letter-spacing: 0.05em;
    text-overflow: ellipsis;
    text-shadow: 2px 2px 0 #000, 0 0 12px rgba(255, 80, 0, 0.9);
    text-transform: uppercase;
    white-space: nowrap;
  }
}

.intro__panel--you .intro__name strong {
  background-image: linear-gradient(180deg, #ffffff 0%, #bff4ff 30%, #3ec9ff 60%, #1846ff 100%);
}

// ── VS stamps on the seams between panels ───────────────────────────────────

.intro__vs {
  position: absolute;
  top: 46%;
  left: calc(var(--at) * 100%);
  z-index: 2;
  background: linear-gradient(180deg, #ffffff 0%, #d9d9d9 40%, #6d6d6d 52%, #f2f2f2 70%, #9b9b9b 100%);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  filter: drop-shadow(0 0 18px rgba(255, 60, 0, 0.95)) drop-shadow(5px 5px 0 #000);
  font-family: $impact;
  font-size: clamp(3rem, 13vh, 9rem);
  font-style: italic;
  font-weight: 900;
  line-height: 1;
  transform: translate(-50%, -50%) rotate(-10deg);
  -webkit-text-stroke: 3px #000;
  animation: stamp 0.2s cubic-bezier(0.6, 0, 1, 0.6) both;
}

// ── ROUND 1 / FIGHT! ────────────────────────────────────────────────────────

.intro__call {
  position: absolute;
  inset: 0;
  z-index: 5;
  display: grid;
  place-content: center;
  justify-items: center;
  gap: 1vh;
  background: radial-gradient(60% 45% at 50% 50%, rgba(0, 0, 0, 0.7), transparent 75%);
  pointer-events: none;
  animation: fade-in 0.2s ease-out;
}

.intro__round {
  color: #fff;
  font-family: $impact;
  font-size: clamp(2rem, 8vh, 5rem);
  font-style: italic;
  letter-spacing: 0.08em;
  text-shadow: 4px 4px 0 #000, 0 0 24px rgba(255, 120, 0, 0.9);
  text-transform: uppercase;
  animation: slide-in 0.3s cubic-bezier(0.2, 0.9, 0.3, 1.3) both;
}

.intro__fight {
  background: linear-gradient(180deg, #fffbe0 0%, #ffe14d 30%, #ff8a00 58%, #e01b00 85%, #7a0000 100%);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  filter: drop-shadow(6px 6px 0 #000) drop-shadow(-5px 0 0 rgba(255, 0, 60, 0.75)) drop-shadow(5px 0 0 rgba(0, 220, 255, 0.6)) drop-shadow(0 0 40px rgba(255, 100, 0, 0.9));
  font-family: $impact;
  font-size: clamp(5rem, 30vh, 22rem);
  font-style: italic;
  font-weight: 900;
  line-height: 0.9;
  -webkit-text-stroke: 4px #000;
  animation: fight-in 0.22s cubic-bezier(0.6, 0, 1, 0.6) both, fight-throb 0.5s 0.25s ease-in-out infinite alternate;
}

.intro--fight .intro__round { opacity: 0.85; }

// ── Fire, flash and the start screen ────────────────────────────────────────

.intro__fire {
  position: absolute;
  inset: 0;
  z-index: 4;
  width: 100%;
  height: 100%;
  mix-blend-mode: screen;
  pointer-events: none;
  filter: blur(1px) saturate(1.2);
}

.intro__flash {
  position: absolute;
  inset: 0;
  z-index: 6;
  background: #fff;
  opacity: 0;
  pointer-events: none;
}

.intro__gate {
  position: absolute;
  inset: 0;
  z-index: 7;
  display: grid;
  place-content: center;
  justify-items: center;
  gap: 2vh;
  cursor: pointer;

  strong {
    color: #ffd23f;
    font-family: $impact;
    font-size: clamp(2.5rem, 11vh, 7rem);
    font-style: italic;
    letter-spacing: 0.06em;
    text-shadow: 5px 5px 0 #000, 0 0 30px rgba(255, 90, 0, 0.95);
    text-transform: uppercase;
    animation: blink 0.9s steps(2, jump-none) infinite;
  }

  small {
    color: rgba(255, 255, 255, 0.8);
    font-family: $font-family-ui;
    font-size: 0.95rem;
    letter-spacing: 0.12em;
    text-shadow: 0 2px 6px #000;
    text-transform: uppercase;
  }
}

.intro .intro__skip {
  position: absolute;
  right: 2vw;
  bottom: 3vh;
  z-index: 8;
  padding: 8px 16px;
  border: 2px solid rgba(255, 210, 63, 0.7);
  border-radius: 4px;
  background: rgba(0, 0, 0, 0.6);
  color: #ffd23f;
  cursor: pointer;
  font-family: $impact;
  font-size: 1.1rem;
  font-style: italic;
  letter-spacing: 0.08em;
  text-transform: uppercase;

  &:hover { background: rgba(80, 10, 0, 0.8); }
}

// Phones held upright: the panels stack top to bottom, slanted the other way.
@media (orientation: portrait) {
  .intro__panels { flex-direction: column; }

  .intro__panel,
  .intro__panel:first-child,
  .intro__panel:last-child {
    --slant: 4vh;
    margin: calc(var(--slant) / -2) 0;
    clip-path: polygon(0 var(--slant), 100% 0, 100% calc(100% - var(--slant)), 0 100%);
    transform: translateX(-110%);
  }

  .intro__panel:first-child {
    margin-top: 0;
    clip-path: polygon(0 0, 100% 0, 100% calc(100% - var(--slant)), 0 100%);
  }

  .intro__panel:last-child {
    margin-bottom: 0;
    clip-path: polygon(0 var(--slant), 100% 0, 100% 100%, 0 100%);
  }

  .intro__panel--low { transform: translateX(110%); }
  .intro__panel.intro__panel--in { transform: none; }

  .intro__name {
    right: 24vw;
    bottom: calc(var(--slant) + 1vh);
    left: 4vw;
    justify-items: start;
    text-align: left;

    strong { font-size: clamp(1.8rem, calc(30vh / var(--count)), 14vw); }
    small { font-size: clamp(0.8rem, calc(8vh / var(--count)), 4vw); }
  }

  .intro__tag,
  .intro__panel:first-child .intro__tag {
    top: calc(var(--slant) + 1vh);
    left: 4vw;
  }

  .intro__vs {
    top: calc(var(--at) * 100%);
    left: auto;
    right: 6vw;
    font-size: clamp(2.2rem, 12vw, 5rem);
    transform: translateY(-50%) rotate(-10deg);
    animation-name: stamp-side;
  }
}

@media (prefers-reduced-motion: reduce) {
  .intro__panel--in .intro__art-piece,
  .intro__fight { animation: none; }
}

@keyframes intro-in {
  from { opacity: 0; }
}

@keyframes fade-in {
  from { opacity: 0; }
}

@keyframes art-zoom {
  from { transform: scale(1.18); }
  to { transform: scale(1.02); }
}

@keyframes name-drop {
  from {
    opacity: 0;
    transform: translateY(-45vh) scale(1.6);
  }
}

@keyframes stamp {
  from {
    opacity: 0;
    transform: translate(-50%, -50%) rotate(-10deg) scale(4);
  }
}

@keyframes stamp-side {
  from {
    opacity: 0;
    transform: translateY(-50%) rotate(-10deg) scale(4);
  }
}

@keyframes slide-in {
  from {
    opacity: 0;
    transform: translateX(-60vw) skewX(-20deg);
  }
}

@keyframes fight-in {
  from {
    opacity: 0;
    transform: scale(5) rotate(-6deg);
  }
}

@keyframes fight-throb {
  to { transform: scale(1.06); }
}

@keyframes blink {
  50% { opacity: 0; }
}
</style>
