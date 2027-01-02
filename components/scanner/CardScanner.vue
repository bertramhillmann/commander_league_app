<template>
  <div class="card-scanner" role="dialog" aria-modal="true" aria-labelledby="card-scanner-title" @keydown.esc="onEscape">
    <video ref="video" class="card-scanner__video" autoplay muted playsinline />

    <!-- Sweep: an outline around every card found; amber once its name is read, green once counted. -->
    <svg v-if="activeMode === 'sweep'" class="card-scanner__outlines" aria-hidden="true">
      <g v-for="box in sweepView" :key="box.key" :class="`card-scanner__outline card-scanner__outline--${box.state}`">
        <polygon :points="box.polygon" />
        <text v-if="box.name" :x="box.labelX" :y="box.labelY">{{ box.name }}<template v-if="debug"> · {{ debugNumbers(box) }}</template></text>
        <!-- Debug: what the OCR read, or why the card was not read, with sharpness and likeness. -->
        <text v-else-if="debug" class="card-scanner__outline-read" :x="box.labelX" :y="box.labelY">
          {{ box.skipped ?? (box.text !== undefined ? `“${box.text}”` : '') }} · {{ debugNumbers(box) }}
        </text>
      </g>
    </svg>

    <!-- One by one: where to hold the card; its title bar and collector lines are read from these bands. -->
    <div
      v-show="activeMode === 'single'"
      ref="guide"
      class="card-scanner__guide"
      :class="{
        'card-scanner__guide--hit': hitFlash,
        'card-scanner__guide--reading': scanState.phase === 'reading',
      }"
      aria-hidden="true"
    >
      <span class="card-scanner__band" :style="bandStyle(TITLE_BAND)" />
      <span class="card-scanner__band" :style="bandStyle(COLLECTOR_BAND)" />
    </div>

    <header class="card-scanner__bar">
      <!-- Named for screen readers only: the bar's room goes to the mode switch. -->
      <h2 id="card-scanner-title" class="card-scanner__title">
        {{ rescanTarget ? 'Rescan card' : own ? 'Trade' : 'Scan cards' }}
      </h2>
      <div v-if="!rescanTarget" class="card-scanner__modes" role="radiogroup" aria-label="Scanning mode">
        <button
          v-for="option in SCAN_MODES"
          :key="option.value"
          type="button"
          role="radio"
          class="card-scanner__mode"
          :class="{ 'card-scanner__mode--active': scanMode === option.value }"
          :aria-checked="scanMode === option.value"
          :title="option.hint"
          @click="setScanMode(option.value)"
        >
          {{ option.label }}
        </button>
      </div>
      <div class="card-scanner__actions">
        <!-- The phone's light: on every phone (cameras often do not report it), elsewhere where the camera offers it. -->
        <button
          v-if="showTorch"
          type="button"
          class="card-scanner__round"
          :class="{ 'card-scanner__round--on': torchOn }"
          :aria-pressed="torchOn"
          :aria-label="torchOn ? 'Turn the light off' : 'Turn the light on'"
          :title="torchOn ? 'Light off' : 'Light on'"
          @click="toggleTorch"
        >
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
            <path fill="currentColor" d="M6 2h12v3l-3 4v13H9V9L6 5V2zm2 2v.6l3 4V20h2V8.6l3-4V4H8zm4 7a1.2 1.2 0 1 1 0 2.4A1.2 1.2 0 0 1 12 11z" />
          </svg>
        </button>
        <button ref="closeButton" type="button" class="card-scanner__round" :aria-label="cards.length ? 'Finish scanning' : 'Close the scanner'" @click="onEscape">✕</button>
      </div>
    </header>

    <!-- Rescanning one card from the review: the next card read replaces it. -->
    <div v-if="rescanTarget" class="card-scanner__rescan" role="status">
      <img :src="rescanTarget.imageUrl || rescanTarget.thumbnail" alt="" />
      <span v-if="rescanScanned">Got it: <strong>{{ rescanTarget.name }}</strong>.</span>
      <span v-else>Hold up the right card instead of <strong>{{ rescanTarget.name }}</strong>.</span>
      <button v-if="!rescanScanned" type="button" class="card-scanner__chip-button" @click="cancelRescan">Cancel</button>
    </div>

    <footer class="card-scanner__panel">
      <p class="card-scanner__status" role="status" :class="{ 'card-scanner__status--error': Boolean(problem) }" @click="countDebugTap">{{ statusText }}</p>
      <p v-if="debug && activeMode === 'single'" class="card-scanner__debug">
        motion {{ scanState.motion.toFixed(1) }} · “{{ scanState.text ?? '' }}” → {{ scanState.match ?? '–' }}
        <template v-if="scanState.cost !== undefined"> ({{ scanState.cost.toFixed(2) }})</template>
        <template v-if="scanState.readMs !== undefined"> · {{ scanState.readMs }} ms</template>
        <template v-if="scanState.picture">
          · picture {{ scanState.picture.name }} {{ scanState.picture.score.toFixed(2) }}/{{ scanState.picture.runnerUp.toFixed(2) }}{{ scanState.picture.sure ? ' sure' : '' }} · {{ scanState.picture.ms }} ms
        </template>
      </p>
      <p v-else-if="debug" class="card-scanner__debug">
        motion {{ sweepState.motion.toFixed(1) }} · frame {{ sweepState.readMs ?? '–' }} ms<template v-if="sweepState.frameTextMs !== undefined"> (text {{ sweepState.frameTextMs }})</template><template v-if="sweepState.pictureMs !== undefined"> (pictures {{ sweepState.pictureMs }})</template> · {{ videoSize }} ·
        cards {{ sweepState.boxes.length }} · read {{ sweepState.boxes.filter((box) => box.text !== undefined).length }} ·
        named {{ sweepState.boxes.filter((box) => box.state !== 'card').length }}
      </p>
      <p v-if="debug" class="card-scanner__debug">
        text {{ ocr.engine ?? '–' }} · camera “{{ cameraLabel }}” ({{ cameraChoice || '–' }}) · light {{ torchCheck || 'checking' }} ·
        set {{ preferredSet?.code ?? '–' }}<template v-if="preferredSet"> ({{ setIndex ? `${setIndex.names.size} names` : setError ? 'not loaded' : 'loading' }})</template> ·
        pictures {{ recognizer ? recognizer.pictures : pictureStatus }}
      </p>
      <p v-if="debug" class="card-scanner__debug">
        {{ cameraTuning || 'focus and exposure: checking' }} ·
        <button type="button" class="card-scanner__debug-switch" :aria-pressed="shortExposure" @click="toggleShortExposure">
          short exposure {{ shortExposure ? 'on' : 'off' }}
        </button>
      </p>

      <!-- Cards read but not confirmed after a moment: the player adds them by hand; the printing is found in the background. -->
      <div v-if="pendingAdds.length" class="card-scanner__pending">
        <button v-for="item in pendingAdds" :key="item.key" type="button" class="card-scanner__pending-button" @click="acceptPending(item)">
          <span aria-hidden="true">+</span> Add {{ item.name }}
        </button>
      </div>

      <!-- A booster of the starting display: how many of its cards are scanned; its basic land may be skipped. -->
      <div v-if="booster && !rescanTarget" class="card-scanner__booster" :class="`card-scanner__booster--${boosterState}`">
        <span role="status">
          <small>Booster {{ booster.number }} of {{ booster.of }}</small>
          <strong>{{ cards.length }} / {{ boosterTarget }} cards scanned</strong>
          <small v-if="boosterState === 'complete'">Booster complete{{ skipLand ? ', land skipped' : '' }}</small>
          <small v-else-if="boosterState === 'over'">More cards than a booster holds</small>
          <small v-else-if="skipLand">Land skipped</small>
        </span>
        <button
          v-if="skipLand || !basicLandScanned"
          type="button"
          class="card-scanner__chip-button"
          :aria-pressed="skipLand"
          :title="skipLand ? 'Count the land slot again' : 'Accept the booster without its basic land'"
          @click="skipLand = !skipLand"
        >
          {{ skipLand ? 'Scan land' : 'Skip land' }}
        </button>
      </div>

      <div v-if="!rescanTarget" class="card-scanner__tray">
        <div v-if="lastCard" class="card-scanner__last" :class="{ 'card-scanner__last--new': hitFlash, 'card-scanner__last--banned': banned[lastCard.uid] }">
          <span class="card-scanner__last-art">
            <img :src="lastCard.imageUrl || lastCard.thumbnail" alt="" />
            <span v-if="banned[lastCard.uid]" class="card-scanner__banned-stamp" aria-hidden="true">Banned</span>
          </span>
          <span class="card-scanner__last-text">
            <strong>{{ lastCard.name }}</strong>
            <small v-if="banned[lastCard.uid]" class="card-scanner__banned-text">Recognised: {{ banned[lastCard.uid] }}, banned. It will not be added.</small>
            <small v-else>{{ lastCard.status === 'resolving' ? 'Looking up…' : lastCard.setName ?? 'Default printing' }}</small>
          </span>
          <button
            type="button"
            class="card-scanner__chip-button"
            title="Add another copy of this card"
            :disabled="lastCard.status === 'resolving'"
            @click="addCopyOfLast"
          >
            +1
          </button>
          <button type="button" class="card-scanner__chip-button" title="Take back the last card" @click="undoLast">Undo</button>
        </div>
        <span v-else class="card-scanner__hint">{{ own ? 'Scan the cards you hand over.' : preferredSet ? `Cards from ${preferredSet.name} collect here.` : 'Scanned cards collect here.' }}</span>

        <button type="button" class="card-scanner__done" :disabled="!cards.length" @click="openReview">
          Done<template v-if="cards.length"> · {{ cards.length }}</template>
        </button>
      </div>
    </footer>

    <ScannerScanReview
      v-if="mode === 'review'"
      :cards="cards"
      :excluded="excluded"
      :banned="banned"
      :trade="Boolean(own)"
      :eyebrow="context || (deckLabel ? `Deck · ${deckLabel}` : 'Cardpool')"
      :deck-label="deckLabel"
      :destination="destination"
      :saving="saving"
      :error="saveError"
      :debug="debug"
      @rescan="startRescan"
      @printing="(uid) => (printingUid = uid)"
      @remove="removeCard"
      @more="resumeScanning"
      @discard="emit('close')"
      @confirm="confirm"
    />

    <PlayersCardpoolPrintingPicker
      :card-name="printingCard?.name ?? null"
      :current="printingCard?.printing"
      @select="choosePrinting"
      @close="printingUid = null"
    />
  </div>
