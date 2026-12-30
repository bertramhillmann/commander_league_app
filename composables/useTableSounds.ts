// Small sound effects for Play and the online table, made in the browser with Web Audio: no
// sound files to load. Browsers only let a page make sound once it was clicked or a key was
// pressed there, so anything before that stays silent.

// Where the table keeps your own view settings, sound on or off and its volume among them.
export const TABLE_VIEW_KEY = 'lcl-table-view'

type Voice = { audio: AudioContext, out: GainNode, noise: AudioBuffer }

// A sound output in a window: the Play tab, the table, or the waiting tab Play opens.
// It belongs to that window, so a click there is what allows it to play.
function createVoice(view: Window): Voice | undefined {
  const scope = view as Window & { AudioContext?: typeof AudioContext, webkitAudioContext?: typeof AudioContext }
  const Context = scope.AudioContext ?? scope.webkitAudioContext
  if (!Context) return undefined
  const audio = new Context()
  const out = audio.createGain()
  out.connect(audio.destination)
  // One second of white noise: swooshes, riffles and clicks are filtered slices of it.
  const noise = audio.createBuffer(1, audio.sampleRate, audio.sampleRate)
  const samples = noise.getChannelData(0)
  for (let index = 0; index < samples.length; index++) samples[index] = Math.random() * 2 - 1
  return { audio, out, noise }
}

// A slice of filtered noise with a quick rise and a fall.
function hiss({ audio, out, noise }: Voice, at: number, length: number, peak: number, filter: { type: BiquadFilterType, from: number, to?: number, q?: number }) {
  const source = audio.createBufferSource()
  source.buffer = noise
  const band = audio.createBiquadFilter()
  band.type = filter.type
  band.Q.value = filter.q ?? 1
  band.frequency.setValueAtTime(filter.from, at)
  if (filter.to) band.frequency.exponentialRampToValueAtTime(filter.to, at + length * 0.8)
  const gain = audio.createGain()
  const rise = Math.min(0.04, length * 0.25)
  gain.gain.setValueAtTime(0.0001, at)
  gain.gain.exponentialRampToValueAtTime(peak, at + rise)
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length)
  source.connect(band).connect(gain).connect(out)
  source.start(at, Math.random() * (noise.duration - length - 0.01), length + 0.01)
}

// A plain note that rings out, sliding to another pitch if given one.
function tone({ audio, out }: Voice, at: number, frequency: number, length: number, peak: number, type: OscillatorType = 'sine', to?: number) {
  const oscillator = audio.createOscillator()
  oscillator.type = type
  oscillator.frequency.setValueAtTime(frequency, at)
  if (to) oscillator.frequency.exponentialRampToValueAtTime(to, at + length * 0.7)
  const gain = audio.createGain()
  gain.gain.setValueAtTime(0.0001, at)
  gain.gain.exponentialRampToValueAtTime(peak, at + 0.008)
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length)
  oscillator.connect(gain).connect(out)
  oscillator.start(at)
  oscillator.stop(at + length + 0.02)
}

// A sung or moaned note: a buzzing tone shaped into a vowel by its formants (centre
// frequency and weight), swelling in and fading out, with a slight waver if given one.
type VoiceShape = {
  formants: Array<[number, number]>
  attack: number
  release: number
  type?: OscillatorType
  // The pitch it slides to by the end.
  to?: number
  // Waver speed in Hz and depth in Hz.
  vibrato?: [number, number]
  q?: number
}
function sing({ audio, out }: Voice, at: number, frequency: number, length: number, peak: number, shape: VoiceShape) {
  const oscillator = audio.createOscillator()
  oscillator.type = shape.type ?? 'sawtooth'
  oscillator.frequency.setValueAtTime(frequency, at)
  if (shape.to) oscillator.frequency.exponentialRampToValueAtTime(shape.to, at + length)
  const envelope = audio.createGain()
  envelope.gain.setValueAtTime(0.0001, at)
  envelope.gain.exponentialRampToValueAtTime(peak, at + shape.attack)
  envelope.gain.setValueAtTime(peak, at + Math.max(shape.attack, length - shape.release))
  envelope.gain.exponentialRampToValueAtTime(0.0001, at + length)
  for (const [centre, weight] of shape.formants) {
    const band = audio.createBiquadFilter()
    band.type = 'bandpass'
    band.frequency.value = centre
    band.Q.value = shape.q ?? 6
    const level = audio.createGain()
    level.gain.value = weight
    oscillator.connect(band).connect(level).connect(envelope)
  }
  envelope.connect(out)
  if (shape.vibrato) {
    const lfo = audio.createOscillator()
    lfo.frequency.value = shape.vibrato[0]
    const depth = audio.createGain()
    depth.gain.value = shape.vibrato[1]
    lfo.connect(depth).connect(oscillator.frequency)
    lfo.start(at)
    lfo.stop(at + length + 0.05)
  }
  oscillator.start(at)
  oscillator.stop(at + length + 0.05)
}

