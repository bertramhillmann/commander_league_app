<template>
  <!-- YOU ARE DEAD (composables/unlocks/useSamara): the tapes, and the phone in between. -->
  <Teleport to="body">
    <div
      v-if="samaraTape"
      class="samara-tape"
      @pointerdown.capture.prevent.stop="startSound"
      @click.capture.prevent.stop
      @contextmenu.prevent
      @wheel.prevent
      @touchmove.prevent
    >
      <video
        ref="video"
        class="samara-tape__video"
        :src="samaraTape === 'first' ? firstTape : secondTape"
        playsinline
        disablepictureinpicture
        disableremoteplayback
        controlslist="nodownload nofullscreen noremoteplayback noplaybackrate"
        @ended="endTape"
        @error="endTape"
      />
    </div>
    <button v-else-if="ringing" type="button" class="samara-phone" aria-label="Incoming call" @click="answerPhone">
      <svg class="samara-phone__icon" viewBox="0 0 24 24" aria-hidden="true">
        <path fill="currentColor" d="M6.62 10.79c1.44 2.83 3.76 5.14 6.59 6.59l2.2-2.2c.27-.27.67-.36 1.02-.24 1.12.37 2.33.57 3.57.57.55 0 1 .45 1 1V20c0 .55-.45 1-1 1-9.39 0-17-7.61-17-17 0-.55.45-1 1-1h3.5c.55 0 1 .45 1 1 0 1.25.2 2.45.57 3.57.11.35.03.74-.25 1.02l-2.2 2.2z" />
      </svg>
    </button>
  </Teleport>
</template>

<script setup lang="ts">
import firstTape from '~/assets/video/thering.mp4'
import secondTape from '~/assets/video/thering_2.mp4'
import { answerPhone, endTape, samaraStage, samaraTape, useSamara } from '~/composables/unlocks/useSamara'

useSamara()

const video = ref<HTMLVideoElement | null>(null)
const ringing = computed(() => samaraStage.value === 'ringing' && !samaraTape.value && !isUnlockFound('samara'))

// ── The tapes ────────────────────────────────────────────────────────────────
// With sound if the browser lets it (the first tape follows a click); otherwise muted, and the
// sound comes with the first touch. Nothing else can be used meanwhile, except reloading the page.

async function play() {
  await nextTick()
  const element = video.value
  if (!element) return
  element.muted = false
  try {
    await element.play()
  } catch {
    element.muted = true
    await element.play().catch(() => {})
  }
}

function startSound() {
  const element = video.value
  if (!element) return
  element.muted = false
  if (element.paused) void element.play().catch(() => {})
}

const isReload = (event: KeyboardEvent) => event.key === 'F5' || ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'r')
function holdKeys(event: KeyboardEvent) {
  if (isReload(event)) return
  event.preventDefault()
  event.stopImmediatePropagation()
}

watch(samaraTape, (tape, before) => {
  if (tape && !before) {
    (document.activeElement as HTMLElement | null)?.blur?.()
    window.addEventListener('keydown', holdKeys, true)
    window.addEventListener('keyup', holdKeys, true)
    document.documentElement.classList.add('samara-held')
    void play()
  } else if (!tape) {
    releaseKeys()
  }
})

function releaseKeys() {
  window.removeEventListener('keydown', holdKeys, true)
  window.removeEventListener('keyup', holdKeys, true)
  document.documentElement.classList.remove('samara-held')
}

// ── The phone ────────────────────────────────────────────────────────────────
// An old bell, made here: two tones chopped 20 times a second, ringing twice, then a pause.
// After a reload the browser keeps it silent until the page is first touched.

const RING_S = 0.9
const RING_GAP_S = 0.35
const RING_EVERY_MS = 4000
let audio: AudioContext | null = null
let ringTimer: ReturnType<typeof setInterval> | undefined