</template>

<script setup lang="ts">
import { getCardImageUrl, type ScryfallCard } from '~/services/scryfallService'
import { isFreeBasicLand } from '~/utils/cardpool'
import { isBannedSet } from '~/utils/leagueSettings'
import { brightnessOf, tuneCamera, type CameraTuner } from '~/utils/scanner/cameraTuning'
import { loadCardNames, loadSetNames, type NameIndex, type SetIndex } from '~/utils/scanner/cardNames'
import { disposeCardDetector, loadCardDetector } from '~/utils/scanner/cardDetector'
import { COLLECTOR_BAND, TITLE_BAND, videoRectToView, type Rect } from '~/utils/scanner/frames'
import { disposeOcr, loadOcr, type OcrEngine, type OcrStatus } from '~/utils/scanner/ocr'
import { notTradable, type OwnCards } from '~/utils/scanner/ownCards'
import { COLLECTOR_WINDOW_MS, startPrintingSearch, type PrintingResult, type PrintingSearch } from '~/utils/scanner/printingSearch'
import { createScanLoop, type ScanHit, type ScanLoop, type ScanState } from '~/utils/scanner/scanLoop'
import { loadSetRecognizer, type SetRecognizer } from '~/utils/scanner/setRecognizer'
import { createSweepLoop, type SweepBox, type SweepLoop, type SweepState } from '~/utils/scanner/sweepLoop'
import type { ScannedCard, ScanSaveResult } from '~/utils/scanner/types'
import { createUnreadCardWatch } from '~/utils/scanner/unreadCard'

type ScanMode = 'single' | 'sweep'
const SCAN_MODES: Array<{ value: ScanMode, label: string, hint: string }> = [
  { value: 'single', label: 'One by one', hint: 'Hold one card at a time inside the frame' },
  { value: 'sweep', label: 'Sweep', hint: 'Move slowly over several cards lying apart on a plain surface' },
]
const MODE_KEY = 'scanner:mode'

const props = defineProps<{
  /** The deck being built: the cards go into it as well. */
  deckLabel?: string
  /** Shown above the review's title, e.g. "Starting set"; else the deck or "Cardpool". */
  context?: string
  /** The set the cards come from, when the player named it: its cards are recognised faster and get its printing. */
  preferredSet?: { code: string, name: string } | null
  /** Where the cards go instead of the cardpool, e.g. "the Looster": basic lands are then kept like any card. */
  destination?: string
  /** Scanning cards out of the player's own cardpool, to hand them over: only its cards are expected and passed on. */
  own?: OwnCards | null
  /** Scanning one booster of the starting display: its card count and which booster it is. */
  booster?: { cards: number, number: number, of: number } | null
  /** Adds (or hands over) the confirmed cards; throws with a message to show when it fails, null when the player went back. */
  save: (cards: ScannedCard[]) => Promise<ScanSaveResult | null>
}>()

const emit = defineEmits<{ close: [] }>()

const { openCamera } = useCameraAccess()

const video = ref<HTMLVideoElement | null>(null)
const guide = ref<HTMLElement | null>(null)
const closeButton = ref<HTMLButtonElement | null>(null)