// Your sound settings from the table, which Play follows too: on at 60% unless you changed it.
function savedLevel(view: Window) {
  try {
    const saved = JSON.parse(view.localStorage.getItem(TABLE_VIEW_KEY) ?? '{}')
    if (saved.sounds === false) return 0
    return typeof saved.soundVolume === 'number' ? Math.min(1, Math.max(0, saved.soundVolume)) : 0.6
  } catch {
    return 0.6
  }
}

// ── Sounds outside the table: one output per window ─────────────────────────

const voices = new WeakMap<Window, Voice>()
const here = () => (import.meta.client ? window : undefined)

// Makes the window's sound output, or wakes it. Only works during a click or key press there.
export function unlockSounds(view: Window | null | undefined = here()) {
  if (!view) return undefined
  let voice = voices.get(view)
  if (!voice) {
    voice = createVoice(view)
    if (!voice) return undefined
    voices.set(view, voice)
  }
  if (voice.audio.state === 'suspended') void voice.audio.resume().catch(() => {})
  return voice
}

// The window's output at your saved volume, or nothing while sound is off.
function voiceAt(voice: Voice | undefined, view: Window) {
  const level = savedLevel(view)
  if (!voice || !level) return undefined
  voice.out.gain.value = level
  return voice
}

// A latch snapping shut: a light click, then a heavier clunk with a short metal ring.
// Call it from the click that made the choice, with the window that was clicked.
export function playLockSound(view: Window | null | undefined = here()) {
  if (!view) return
  const voice = voiceAt(unlockSounds(view), view)
  if (!voice) return
  const now = voice.audio.currentTime + 0.01
  hiss(voice, now, 0.014, 0.3, { type: 'highpass', from: 3200, q: 0.7 })
  const shut = now + 0.05
  tone(voice, shut, 190, 0.11, 0.55, 'sine', 70)
  hiss(voice, shut, 0.03, 0.45, { type: 'bandpass', from: 2400, q: 2.5 })
  tone(voice, shut, 2150, 0.09, 0.04, 'triangle')
}

// Something new for you: a small bell, two quick notes. It comes without a click, so it
// only sounds once the page was clicked or typed in (see unlockSounds).
export function playPingSound(view: Window | null | undefined = here()) {
  if (!view) return
  const voice = voiceAt(voices.get(view), view)
  if (!voice || voice.audio.state !== 'running') return
  const now = voice.audio.currentTime + 0.01
  for (const [index, frequency] of [987.77, 1318.51].entries()) {
    const at = now + index * 0.085
    const last = index === 1
    tone(voice, at, frequency, last ? 0.55 : 0.18, 0.16)
    tone(voice, at, frequency * 2.76, last ? 0.2 : 0.08, 0.025)
  }
}

// ── At the table ────────────────────────────────────────────────────────────

export type TableSoundSettings = { enabled: Ref<boolean>, volume: Ref<number> }