function bell(context: AudioContext, start: number) {
  const out = context.createGain()
  out.gain.setValueAtTime(0, start)
  out.connect(context.destination)
  for (const frequency of [1180, 1420]) {
    const tone = context.createOscillator()
    tone.type = 'triangle'
    tone.frequency.value = frequency
    tone.connect(out)
    tone.start(start)
    tone.stop(start + RING_S)
  }
  for (let step = 0; step < RING_S * 20; step++) {
    const at = start + step / 20
    out.gain.setValueAtTime(0.09, at)
    out.gain.setValueAtTime(0.015, at + 0.028)
  }
  out.gain.setValueAtTime(0, start + RING_S)
}

function ring() {
  if (!audio || audio.state !== 'running') return
  const now = audio.currentTime + 0.05
  bell(audio, now)
  bell(audio, now + RING_S + RING_GAP_S)
}

function wakeAudio() {
  if (audio?.state === 'suspended') void audio.resume().then(ring).catch(() => {})
}

function startRinging() {
  if (ringTimer) return
  try {
    audio ??= new AudioContext()
  } catch {
    audio = null
  }
  wakeAudio()
  ring()
  ringTimer = setInterval(ring, RING_EVERY_MS)
  window.addEventListener('pointerdown', wakeAudio, true)
  window.addEventListener('keydown', wakeAudio, true)
}

function stopRinging() {
  clearInterval(ringTimer)
  ringTimer = undefined
  window.removeEventListener('pointerdown', wakeAudio, true)
  window.removeEventListener('keydown', wakeAudio, true)
  void audio?.close().catch(() => {})
  audio = null
}

watch(ringing, value => (value ? startRinging() : stopRinging()), { immediate: true })

onBeforeUnmount(() => {
  releaseKeys()
  stopRinging()
})
</script>

<style lang="scss">
// The page behind the tape does not scroll.
html.samara-held,
html.samara-held body {
  overflow: hidden !important;
}
</style>

<style lang="scss" scoped>
.samara-tape {
  position: fixed;
  inset: 0;
  z-index: 2147483000;
  display: grid;
  place-items: center;
  background: #000;
  cursor: none;
  user-select: none;
  touch-action: none;
}

.samara-tape__video {
  width: 100%;
  height: 100%;
  object-fit: contain;
  pointer-events: none;
}

.samara-phone {
  position: fixed;
  top: 50%;
  left: 50%;
  z-index: 10300;
  display: grid;
  place-items: center;
  width: 96px;
  height: 96px;
  margin: -48px 0 0 -48px;
  padding: 0;
  border: 2px solid rgba(220, 230, 225, 0.35);
  border-radius: 50%;
  background: radial-gradient(circle at 40% 35%, #2b302e, #0b0d0c 70%);
  color: #dfe8e3;
  box-shadow: 0 0 0 0 rgba(200, 215, 208, 0.35), 0 10px 40px rgba(0, 0, 0, 0.6);
  cursor: pointer;
  animation: samara-pulse 4s ease-out infinite;
}

.samara-phone__icon {
  width: 44px;
  height: 44px;
  animation: samara-shake 4s linear infinite;
  transform-origin: 50% 60%;
}

.samara-phone:hover,
.samara-phone:focus-visible {
  border-color: rgba(220, 230, 225, 0.6);
  outline: none;
}

// In time with the bell: it shakes while it rings (about the first half), then rests.
@keyframes samara-shake {
  0%, 52%, 100% { transform: rotate(0); }
  2%, 10%, 18%, 26%, 34%, 42%, 50% { transform: rotate(-14deg); }
  6%, 14%, 22%, 30%, 38%, 46% { transform: rotate(14deg); }
}

@keyframes samara-pulse {
  0% { box-shadow: 0 0 0 0 rgba(200, 215, 208, 0.35), 0 10px 40px rgba(0, 0, 0, 0.6); }
  55% { box-shadow: 0 0 0 26px rgba(200, 215, 208, 0), 0 10px 40px rgba(0, 0, 0, 0.6); }
  100% { box-shadow: 0 0 0 0 rgba(200, 215, 208, 0), 0 10px 40px rgba(0, 0, 0, 0.6); }
}

@media (prefers-reduced-motion: reduce) {
  .samara-phone,
  .samara-phone__icon {
    animation: none;
  }
}
</style>