const mode = ref<'camera' | 'review'>('camera')
const cameraReady = ref(false)
/** The camera's picture size, for the debug line (sweep reading depends on it). */
const videoSize = ref('')
/** Which camera the browser picked, for the debug line (the light is on one back camera only). */
const cameraLabel = ref('')
/** How that camera was chosen, for the debug line. */
const cameraChoice = ref('')
/** The camera has a light the page may switch (Chrome on Android; not Safari on iOS). */
const torchAvailable = ref(false)
const torchOn = ref(false)
/** Phones get the light button even when the camera does not report a light: the report is unreliable. */
const isPhone = import.meta.client && window.matchMedia('(pointer: coarse)').matches
const showTorch = computed(() => cameraReady.value && (torchAvailable.value || isPhone))
/** Shown in the status line for a moment when the light could not be switched. */
const torchNote = ref('')
let torchNoteTimer: ReturnType<typeof setTimeout> | undefined
const cameraError = ref('')
const ocr = reactive({ status: 'idle' as OcrStatus, progress: 0, engine: null as OcrEngine | null })
const names = shallowRef<NameIndex | null>(null)
const namesError = ref(false)
/** The names of the set being scanned, once loaded (scanning does not wait for them). */
const setIndex = shallowRef<SetIndex | null>(null)
const setError = ref(false)
/** Ticks while scanning, so the "Add" buttons appear on time without a frame being read. */
const clock = ref(Date.now())
let clockTimer: ReturnType<typeof setInterval> | undefined
const scanState = ref<ScanState>({ phase: 'searching', motion: 0 })
const sweepState = shallowRef<SweepState>({ phase: 'searching', motion: 0, boxes: [], pending: [] })
const DEBUG_KEY = 'scanner:debug'
const debug = ref(import.meta.client && localStorage.getItem(DEBUG_KEY) === '1')

// Five quick taps on the status line switch the debug lines on or off (no console needed on a phone).
let debugTaps = 0
let debugTapTimer: ReturnType<typeof setTimeout> | undefined
function countDebugTap() {
  debugTaps++
  clearTimeout(debugTapTimer)
  debugTapTimer = setTimeout(() => { debugTaps = 0 }, 1500)
  if (debugTaps < 5) return
  debugTaps = 0
  debug.value = !debug.value
  if (debug.value) localStorage.setItem(DEBUG_KEY, '1')
  else localStorage.removeItem(DEBUG_KEY)
}

const scanMode = ref<ScanMode>(import.meta.client && localStorage.getItem(MODE_KEY) === 'sweep' ? 'sweep' : 'single')
function setScanMode(value: ScanMode) {
  scanMode.value = value
  localStorage.setItem(MODE_KEY, value)
}

const cards = ref<ScannedCard[]>([])
const lastCard = computed(() => cards.value.at(-1) ?? null)
const rescanUid = ref<string | null>(null)
const rescanTarget = computed(() => cards.value.find((card) => card.uid === rescanUid.value) ?? null)
/** The replacement was just scanned; the list comes back in a moment. */
const rescanScanned = ref(false)
const printingUid = ref<string | null>(null)
const printingCard = computed(() => cards.value.find((card) => card.uid === printingUid.value) ?? null)
const saving = ref(false)
const saveError = ref('')
const hitFlash = ref(false)
/** Rescanning one card always uses the frame: it is the more precise mode. */
const activeMode = computed<ScanMode>(() => (rescanUid.value ? 'single' : scanMode.value))

let stream: MediaStream | null = null
let tuner: CameraTuner | null = null
let singleLoop: ScanLoop | null = null
let sweepLoop: SweepLoop | null = null
let closed = false
let flashTimer: ReturnType<typeof setTimeout> | undefined
let rescanTimer: ReturnType<typeof setTimeout> | undefined
let uidCounter = 0

function bandStyle(band: Rect) {
  return { left: `${band.x * 100}%`, top: `${band.y * 100}%`, width: `${band.w * 100}%`, height: `${band.h * 100}%` }
}

/** Sharpness of a card's title and how much it looks like the card followed at its place (debug). */
function debugNumbers(box: SweepBox) {
  return `s${box.sharpness?.toFixed(0) ?? '–'}`
    + (box.likeness !== undefined ? ` l${box.likeness.toFixed(2)}` : '')
    + (box.picture ? ` p${box.picture.score.toFixed(2)}/${box.picture.runnerUp.toFixed(2)}${box.picture.instant ? '!' : ''}` : '')
}

/** The sweep outlines, from video pixels to positions on screen. */
const sweepView = computed(() => {
  const element = video.value
  if (!element) return []
  return sweepState.value.boxes.flatMap((box) => {
    const points = box.points.flatMap((point) => {
      const view = videoRectToView(element, { x: point.x, y: point.y, w: 0, h: 0 })
      return view ? [view] : []
    })
    if (points.length !== 4) return []
    return [{
      ...box,
      polygon: points.map((point) => `${point.x},${point.y}`).join(' '),
      labelX: points[0]!.x + 4,
      labelY: points[0]!.y - 6,
    }]
  })
})

// ── Status line ──────────────────────────────────────────────────────────────

const problem = computed(() => {
  if (cameraError.value) return cameraError.value
  if (ocr.status === 'error') return 'Text recognition could not load. Close the scanner and try again.'
  if (namesError.value) return 'The card names could not be loaded. Check your connection and try again.'
  return ''
})

const statusText = computed(() => {
  if (problem.value) return problem.value
  if (torchNote.value) return torchNote.value
  if (!cameraReady.value) return 'Starting the camera…'
  if (ocr.status !== 'ready') return `Getting ready… loading text recognition ${Math.round(ocr.progress * 100)}%`
  if (!names.value) return 'Getting ready… loading card names'
  if (activeMode.value === 'sweep') {
    if (detector.value === 'error') return 'The card detection could not load. Use “One by one”, or close the scanner and try again.'
    if (detector.value !== 'ready') return 'Getting ready… loading card detection'
    if (sweepState.value.phase === 'reading') return 'Reading the cards in view…'
    return 'Lay the cards apart on a plain surface, titles up, and move slowly over them.'
  }
  if (scanState.value.phase === 'waiting') return 'Got it. Take the card away, then hold up the next one.'
  if (scanState.value.phase === 'reading') return 'Reading… hold still.'
  return 'Hold a card inside the frame, title at the top.'
})

// ── Starting up ──────────────────────────────────────────────────────────────

/**
 * The back camera the scanner settled on, per device (camera ids are kept per site):
 * { id, light }. Remembered so the cameras are only tried once.
 */
const CAMERA_KEY = 'scanner:camera'

function stopStream(media: MediaStream | null) {
  media?.getTracks().forEach((track) => track.stop())
}

/** Opens the remembered camera, or the browser's pick of the back cameras. */
async function openScannerCamera(): Promise<MediaStream> {
  let saved: { id?: string, light?: boolean } | null = null
  try {
    saved = JSON.parse(localStorage.getItem(CAMERA_KEY) ?? 'null')
  } catch {}
  if (saved?.id) {
    try {
      const opened = await openCamera(saved.id)
      cameraChoice.value = saved.light ? 'remembered, has light' : 'remembered, no back camera has a light'
      return opened
    } catch (error: any) {
      if (error?.name === 'NotAllowedError') throw error
      localStorage.removeItem(CAMERA_KEY) // The camera is gone: choose again.
    }
  }
  const opened = await openCamera()
  return closed ? opened : chooseCameraWithLight(opened)
}