export function useTableSounds({ enabled, volume }: TableSoundSettings) {
  let voice: Voice | undefined
  const level = () => (enabled.value ? Math.min(1, Math.max(0, volume.value)) : 0)

  function unlock() {
    if (!voice) {
      voice = createVoice(window)
      if (!voice) return
      voice.out.gain.value = level()
    }
    if (voice.audio.state === 'suspended') void voice.audio.resume().catch(() => {})
  }
  watch([enabled, volume], () => {
    if (voice) voice.out.gain.setTargetAtTime(level(), voice.audio.currentTime, 0.02)
  })

  const GESTURES = ['pointerdown', 'keydown'] as const
  onMounted(() => {
    for (const type of GESTURES) window.addEventListener(type, unlock, { capture: true, passive: true })
  })
  onBeforeUnmount(() => {
    for (const type of GESTURES) window.removeEventListener(type, unlock, true)
    void voice?.audio.close().catch(() => {})
    voice = undefined
  })

  // The sound output, or nothing while sound is off or not allowed yet.
  function ready() {
    return voice && voice.audio.state === 'running' && level() ? voice : undefined
  }

  // A card slides off the library: a short swoosh. Several cards at once swoosh a few times.
  function draw(count = 1, quiet = false) {
    const out = ready()
    if (!out) return
    const now = out.audio.currentTime
    const times = Math.min(3, Math.max(1, count))
    for (let index = 0; index < times; index++) {
      hiss(out, now + index * 0.09, 0.2, quiet ? 0.22 : 0.4, { type: 'bandpass', from: 700, to: 3800, q: 0.9 })
    }
  }

  // Two riffles, in time with the deck's riffle animation: the halves fall together card by
  // card, then the deck is tapped square.
  function shuffle() {
    const out = ready()
    if (!out) return
    const now = out.audio.currentTime
    for (const start of [0.3, 0.92]) {
      const cards = 16
      for (let index = 0; index < cards; index++) {
        const at = now + start + 0.2 * Math.pow(index / cards, 0.85) + Math.random() * 0.006
        hiss(out, at, 0.018, 0.12 + Math.random() * 0.12, { type: 'highpass', from: 2200, q: 0.7 })
      }
      hiss(out, now + start + 0.23, 0.07, 0.3, { type: 'bandpass', from: 380, q: 1.4 })
    }
  }

  // A new turn: a bright rising chime when it is yours, a softer two notes for anyone else's.
  function turn(yours: boolean) {
    const out = ready()
    if (!out) return
    const now = out.audio.currentTime
    const notes = yours ? [659.25, 783.99, 1046.5] : [783.99, 587.33]
    notes.forEach((frequency, index) => {
      const at = now + index * (yours ? 0.11 : 0.14)
      const last = index === notes.length - 1
      tone(out, at, frequency, last ? 0.9 : 0.45, yours ? 0.3 : 0.16)
      tone(out, at, frequency * 2, last ? 0.5 : 0.25, yours ? 0.06 : 0.03, 'triangle')
    })
  }

  // Into the graveyard, kept subtle: a soft low thud, a faint breath sinking away and a
  // barely-there sigh underneath. Cards going in less than a second apart sound once.
  let lastMoan = -Infinity
  function graveyard() {
    const out = ready()
    if (!out) return
    const now = out.audio.currentTime
    if (now - lastMoan < 1) return
    lastMoan = now
    tone(out, now, 110, 0.35, 0.16, 'sine', 58)
    hiss(out, now + 0.02, 0.6, 0.07, { type: 'bandpass', from: 900, to: 260, q: 1.2 })
    sing(out, now + 0.05, 82, 0.7, 0.35, { formants: [[380, 1], [700, 0.4]], attack: 0.15, release: 0.4, to: 70, vibrato: [4, 1.5], q: 5 })
  }

  // Life lost: a dull hit with a scrape. Bigger losses hit harder.
  function wound(amount: number) {
    const out = ready()
    if (!out) return
    const now = out.audio.currentTime
    const force = Math.min(1, 0.55 + amount * 0.05)
    tone(out, now, 170, 0.24, 0.6 * force, 'sine', 45)
    hiss(out, now, 0.13, 0.35 * force, { type: 'bandpass', from: 1800, to: 550, q: 1.2 })
    tone(out, now + 0.01, 92, 0.16, 0.12 * force, 'square', 60)
  }

  // Life gained: soft rising bells over a warm note, with a breath of sparkle.
  function heal(amount: number) {
    const out = ready()
    if (!out) return
    const now = out.audio.currentTime
    const notes = [1046.5, 1318.51, 1567.98, 2093].slice(0, amount >= 5 ? 4 : 3)
    notes.forEach((frequency, index) => tone(out, now + index * 0.065, frequency, 0.55, 0.09))
    tone(out, now, 523.25, 0.7, 0.07)
    hiss(out, now + 0.05, 0.6, 0.04, { type: 'highpass', from: 5500, q: 0.7 })
  }

  // A commander leaves the command zone: a choir swells into a major chord, lowest voice
  // first, over a deep hum, and a shimmer rises at the end.
  function summon() {
    const out = ready()
    if (!out) return
    const now = out.audio.currentTime
    const ah: VoiceShape = { formants: [[750, 1], [1150, 0.6], [2600, 0.12]], attack: 0.5, release: 0.9, q: 6 }
    ;[220, 329.63, 440, 554.37].forEach((frequency, index) => {
      const at = now + index * 0.08
      for (const detune of [0.996, 1.004]) {
        sing(out, at, frequency * detune, 2.2, 0.5, { ...ah, vibrato: [4.8 + index * 0.2, frequency * 0.006] })
      }
    })
    sing(out, now, 110, 2.3, 0.25, { formants: [[110, 1]], attack: 0.6, release: 1, type: 'sine', q: 0.7 })
    hiss(out, now + 0.5, 1.4, 0.04, { type: 'highpass', from: 6000, q: 0.7 })
  }

  // A card put down on the battlefield: a light snap and a soft tap on the felt.
  function flick(quiet = false) {
    const out = ready()
    if (!out) return
    const now = out.audio.currentTime
    const level = quiet ? 0.55 : 1
    hiss(out, now, 0.012, 0.35 * level, { type: 'highpass', from: 3000, q: 0.7 })
    hiss(out, now + 0.006, 0.05, 0.25 * level, { type: 'bandpass', from: 900, q: 1.5 })
  }

  // Cards taken off the library to scry or surveil: a short whoosh rising in pitch.
  function zoom() {
    const out = ready()
    if (!out) return
    const now = out.audio.currentTime
    hiss(out, now, 0.22, 0.28, { type: 'bandpass', from: 400, to: 5000, q: 1.4 })
    tone(out, now, 320, 0.22, 0.05, 'sine', 1900)
  }

  // A card being ripped: fibres snapping in a crackle over a papery hiss.
  function rip(out: Voice, at: number, length: number, snaps: number, from: number, to: number, peak: number) {
    hiss(out, at, length, peak * 0.45, { type: 'bandpass', from, to, q: 0.9 })
    for (let index = 0; index < snaps; index++) {
      const share = Math.pow(Math.random(), 0.8)
      const pitch = from * Math.pow(to / from, share) * (0.8 + Math.random() * 0.4)
      hiss(out, at + share * length, 0.006 + Math.random() * 0.012, peak * (0.4 + Math.random() * 0.6), { type: 'bandpass', from: pitch, q: 2 })
    }
  }
  // Three ways a card tears, one picked at random each time.
  const TEARS: Array<(out: Voice, now: number) => void> = [
    // One quick rip.
    (out, now) => rip(out, now, 0.26, 28, 900, 3200, 0.5),
    // A slow tear that gives way with a snap at the end.
    (out, now) => {
      rip(out, now, 0.55, 34, 700, 1900, 0.38)
      hiss(out, now + 0.55, 0.04, 0.5, { type: 'highpass', from: 2500, q: 0.8 })
    },
    // Torn twice, the second rip shorter and higher.
    (out, now) => {
      rip(out, now, 0.14, 14, 800, 2400, 0.48)
      rip(out, now + 0.22, 0.12, 12, 1300, 3800, 0.5)
    },
  ]
  function tear() {
    const out = ready()
    if (!out) return
    TEARS[Math.floor(Math.random() * TEARS.length)]!(out, out.audio.currentTime)
  }

  // Wakes the sound output without waiting for a click: some browsers allow it, others keep it
  // asleep until the page is clicked. Says whether sound can be heard now.
  async function prime(wait = 300) {
    unlock()
    if (!voice || !level()) return false
    if (voice.audio.state !== 'running') {
      await Promise.race([voice.audio.resume().catch(() => {}), new Promise(resolve => setTimeout(resolve, wait))])
    }
    return Boolean(ready())
  }

  // The sounds of the fight intro, on a line of their own so a skip silences everything
  // still to come at once. Nothing while sound is off or not allowed yet.
  function stage() {
    const base = ready()
    if (!base) return undefined
    const bus = base.audio.createGain()
    bus.connect(base.out)
    const out: Voice = { ...base, out: bus }
    const now = () => out.audio.currentTime + 0.005

    return {
      // Air cut by a fist on its way in.
      whoosh() {
        const at = now()
        hiss(out, at, 0.22, 0.32, { type: 'bandpass', from: 500, to: 3400, q: 1.3 })
      },
      // A fist landing: a deep thump, a slap of noise and a crack on top. Heavy ones hit lower and longer.
      punch(heavy = false) {
        const at = now()
        tone(out, at, heavy ? 150 : 200, heavy ? 0.42 : 0.24, heavy ? 1 : 0.75, 'sine', heavy ? 36 : 55)
        tone(out, at, heavy ? 82 : 110, heavy ? 0.2 : 0.12, heavy ? 0.3 : 0.2, 'square', 38)
        hiss(out, at, heavy ? 0.22 : 0.12, heavy ? 0.95 : 0.7, { type: 'lowpass', from: 2600, to: 380, q: 0.9 })
        hiss(out, at, 0.03, heavy ? 0.7 : 0.5, { type: 'highpass', from: 2400, q: 0.7 })
      },
      // VS stamped down: a heavy hit on an anvil, its clang ringing out.
      slam() {
        const at = now()
        tone(out, at, 120, 0.5, 0.9, 'sine', 40)
        hiss(out, at, 0.16, 0.8, { type: 'bandpass', from: 1500, to: 500, q: 1 })
        for (const [frequency, peak] of [[523, 0.09], [1347, 0.06], [2211, 0.04], [3170, 0.025]] as const) {
          tone(out, at + 0.004, frequency, 0.9, peak, 'triangle', frequency * 0.985)
        }
      },
      // FIGHT: an explosion under a distorted power chord.
      fight() {
        const at = now()
        tone(out, at, 130, 1.1, 1.1, 'sine', 28)
        hiss(out, at, 0.95, 1, { type: 'lowpass', from: 3600, to: 90, q: 0.7 })
        hiss(out, at, 0.05, 0.8, { type: 'highpass', from: 2000, q: 0.7 })
        for (const frequency of [82.41, 123.47, 164.81]) {
          for (const detune of [0.995, 1.005]) tone(out, at + 0.02, frequency * detune, 1.3, 0.075, 'sawtooth')
          tone(out, at + 0.02, frequency, 1.2, 0.05, 'square')
        }
      },
      // The fire behind it all: a low rumble with crackling sparks, for this many seconds.
      roar(seconds: number) {
        const at = now()
        for (let start = 0; start < seconds; start += 0.45) {
          hiss(out, at + start, 0.9, 0.14, { type: 'lowpass', from: 420 + Math.random() * 160, to: 220, q: 0.6 })
        }
        const crackles = Math.round(seconds * 14)
        for (let index = 0; index < crackles; index++) {
          hiss(out, at + Math.random() * seconds, 0.006 + Math.random() * 0.01, 0.08 + Math.random() * 0.16, { type: 'highpass', from: 1800 + Math.random() * 2500, q: 0.7 })
        }
      },
      // Fades out whatever is still to come.
      stop() {
        bus.gain.setTargetAtTime(0.0001, out.audio.currentTime, 0.06)
        setTimeout(() => bus.disconnect(), 800)
      },
    }
  }

  // Emotes, kept small so a lively table does not get noisy: a soft blip for a reaction, two
  // sharp notes for "Wait!", a wet thud for a tomato landing, and a dry tick for a ping.
  // Emotes less than 150 ms apart sound once.
  let lastEmote = -Infinity
  function emote(kind: 'pop' | 'wait' | 'splat' | 'ping') {
    const out = ready()
    if (!out) return
    const now = out.audio.currentTime
    if (kind !== 'wait' && now - lastEmote < 0.15) return
    lastEmote = now
    if (kind === 'pop') {
      tone(out, now, 880, 0.12, 0.08, 'sine', 1320)
    } else if (kind === 'wait') {
      for (const [index, frequency] of [523.25, 784].entries()) {
        tone(out, now + index * 0.1, frequency, 0.18, 0.22, 'square')
        tone(out, now + index * 0.1, frequency / 2, 0.18, 0.12, 'triangle')
      }
    } else if (kind === 'splat') {
      tone(out, now, 180, 0.18, 0.2, 'sine', 70)
      hiss(out, now, 0.25, 0.3, { type: 'lowpass', from: 1800, to: 300, q: 0.8 })
    } else {
      tone(out, now, 1567.98, 0.08, 0.07, 'triangle')
      tone(out, now + 0.07, 2093, 0.1, 0.05, 'triangle')
    }
  }

  // Your turn ran past the turn timer: three soft falling notes, a reminder rather than an alarm.
  function timeUp() {
    const out = ready()
    if (!out) return
    const now = out.audio.currentTime
    ;[659.25, 587.33, 493.88].forEach((frequency, index) => tone(out, now + index * 0.16, frequency, 0.4, 0.14, 'triangle'))
  }

  return { draw, shuffle, turn, graveyard, wound, heal, summon, flick, zoom, tear, prime, stage, emote, timeUp }
}

export type IntroStage = NonNullable<ReturnType<ReturnType<typeof useTableSounds>['stage']>>
