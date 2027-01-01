// Camera settings the page may ask for beyond the light: focus and exposure. Chrome on
// Android (and with it the app's WebView) offers them on the camera's track once it runs;
// where a browser or a camera offers none, nothing is changed.
//
// Focus: continuous, where the camera has it. Most phones start that way, some do not.
//
// Exposure: the camera's own, unless "short exposure" is switched on. A camera left to
// itself lengthens the exposure in a dim room (1/30 s and longer), and a phone moved over
// cards then blurs them. With short exposure the page fixes the time at 1/100 s and steers
// the sensitivity (ISO) itself by how bright the picture is. 1/100 s, and 1/50 s when that
// is too dark, are whole half-waves of 50 Hz mains: lamps do not put stripes in the
// picture at these times (they would at 60 Hz; the league plays in Germany). If the
// picture stays too dark even so, the camera gets its own exposure back.
//
// No imports, so that Node can run the steering against a made-up camera.

type Range = { min: number, max: number, step?: number }

interface Capabilities {
  focusMode?: string[]
  exposureMode?: string[]
  /** In units of 100 microseconds. */
  exposureTime?: Range
  iso?: Range
}

interface Settings {
  focusMode?: string
  exposureMode?: string
  exposureTime?: number
  iso?: number
}

/** The part of a camera track used here (a MediaStreamTrack fits). */
export interface TunableTrack {
  getCapabilities?: () => unknown
  getSettings: () => unknown
  applyConstraints: (constraints: any) => Promise<void>
}

export interface CameraTuner {
  /**
   * What is set here, to go along whenever the light is switched: older Chrome reads only
   * one set of such settings per request, so a request for the light alone may drop them.
   */
  settings: () => Record<string, unknown>
  setShortExposure: (on: boolean) => Promise<void>
  /** The light was switched: a short exposure given up as too dark is tried again. */
  lightChanged: () => void
  stop: () => void
}

export interface CameraTuningOptions {
  track: TunableTrack
  /** How bright the camera's picture is now (0–255), or null when there is none to look at. */
  brightness: () => number | null
  /** Whether the light is on: it is named in every request, so that none switches it off. */
  light: () => boolean
  /** Start with short exposure. */
  short: boolean
  /** What was set, in words, for the debug line. */
  onReport: (text: string) => void
  /** Milliseconds between two looks at the brightness. */
  interval?: number
}

/** 1/100 s, in the camera's units of 100 microseconds... */
const SHORT_TIME = 100
/** ...and 1/50 s, when the highest sensitivity is not enough at that. */
const LONG_TIME = 200
/** The brightness aimed at: about what cameras aim at themselves (middle grey). */
const TARGET = 115
/** Brightness this close to the aim (as a factor) is left alone. */
const DEADBAND = 1.15
/** One correction changes the exposure by this factor at most. */
const MAX_STEP = 2
/** Darker than this share of the aim with nothing left to raise, this many looks in a row: too dark. */
const DARK_SHARE = 0.45
const DARK_LOOKS = 3
const INTERVAL_MS = 400

const isRange = (value: unknown): value is Range =>
  typeof (value as Range | undefined)?.min === 'number' && typeof (value as Range).max === 'number' && (value as Range).max > 0
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value))
const toStep = (value: number, range: Range) => {
  const step = range.step && range.step > 0 ? range.step : 1
  return clamp(range.min + Math.round((value - range.min) / step) * step, range.min, range.max)
}