/**
 * On phones with several back cameras Chrome often opens one without the light (an
 * ultra-wide or zoom camera, which may not focus close up either). If the one opened
 * has no light, try the other back cameras, main camera ("camera2 0") first, and keep
 * the first that has one; if none has, go back to the one first opened.
 */
async function chooseCameraWithLight(first: MediaStream): Promise<MediaStream> {
  const firstTrack = first.getVideoTracks()[0]
  const firstId = firstTrack?.getSettings().deviceId
  const remember = (id: string | undefined, light: boolean) => {
    if (id) localStorage.setItem(CAMERA_KEY, JSON.stringify({ id, light }))
  }
  if (!firstTrack || await detectTorch(firstTrack, false)) {
    cameraChoice.value = 'first pick has light'
    remember(firstId, true)
    return first
  }

  const devices = await navigator.mediaDevices.enumerateDevices().catch(() => [])
  const cameraNumber = (label: string) => Number(/(\d+)/.exec(label)?.[1] ?? 99)
  const others = devices
    .filter((device) => device.kind === 'videoinput' && device.deviceId && device.deviceId !== firstId)
    .filter((device) => /back|rear|environment/i.test(device.label))
    .sort((a, b) => cameraNumber(a.label) - cameraNumber(b.label))
  if (!others.length) {
    cameraChoice.value = 'only back camera, no light'
    remember(firstId, false)
    return first
  }

  // Phones rarely open two cameras at once: let go of the first before trying the others.
  stopStream(first)
  let tried = 0
  for (const device of others) {
    if (closed) break
    tried++
    let candidate: MediaStream
    try {
      candidate = await openCamera(device.deviceId)
    } catch {
      continue
    }
    const track = candidate.getVideoTracks()[0]
    if (!closed && track && await detectTorch(track, false)) {
      cameraChoice.value = `switched to “${track.label}” for the light (tried ${tried})`
      remember(device.deviceId, true)
      return candidate
    }
    stopStream(candidate)
  }
  cameraChoice.value = `no back camera has a light (tried ${tried})`
  remember(firstId, false)
  return openCamera(firstId)
}

async function startCamera() {
  try {
    const opened = await openScannerCamera()
    if (closed) {
      stopStream(opened)
      return
    }
    stream = opened
    if (video.value) {
      video.value.srcObject = stream
      await video.value.play().catch(() => {})
      videoSize.value = `${video.value.videoWidth}×${video.value.videoHeight}`
    }
    cameraLabel.value = stream.getVideoTracks()[0]?.label ?? ''
    cameraReady.value = true
    // Focus and exposure after the light: the camera tells what it offers only once that check is through.
    void checkTorch().then(startTuning)
  } catch (error: any) {
    cameraError.value = error?.name === 'NotAllowedError'
      ? 'The camera is blocked. Allow it in your browser or app settings.'
      : 'The camera could not be started.'
  }
}

async function startOcr() {
  ocr.status = 'loading'
  try {
    ocr.engine = await loadOcr((status, progress) => {
      if (/load/i.test(status)) ocr.progress = progress
    })
    if (!closed) ocr.status = 'ready'
  } catch (error) {
    console.warn('[Scanner] OCR could not load', error)
    if (!closed) ocr.status = 'error'
  }
}

async function startNames() {
  try {
    names.value = await loadCardNames()
  } catch (error) {
    console.warn('[Scanner] Card names could not load', error)
    namesError.value = true
  }
}

// The set's names, when the player named the set. Without them scanning works as usual.
watch(() => props.preferredSet?.code, async (code) => {
  setIndex.value = null
  setError.value = false
  if (!code) return
  try {
    const loaded = await loadSetNames(code)
    if (!closed && props.preferredSet?.code === code) setIndex.value = loaded
  } catch (error) {
    console.warn('[Scanner] The set\'s card names could not load', error)
    if (props.preferredSet?.code === code) setError.value = true
  }
}, { immediate: true })

// The set's card pictures, when the player named a set that has them (every allowed set that is out): its
// cards are then recognised by their picture, without reading or looking anything up
// (utils/scanner/setRecognizer). Without them, and for every card the pictures do not
// settle, the title is read as before; scanning does not wait for them either.
const recognizer = shallowRef<SetRecognizer | null>(null)
/** For the debug line: none (no set named, or handing over own cards), loading, no index (the set has none), error. */
const pictureStatus = ref<'none' | 'loading' | 'no index' | 'error'>('none')
watch(() => (props.own ? undefined : props.preferredSet?.code), async (code) => {
  recognizer.value?.dispose()
  recognizer.value = null
  pictureStatus.value = code ? 'loading' : 'none'
  if (!code) return
  let loaded: SetRecognizer | null = null
  try {
    loaded = await loadSetRecognizer(code)
  } catch (error) {
    console.warn('[Scanner] The set\'s card pictures could not load', error)
    if (!closed && props.preferredSet?.code === code) pictureStatus.value = 'error'
    return
  }
  // The scanner closed or another set was named meanwhile.
  if (closed || props.own || props.preferredSet?.code !== code) {
    loaded?.dispose()
    return
  }
  recognizer.value = loaded
  if (!loaded) pictureStatus.value = 'no index'
}, { immediate: true })

// ── Adding a card by hand ────────────────────────────────────────────────────

/** A name read but not confirmed for this long is offered to the player to add. */
const PENDING_AFTER_MS = 1500

interface PendingAdd {
  key: string
  name: string
  /** The sweep track to count; absent in the one-by-one mode. */
  trackId?: number
}

const pendingAdds = computed<PendingAdd[]>(() => {
  const now = clock.value
  if (mode.value !== 'camera') return []
  if (activeMode.value === 'sweep') {
    return sweepState.value.pending
      .filter((item) => now - item.since >= PENDING_AFTER_MS)
      .map((item) => ({ key: `track-${item.id}`, name: item.name, trackId: item.id }))
  }
  const candidate = scanState.value.candidate
  return candidate && now - candidate.since >= PENDING_AFTER_MS ? [{ key: 'single', name: candidate.name }] : []
})

function acceptPending(item: PendingAdd) {
  if (item.trackId !== undefined) sweepLoop?.accept(item.trackId)
  else singleLoop?.accept()
}

// Card detection (OpenCV, about 3 MB) loads the first time sweep mode is used.
const detector = ref<'idle' | 'loading' | 'ready' | 'error'>('idle')
watch(activeMode, async (active) => {
  if (active !== 'sweep' || detector.value === 'loading' || detector.value === 'ready') return
  detector.value = 'loading'
  try {
    await loadCardDetector()
    if (!closed) detector.value = 'ready'
  } catch (error) {
    console.warn('[Scanner] Card detection could not load', error)
    if (!closed) detector.value = 'error'
  }
}, { immediate: true })

// The loop of the active mode runs while the camera view is showing and everything has loaded.
const canScan = computed(() => mode.value === 'camera' && cameraReady.value && ocr.status === 'ready' && Boolean(names.value))
watch([canScan, activeMode, detector], ([scan, active, detection]) => {
  if (scan && active === 'sweep' && detection !== 'ready') {
    singleLoop?.stop()
    sweepLoop?.stop()
  } else if (scan && active === 'single') {
    sweepLoop?.stop()
    singleLoop ??= createScanLoop({
      video: video.value!,
      guide: guide.value!,
      names: names.value!,
      set: () => props.own?.set ?? setIndex.value,
      pictures: () => recognizer.value,
      onHit,
      onState: (state) => { scanState.value = state },
    })
    singleLoop.start()
  } else if (scan && active === 'sweep') {
    singleLoop?.stop()
    sweepLoop ??= createSweepLoop({
      video: video.value!,
      names: names.value!,
      set: () => props.own?.set ?? setIndex.value,
      pictures: () => recognizer.value,
      onHit,
      onState: (state) => {
        sweepState.value = state
        noteUnreadCard(state.boxes)
      },
    })
    sweepLoop.start()
  } else {
    singleLoop?.stop()
    sweepLoop?.stop()
  }
})

// ── Focus and exposure ───────────────────────────────────────────────────────

const EXPOSURE_KEY = 'scanner:exposure'
/** What the camera was set to, for the debug line (utils/scanner/cameraTuning). */
const cameraTuning = ref('')
/**
 * A short, fixed exposure time against blur while the phone moves. Switched from the
 * debug lines only, for now: it is untried on real phones.
 */
const shortExposure = ref(import.meta.client && localStorage.getItem(EXPOSURE_KEY) === 'short')

async function startTuning() {
  const track = stream?.getVideoTracks()[0]
  if (!track) return
  // Some phones list what the camera offers only a moment after the light is known.
  for (let tries = 0; tries < 3 && !closed && !('focusMode' in (track.getCapabilities?.() ?? {})); tries++) {
    await new Promise((resolve) => setTimeout(resolve, 1000))
  }
  if (closed || !video.value || tuner || track !== stream?.getVideoTracks()[0]) return
  tuner = tuneCamera({
    track,
    brightness: brightnessOf(video.value),
    light: () => torchOn.value,
    short: shortExposure.value,
    onReport: (text) => { cameraTuning.value = text },
  })
}

function toggleShortExposure() {
  shortExposure.value = !shortExposure.value
  if (shortExposure.value) localStorage.setItem(EXPOSURE_KEY, 'short')
  else localStorage.removeItem(EXPOSURE_KEY)
  void tuner?.setShortExposure(shortExposure.value)
}

// ── Light ────────────────────────────────────────────────────────────────────

/** The capabilities of the camera's track, with the light ("torch") lib.dom does not know. */
type TorchCapabilities = MediaTrackCapabilities & { torch?: boolean }
/** How the light was found, for the debug line. */
const torchCheck = ref('')

function trackHasTorch(track: MediaStreamTrack) {
  return Boolean((track.getCapabilities?.() as TorchCapabilities | undefined)?.torch)
}

/**
 * Chrome fetches the camera's photo settings (the light among them) only after the
 * track has started, and on some phones only once an ImageCapture asks for them: until
 * then getCapabilities() has no torch. So ask through ImageCapture, and look again
 * while a big (4K) stream is still starting up: patiently for the camera in use, briefly
 * while trying cameras. Resolves to how the light was found, or null.
 */
async function detectTorch(track: MediaStreamTrack, patient: boolean): Promise<string | null> {
  if (trackHasTorch(track)) return 'track'

  const ImageCaptureClass = (window as any).ImageCapture
  if (ImageCaptureClass) {
    try {
      const photo = await new ImageCaptureClass(track).getPhotoCapabilities()
      if (track.readyState !== 'live') return null
      if (trackHasTorch(track)) return 'track after photo'
      // The camera has a flash: the torch constraint works on Chrome even if not listed yet.
      if (photo?.fillLightMode?.includes?.('flash')) return 'photo flash'
    } catch (error) {
      torchCheck.value = `photo error ${(error as Error)?.name ?? ''}`
    }
  }

  for (const delay of patient ? [500, 1000, 2000, 3000] : [700]) {
    await new Promise((resolve) => setTimeout(resolve, delay))
    if (closed || track.readyState !== 'live') return null
    if (trackHasTorch(track)) return `track after ${delay} ms`
  }
  return null
}

async function checkTorch() {
  const track = stream?.getVideoTracks()[0]
  if (!track) return
  const how = await detectTorch(track, true)
  if (closed || track !== stream?.getVideoTracks()[0]) return
  torchAvailable.value = Boolean(how)
  torchCheck.value = how ?? (torchCheck.value || 'none')
}

function toggleTorch() {
  return setTorch(!torchOn.value)
}

async function setTorch(next: boolean) {
  const track = stream?.getVideoTracks()[0]
  if (!track) return
  try {
    const torchSetting = () => (track.getSettings() as MediaTrackSettings & { torch?: boolean }).torch
    // Focus and exposure go along: older Chrome keeps only the settings of the last request.
    const tuned = tuner?.settings() ?? {}
    const alone = { advanced: [{ torch: next } as MediaTrackConstraintSet] }
    if (Object.keys(tuned).length) {
      // One the camera cannot meet takes the light down with it: then ask for the light alone.
      await track.applyConstraints({ advanced: [{ ...tuned, torch: next } as MediaTrackConstraintSet] }).catch(() => {})
      if (torchSetting() !== next) await track.applyConstraints(alone)
    } else {
      await track.applyConstraints(alone)
    }
    // A constraint the camera cannot meet is ignored without an error: check that it took.
    const setting = torchSetting()
    if (next && setting === false) throw new Error('The torch setting stayed off')
    torchOn.value = next
    tuner?.lightChanged()
    if (setting === undefined && next) torchCheck.value = 'switched, setting not reported'
  } catch (error) {
    console.warn('[Scanner] The light could not be switched', error)
    torchCheck.value = `switch failed ${(error as Error)?.name ?? ''}`
    torchOn.value = false
    if (next) showTorchNote('This browser does not let the page switch on the light. Turn on more light in the room instead.')
  }
}

function showTorchNote(text: string) {
  torchNote.value = text
  clearTimeout(torchNoteTimer)
  torchNoteTimer = setTimeout(() => { torchNote.value = '' }, 4000)
}

// ── Scanned cards ────────────────────────────────────────────────────────────

let audio: AudioContext | null = null
function feedback() {
  navigator.vibrate?.(60)
  try {
    audio ??= new AudioContext()
    const oscillator = audio.createOscillator()
    const gain = audio.createGain()
    oscillator.frequency.value = 880
    gain.gain.setValueAtTime(0.08, audio.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + 0.12)
    oscillator.connect(gain).connect(audio.destination)
    oscillator.start()
    oscillator.stop(audio.currentTime + 0.13)
  } catch {
    // No sound: the flash and vibration still tell the player.
  }
  hitFlash.value = true
  clearTimeout(flashTimer)
  flashTimer = setTimeout(() => { hitFlash.value = false }, 700)
}