export function tuneCamera(options: CameraTuningOptions): CameraTuner {
  const { track } = options
  const capabilities = (track.getCapabilities?.() ?? {}) as Capabilities
  const settingsNow = () => (track.getSettings() ?? {}) as Settings

  const times = isRange(capabilities.exposureTime) ? capabilities.exposureTime : null
  const isos = isRange(capabilities.iso) ? capabilities.iso : null
  const canShort = Boolean(capabilities.exposureMode?.includes('manual') && times && isos)
  const shortTime = times ? clamp(SHORT_TIME, times.min, times.max) : SHORT_TIME
  const longTime = times ? clamp(LONG_TIME, times.min, times.max) : LONG_TIME
  /** Exposure is counted as time × sensitivity; these are the least and the most there is. */
  const least = times && isos ? times.min * isos.min : 0
  const most = isos ? longTime * isos.max : 0

  let focus = 'not offered'
  let focusMode: string | undefined
  let exposure = 'auto'
  /** The time and sensitivity set now, while the exposure is the page's. */
  let manual: { time: number, iso: number } | null = null
  /** The exposure was the page's at some point: handing it back has to be said. */
  let touched = false
  let amount = 0
  let wanted = false
  let gaveUp = false
  let darkLooks = 0
  let busy = false
  let stopped = false
  let timer: ReturnType<typeof setInterval> | undefined

  function report() {
    if (!stopped) options.onReport(`focus ${focus} · exposure ${exposure}`)
  }

  function settings() {
    const set: Record<string, unknown> = {}
    if (focusMode) set.focusMode = focusMode
    if (manual) Object.assign(set, { exposureMode: 'manual', exposureTime: manual.time, iso: manual.iso })
    else if (touched && capabilities.exposureMode?.includes('continuous')) set.exposureMode = 'continuous'
    return set
  }

  async function apply() {
    const set = settings()
    if (options.light()) set.torch = true
    if (Object.keys(set).length) await track.applyConstraints({ advanced: [set] })
  }

  /** The short time with whatever sensitivity makes up the amount; longer or shorter only where that runs out. */
  function split(total: number) {
    let time = shortTime
    let iso = total / time
    if (iso > isos!.max) {
      time = longTime
      iso = total / time
    } else if (iso < isos!.min) {
      iso = isos!.min
      time = total / iso
    }
    return { time: toStep(time, times!), iso: toStep(iso, isos!) }
  }

  async function toAuto(text: string) {
    clearInterval(timer)
    timer = undefined
    manual = null
    exposure = text
    try {
      await apply()
    } catch (error) {
      exposure = `${text}, handing back failed ${(error as Error)?.name ?? ''}`
    }
    report()
  }

  /** Sets the amount. False when the camera did not take it (the exposure is its own again then). */
  async function setManual() {
    manual = split(amount)
    touched = true
    try {
      await apply()
    } catch (error) {
      await toAuto(`auto (short failed ${(error as Error)?.name ?? ''})`)
      return false
    }
    // A setting the camera cannot meet is ignored without an error: check that it took.
    const mode = settingsNow().exposureMode
    if (mode !== undefined && mode !== 'manual') {
      await toAuto('auto (short not taken)')
      return false
    }
    exposure = `short ${manual.time / 10} ms iso ${manual.iso}`
    report()
    return true
  }

  async function steer() {
    if (busy || stopped || !manual) return
    const level = options.brightness()
    if (level === null) return
    busy = true
    try {
      if (amount >= most * 0.999 && level < TARGET * DARK_SHARE) {
        if (++darkLooks >= DARK_LOOKS) {
          gaveUp = true
          await toAuto('auto (too dark for short)')
          return
        }
      } else {
        darkLooks = 0
      }
      const factor = clamp(TARGET / Math.max(level, 4), 1 / MAX_STEP, MAX_STEP)
      if (factor < DEADBAND && factor > 1 / DEADBAND) return
      const next = clamp(amount * factor, least, most)
      if (next === amount) return
      amount = next
      await setManual()
    } finally {
      busy = false
    }
  }

  async function setShortExposure(on: boolean) {
    wanted = on
    gaveUp = false
    if (stopped) return
    if (!on) {
      if (manual) await toAuto('auto')
      else if (exposure !== 'auto') { exposure = 'auto'; report() }
      return
    }
    if (!canShort) {
      exposure = 'auto (short not offered)'
      report()
      return
    }
    if (manual) return
    // Start from the camera's own exposure where it tells it, else from the middle sensitivity.
    const now = settingsNow()
    const own = (now.exposureTime ?? 0) > 0 && (now.iso ?? 0) > 0 ? now.exposureTime! * now.iso! : 0
    amount = clamp(own || shortTime * Math.sqrt(Math.max(isos!.min, 1) * isos!.max), least, most)
    darkLooks = 0
    if (await setManual() && !stopped) timer = setInterval(() => { void steer() }, options.interval ?? INTERVAL_MS)
  }

  async function start() {
    const modes = capabilities.focusMode ?? []
    if (modes.includes('continuous')) {
      focusMode = 'continuous'
      if (settingsNow().focusMode === 'continuous') {
        focus = 'continuous'
      } else {
        try {
          await apply()
          const now = settingsNow().focusMode
          focus = now === undefined || now === 'continuous' ? 'continuous (set)' : `${now} (continuous not taken)`
        } catch (error) {
          focusMode = undefined
          focus = `set failed ${(error as Error)?.name ?? ''}`
        }
      }
    } else if (modes.length) {
      focus = `${modes.join('/')} only`
    }
    report()
    if (options.short) await setShortExposure(true)
  }

  void start()

  return {
    settings,
    setShortExposure,
    lightChanged() {
      if (wanted && gaveUp && !manual) void setShortExposure(true)
    },
    stop() {
      stopped = true
      clearInterval(timer)
    },
  }
}

/** How bright the middle of a video's picture is (0–255), or null while it shows none. */
export function brightnessOf(video: HTMLVideoElement): () => number | null {
  const SIDE = 32
  let context: CanvasRenderingContext2D | null = null
  return () => {
    const { videoWidth: width, videoHeight: height } = video
    if (video.paused || video.readyState < 2 || !width || !height) return null
    if (!context) {
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = SIDE
      context = canvas.getContext('2d', { willReadFrequently: true })
      if (!context) return null
    }
    // The middle, where the cards are: a dark table around them should not decide.
    context.drawImage(video, width * 0.2, height * 0.2, width * 0.6, height * 0.6, 0, 0, SIDE, SIDE)
    const { data } = context.getImageData(0, 0, SIDE, SIDE)
    let sum = 0
    for (let at = 0; at < data.length; at += 4) sum += 0.299 * data[at]! + 0.587 * data[at + 1]! + 0.114 * data[at + 2]!
    return sum / (SIDE * SIDE)
  }
}