function onHit(hit: ScanHit): PrintingSearch | void {
  feedback()
  noteFirstScan()
  const uid = `scan-${++uidCounter}`
  // Recognised by its picture: the printing came with it.
  const card: ScannedCard = hit.printing
    ? { uid, thumbnail: hit.thumbnail, ...hit.printing, status: 'ready' }
    : { uid, name: hit.name, thumbnail: hit.thumbnail, status: 'resolving' }
  const rescanning = Boolean(rescanUid.value)
  if (rescanning) {
    // Replaces the card being rescanned, in its place.
    const index = cards.value.findIndex((entry) => entry.uid === rescanUid.value)
    if (index >= 0) cards.value.splice(index, 1, card)
    else cards.value.push(card)
  } else {
    cards.value.push(card)
  }

  const settled = (result: PrintingResult) => {
    noteBanana(result)
    noteScannedPrinting(result)
  }
  // The printing: known already, or from the card's bottom line while it is still in view, else by picture.
  const search = hit.printing
    ? undefined
    : startPrintingSearch({
        name: hit.name,
        features: hit.features,
        preferredSet: props.preferredSet?.code ?? null,
        owned: props.own?.find(hit.name)?.printings,
        onResult: (result) => {
          const current = cards.value.find((entry) => entry.uid === uid)
          if (current) Object.assign(current, { ...result, status: 'ready' })
          settled(result)
        },
        onError: () => {
          const current = cards.value.find((entry) => entry.uid === uid)
          if (current) current.status = 'failed'
        },
      })
  if (hit.printing) settled(hit.printing)

  if (rescanning) {
    // Stay in the frame mode until the bottom line had its chance, then back to the list.
    // Another card read meanwhile replaces this one again.
    rescanUid.value = uid
    rescanScanned.value = true
    clearTimeout(rescanTimer)
    rescanTimer = setTimeout(() => {
      if (closed || rescanUid.value !== uid) return
      rescanUid.value = null
      if (mode.value === 'camera') openReview()
      // With the printing known there is no bottom line to wait for: only long enough to see what was read.
    }, hit.printing ? 600 : COLLECTOR_WINDOW_MS)
  }
  return search
}

// ── Booster counter ──────────────────────────────────────────────────────────

/**
 * Players need not scan the booster's basic land (it is free and left out anyway):
 * skipping it makes the booster complete with one card less. Every scanned card
 * counts, banned and basic ones included: they are all in the booster.
 */
const skipLand = ref(false)
const boosterTarget = computed(() => Math.max(0, (props.booster?.cards ?? 0) - (skipLand.value ? 1 : 0)))
const basicLandScanned = computed(() => cards.value.some((card) => isFreeBasicLand(card.name)))
const boosterState = computed(() => cards.value.length === boosterTarget.value
  ? 'complete'
  : cards.value.length > boosterTarget.value ? 'over' : 'open')

function undoLast() {
  cards.value.pop()
}

// DO YOU HAVE BANANA? (unlock 'ragavan', server/api/unlocks/ragavan.post.ts): the scanner is sure
// it saw Replicator, Star Trek (TRK) #391; a printing only guessed does not count. Asked once.
let bananaAsked = false
function noteBanana(result: { name: string, printing: { set: string, collectorNumber?: string }, exact: boolean }) {
  if (isUnlockFound('ragavan')) return // somebody has it already
  if (bananaAsked || !result.exact || result.name !== 'Replicator') return
  if (result.printing.set.toLowerCase() !== 'trk' || result.printing.collectorNumber?.replace(/^0+/, '') !== '391') return
  bananaAsked = true
  void $fetch('/api/unlocks/ragavan', { method: 'POST' }).catch(() => { bananaAsked = false })
}

// IN THE BEGINNING... (unlock 'richard', server/api/unlocks/richard.post.ts): a card read on the
// starting set opening day; the server knows the day. Asked once per scanner session.
let firstScanAsked = false
function noteFirstScan() {
  if (firstScanAsked || isUnlockFound('richard')) return
  firstScanAsked = true
  void $fetch('/api/unlocks/richard', { method: 'POST' }).catch(() => { firstScanAsked = false })
}

// IS THIS A MAGIC CARD? (unlock 'gavin'): one card in view for 7 s that the scanner cannot read
// (utils/scanner/unreadCard). Asked once.
const watchUnread = createUnreadCardWatch(() => {
  void $fetch('/api/unlocks/gavin', { method: 'POST' }).catch(() => {})
})
function noteUnreadCard(boxes: SweepBox[]) {
  if (!isUnlockFound('gavin')) watchUnread(boxes)
}

// THE ONE RING (worth more than 50 €), ORANGE IS THE NEW GOLD (a mythic rare), A LEGEND IS BORN
// (a legendary creature), DEJA VU (a rare you own already), HARMLESS OFFERING (a Cat creature) and IT BELONGS IN A MUSEUM (printed before 2010), all server/api/unlocks/scanned.post.ts: a printing the scanner is sure of; the server looks up its
// price and rarity. Each printing asked about once.
const SCAN_UNLOCKS = ['ring', 'lotus', 'sisay', 'spiderman', 'kitten_2', 'indy'] as const
const scanAsked = new Set<string>()
let scanDone = false
function noteScannedPrinting(result: { name: string, printing: { set: string, id?: string }, exact: boolean }) {
  if (scanDone || SCAN_UNLOCKS.every(isUnlockFound) || !result.exact) return
  const key = `${result.name}|${result.printing.id ?? result.printing.set}`.toLowerCase()
  if (scanAsked.has(key)) return
  scanAsked.add(key)
  void $fetch<{ done?: boolean }>('/api/unlocks/scanned', { method: 'POST', body: { name: result.name, printing: { set: result.printing.set, id: result.printing.id } } })
    .then((answer) => { if (answer?.done) scanDone = true })
    .catch(() => { scanAsked.delete(key) })
}

/** Another copy of the last card, with the same printing. */
function addCopyOfLast() {
  const last = lastCard.value
  if (!last || last.status === 'resolving') return
  cards.value.push({ ...last, uid: `scan-${++uidCounter}` })
}

function removeCard(uid: string) {
  cards.value = cards.value.filter((card) => card.uid !== uid)
}

function choosePrinting(printing: ScryfallCard & { collector_number?: string }) {
  const card = printingCard.value
  printingUid.value = null
  if (!card) return
  Object.assign(card, {
    printing: { id: printing.id, set: printing.set ?? '', ...(printing.collector_number ? { collectorNumber: printing.collector_number } : {}) },
    setName: printing.set_name,
    imageUrl: getCardImageUrl(printing) ?? card.imageUrl,
    exact: true,
    method: 'chosen',
    status: 'ready',
  })
}

/**
 * The cards left out, with the reason. Every scanned copy is a card the player
 * got (a Looster, a draft …), so only basic lands, in every cardpool already, are left out.
 * Handing over cards: those the player does not own (as often).
 */
const excluded = computed<Record<string, string>>(() => {
  if (props.own) return notTradable(cards.value, props.own)
  const bannedReasons = Object.fromEntries(Object.entries(banned.value)
    .map(([uid, set]) => [uid, `Banned set (${set}): not added`]))
  if (props.destination) return bannedReasons
  return {
    ...Object.fromEntries(cards.value
      .filter((card) => isFreeBasicLand(card.name))
      .map((card) => [card.uid, 'Basic land, always in your cardpool'])),
    ...bannedReasons,
  }
})

/**
 * Cards printed in one of the league's banned sets (admin "Settings"), by uid, with the set
 * code. They are recognised and shown (in grey, stamped "Banned"), but never added.
 * Handing cards over is left alone: they come out of a cardpool, which holds none.
 */
const { settings: leagueSettings, init: initLeagueSettings } = useLeagueSettings()
const banned = computed<Record<string, string>>(() => {
  if (props.own) return {}
  const sets = leagueSettings.value.bannedSets
  if (!sets.length) return {}
  return Object.fromEntries(cards.value
    .filter((card) => card.status !== 'resolving' && isBannedSet(card.printing?.set, sets))
    .map((card) => [card.uid, card.printing!.set.toUpperCase()]))
})

// ── Camera view and review ───────────────────────────────────────────────────

function openReview() {
  mode.value = 'review'
  saveError.value = ''
  video.value?.pause()
  // No light while reviewing; the player switches it on again if they scan more.
  if (torchOn.value) void setTorch(false)
}

function resumeScanning() {
  mode.value = 'camera'
  singleLoop?.rearm()
  void video.value?.play().catch(() => {})
}

function startRescan(uid: string) {
  rescanUid.value = uid
  rescanScanned.value = false
  resumeScanning()
}

function cancelRescan() {
  clearTimeout(rescanTimer)
  rescanUid.value = null
  openReview()
}

function onEscape() {
  if (printingUid.value) return
  if (mode.value === 'review') return
  if (rescanTarget.value) cancelRescan()
  else if (cards.value.length) openReview()
  else emit('close')
}

async function confirm() {
  if (saving.value) return
  saving.value = true
  saveError.value = ''
  try {
    // Banned cards never leave the scanner; basic lands are left out by the server.
    const saved = props.own
      ? cards.value.filter((card) => !excluded.value[card.uid])
      : cards.value.filter((card) => !banned.value[card.uid])
    await props.save(saved)
    // THIS IS SPARTA! (unlock 'sparta'): the server counts every card scanned and saved.
    if (saved.length && !isUnlockFound('sparta')) void $fetch('/api/unlocks/sparta', { method: 'POST', body: { count: saved.length } }).catch(() => {})
  } catch (error: any) {
    saveError.value = error?.data?.statusMessage ?? error?.statusMessage ?? error?.message ?? 'The cards could not be added.'
  } finally {
    saving.value = false
  }
}

onMounted(() => {
  void initLeagueSettings()
  closeButton.value?.focus()
  startCamera()
  startOcr()
  startNames()
  clockTimer = setInterval(() => { clock.value = Date.now() }, 300)
})

onBeforeUnmount(() => {
  closed = true
  singleLoop?.stop()
  sweepLoop?.stop()
  clearTimeout(flashTimer)
  clearTimeout(torchNoteTimer)
  clearTimeout(rescanTimer)
  clearTimeout(debugTapTimer)
  clearInterval(clockTimer)
  disposeCardDetector()
  recognizer.value?.dispose()
  recognizer.value = null
  tuner?.stop()
  tuner = null
  stream?.getTracks().forEach((track) => track.stop())
  stream = null
  void audio?.close().catch(() => {})
  // Phones are short on memory: the engine is loaded again (from cache) next time.
  disposeOcr()
})
</script>

<style lang="scss" scoped>
.card-scanner {
  position: fixed;
  inset: 0;
  z-index: 10001;
  display: grid;
  place-items: center;
  overflow: hidden;
  background: #000;
  color: $color-text;
}

.card-scanner__video {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

// A card's shape, centered; everything around it is dimmed. Leaves room for the panel below.
.card-scanner__guide {
  position: relative;
  width: min(78vw, calc(64vh * 63 / 88));
  aspect-ratio: 63 / 88;
  margin-bottom: 12vh;
  border: 2px solid rgba($color-accent, 0.85);
  border-radius: 4.5% / 3.2%;
  box-shadow: 0 0 0 100vmax rgba(0, 0, 0, 0.55);
  pointer-events: none;
  transition: border-color 0.2s ease, box-shadow 0.2s ease;

  &--reading {
    border-color: $color-accent-light;
  }

  &--hit {
    border-color: $color-secondary;
    box-shadow:
      0 0 0 100vmax rgba(0, 0, 0, 0.55),
      0 0 40px rgba($color-secondary, 0.55);
  }
}

.card-scanner__band {
  position: absolute;
  border: 1px dashed rgba($color-accent, 0.6);
  border-radius: 3px;
}

.card-scanner__bar {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  display: flex;
  align-items: center;
  gap: $spacing-3;
  padding: max($spacing-3, env(safe-area-inset-top)) $spacing-4 $spacing-3;
  background: linear-gradient(180deg, rgba(6, 5, 5, 0.85), rgba(6, 5, 5, 0.4) 70%, transparent);
}

// Named for screen readers only.
.card-scanner__title {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}

// The mode switch: dark plate on a gilt hairline; the chosen mode a blood-red plate with gilt lettering.
.card-scanner__modes {
  display: inline-flex;
  gap: 2px;
  padding: 2px;
  border: 1px solid rgba($color-accent, 0.35);
  background: rgba(6, 5, 5, 0.78);
  box-shadow: $shadow-md;
}

.card-scanner__mode {
  padding: 8px 14px;
  border: 1px solid transparent;
  background: transparent;
  color: $color-text-muted;
  cursor: pointer;
  @include ui-label(0.64rem);
  letter-spacing: 0.16em;
  transition: color $transition-fast, background $transition-fast, border-color $transition-fast;

  &:hover {
    color: $color-accent-light;
  }

  &--active,
  &--active:hover {
    border-color: rgba($color-primary-light, 0.45);
    background: linear-gradient(180deg, #7a0b0b, #4a0606);
    color: $color-accent;
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.08);
  }

  &:focus-visible {
    outline: 1px solid $color-accent;
    outline-offset: -3px;
  }
}

// Sweep: outlines of the cards found, over the video (same box as the video element).
.card-scanner__outlines {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  overflow: visible;
  pointer-events: none;
}

.card-scanner__outline {
  --outline: rgba(255, 255, 255, 0.75);

  polygon {
    fill: none;
    stroke: var(--outline);
    stroke-width: 2.5;
    stroke-linejoin: round;
    filter: drop-shadow(0 0 2px rgba(0, 0, 0, 0.8));
  }

  text {
    fill: var(--outline);
    font-family: $font-family-ui;
    font-size: 12px;
    font-weight: $font-weight-semibold;
    paint-order: stroke;
    stroke: rgba(0, 0, 0, 0.85);
    stroke-width: 3px;
  }

  // Debug: what the OCR read on a card whose name was not recognised.
  .card-scanner__outline-read {
    font-style: italic;
    font-weight: $font-weight-normal;
    opacity: 0.85;
  }

  // Found, name not read (yet): a thin dashed line.
  &--card polygon {
    stroke-width: 1.5;
    stroke-dasharray: 6 5;
  }

  &--seen {
    --outline: #{$color-accent-light};
  }

  &--counted {
    --outline: #{$color-secondary};
  }
}

.card-scanner__actions {
  display: flex;
  gap: $spacing-2;
  flex-shrink: 0;
  margin-left: auto;
}

.card-scanner__round {
  display: grid;
  place-items: center;
  width: 38px;
  height: 38px;
  border: 1px solid rgba($color-accent, 0.35);
  border-radius: $border-radius-full;
  background: rgba(6, 5, 5, 0.78);
  color: $color-accent;
  font-size: 0.95rem;
  cursor: pointer;
  box-shadow: $shadow-md;
  transition: color $transition-fast, border-color $transition-fast, filter $transition-fast;

  &:hover,
  &:focus-visible {
    border-color: $color-accent;
    color: $color-accent-light;
    outline: none;
  }

  // The light is on: a blood-red plate, like the chosen mode.
  &--on {
    border-color: rgba($color-primary-light, 0.6);
    background: linear-gradient(180deg, #7a0b0b, #4a0606);
    color: $color-accent;

    &:hover,
    &:focus-visible {
      color: $color-accent-light;
      filter: brightness(1.2);
    }
  }
}

.card-scanner__rescan {
  position: absolute;
  top: calc(max(#{$spacing-3}, env(safe-area-inset-top)) + 52px);
  left: 50%;
  display: flex;
  align-items: center;
  gap: $spacing-3;
  width: min(30rem, calc(100vw - 2rem));
  padding: $spacing-2 $spacing-3;
  border: 1px solid rgba($color-accent, 0.5);
  background: rgba(6, 5, 5, 0.9);
  font-size: $font-size-sm;
  transform: translateX(-50%);

  img {
    width: 32px;
    aspect-ratio: 63 / 88;
    object-fit: cover;
    border-radius: 2px;
  }

  span {
    flex: 1;
  }
}

.card-scanner__panel {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  display: flex;
  flex-direction: column;
  gap: $spacing-2;
  padding: $spacing-6 $spacing-4 max($spacing-4, env(safe-area-inset-bottom));
  background: linear-gradient(0deg, rgba(6, 5, 5, 0.92) 60%, transparent);
}

.card-scanner__status {
  font-size: $font-size-sm;
  text-align: center;
  user-select: none; // Five quick taps switch the debug lines.

  &--error {
    color: $color-danger;
  }
}

.card-scanner__debug {
  color: $color-text-muted;
  font-family: monospace;
  font-size: 0.7rem;
  text-align: center;
  word-break: break-all;
}

.card-scanner__debug-switch {
  padding: 0 0.4rem;
  border: 1px solid currentColor;
  border-radius: 0.25rem;
  background: none;
  color: inherit;
  font: inherit;

  &[aria-pressed='true'] {
    color: $color-text;
  }
}

.card-scanner__tray {
  display: flex;
  align-items: center;
  gap: $spacing-3;
  width: min(36rem, 100%);
  margin: 0 auto;
}

// Booster of the starting display: "x / y cards scanned", green once complete, red past it.
.card-scanner__booster {
  display: flex;
  align-items: center;
  gap: $spacing-3;
  width: min(36rem, 100%);
  margin: 0 auto;
  padding: 6px 10px;
  border: 1px solid rgba($color-accent, 0.45);
  background: rgba(3, 3, 3, 0.8);
  transition: border-color 0.2s ease;

  > span {
    flex: 1;
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    column-gap: $spacing-2;
    min-width: 0;
  }

  strong {
    font-family: $font-family-ui;
    font-size: $font-size-sm;
    font-variant-numeric: tabular-nums;
  }

  small {
    color: $color-text-muted;
    font-size: $font-size-xs;
  }

  &--complete {
    border-color: $color-secondary;

    strong {
      color: $color-secondary;
    }
  }

  &--over {
    border-color: rgba($color-danger, 0.6);

    strong {
      color: $color-danger;
    }
  }
}

.card-scanner__last {
  flex: 1;
  display: flex;
  align-items: center;
  gap: $spacing-2;
  min-width: 0;
  padding: 6px;
  border: 1px solid $border-color-strong;
  background: rgba(3, 3, 3, 0.8);
  transition: border-color 0.2s ease;

  &--new {
    border-color: $color-secondary;
  }

  img {
    width: 34px;
    aspect-ratio: 63 / 88;
    object-fit: cover;
    border-radius: 2px;
  }
}

// A card from a banned set: recognised, shown in grey with a stamp, never added.
.card-scanner__last-art {
  position: relative;
  display: inline-flex;
  flex: none;
}

.card-scanner__last--banned {
  border-color: rgba($color-danger, 0.6);

  img {
    filter: grayscale(1) brightness(0.75);
  }
}

.card-scanner__banned-stamp {
  position: absolute;
  top: 50%;
  left: 50%;
  padding: 1px 3px;
  border: 1px solid $color-danger;
  background: rgba(0, 0, 0, 0.7);
  color: $color-danger;
  font-family: $font-family-ui;
  font-size: 0.5rem;
  font-weight: $font-weight-bold;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  transform: translate(-50%, -50%) rotate(-18deg);
  pointer-events: none;
}

.card-scanner__last-text .card-scanner__banned-text {
  color: $color-danger;
}

.card-scanner__last-text {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-width: 0;

  strong,
  small {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  strong {
    font-family: $font-family-ui;
    font-size: $font-size-sm;
  }

  small {
    color: $color-text-muted;
    font-size: $font-size-xs;
  }
}

.card-scanner__hint {
  flex: 1;
  color: $color-text-muted;
  font-size: $font-size-xs;
}

// Cards read but not confirmed: one button each, in the amber of their outline.
.card-scanner__pending {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: $spacing-2;
}

.card-scanner__pending-button {
  max-width: 100%;
  padding: 9px 14px;
  border: 1px solid rgba($color-accent, 0.7);
  background: rgba($color-accent, 0.12);
  color: $color-accent-light;
  font-family: $font-family-ui;
  font-size: $font-size-sm;
  font-weight: $font-weight-semibold;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  cursor: pointer;

  &:hover,
  &:focus-visible {
    background: rgba($color-accent, 0.24);
    outline: none;
  }

  span {
    margin-right: 4px;
  }
}

.card-scanner__chip-button {
  flex-shrink: 0;
  padding: 6px 9px;
  border: 1px solid $border-color-strong;
  background: transparent;
  color: $color-text-muted;
  cursor: pointer;
  @include ui-label(0.6rem);

  &:hover:not(:disabled),
  &:focus-visible {
    border-color: $color-accent;
    color: $color-accent;
    outline: none;
  }

  &:disabled {
    cursor: default;
    opacity: 0.45;
  }
}

// The main action: the app's blood-red plate with gilt lettering.
.card-scanner__done {
  flex-shrink: 0;
  padding: 12px 20px;
  @include button-major(0.72rem, 0.16em);

  &:focus-visible {
    outline: none;
  }
}
</style>
