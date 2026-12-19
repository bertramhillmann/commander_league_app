// Small sound effects for the online table, made in the browser with Web Audio: no sound files
// to load. Browsers only let a page make sound once it was clicked or a key was pressed there,
// so the sound starts with your first click at the table; anything before that stays silent.

export type TableSoundSettings = { enabled: Ref<boolean>, volume: Ref<number> }

export function useTableSounds({ enabled, volume }: TableSoundSettings) {
  let context: AudioContext | undefined
  let output: GainNode | undefined
  let noise: AudioBuffer | undefined

  function unlock() {
    if (!context) {
      const Context = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!Context) return
      context = new Context()
      output = context.createGain()
      output.gain.value = level()
      output.connect(context.destination)
      // One second of white noise: swooshes and riffles are filtered slices of it.
      noise = context.createBuffer(1, context.sampleRate, context.sampleRate)
      const samples = noise.getChannelData(0)
      for (let index = 0; index < samples.length; index++) samples[index] = Math.random() * 2 - 1
    }
    if (context.state === 'suspended') void context.resume().catch(() => {})
  }

  const level = () => (enabled.value ? Math.min(1, Math.max(0, volume.value)) : 0)
  watch([enabled, volume], () => {
    if (output && context) output.gain.setTargetAtTime(level(), context.currentTime, 0.02)
  })

  const GESTURES = ['pointerdown', 'keydown'] as const
  onMounted(() => {
    for (const type of GESTURES) window.addEventListener(type, unlock, { capture: true, passive: true })
  })
  onBeforeUnmount(() => {
    for (const type of GESTURES) window.removeEventListener(type, unlock, true)
    void context?.close().catch(() => {})
    context = undefined
  })

  // The audio clock, or nothing while sound is off or not allowed yet.
  function ready() {
    if (!context || !output || !noise || context.state !== 'running' || !level()) return undefined
    return { audio: context, out: output, buffer: noise }
  }

  // A slice of filtered noise with a quick rise and a fall.
  function hiss(at: number, length: number, peak: number, filter: { type: BiquadFilterType, from: number, to?: number, q?: number }) {
    const parts = ready()
    if (!parts) return
    const { audio, out, buffer } = parts
    const source = audio.createBufferSource()
    source.buffer = buffer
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
    source.start(at, Math.random() * (buffer.duration - length - 0.01), length + 0.01)
  }

  // A plain note that rings out.
  function tone(at: number, frequency: number, length: number, peak: number, type: OscillatorType = 'sine') {
    const parts = ready()
    if (!parts) return
    const { audio, out } = parts
    const oscillator = audio.createOscillator()
    oscillator.type = type
    oscillator.frequency.value = frequency
    const gain = audio.createGain()
    gain.gain.setValueAtTime(0.0001, at)
    gain.gain.exponentialRampToValueAtTime(peak, at + 0.012)
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length)
    oscillator.connect(gain).connect(out)
    oscillator.start(at)
    oscillator.stop(at + length + 0.02)
  }

  // A card slides off the library: a short swoosh. Several cards at once swoosh a few times.
  function draw(count = 1, quiet = false) {
    const now = ready()?.audio.currentTime
    if (now === undefined) return
    const times = Math.min(3, Math.max(1, count))
    for (let index = 0; index < times; index++) {
      hiss(now + index * 0.09, 0.2, quiet ? 0.22 : 0.4, { type: 'bandpass', from: 700, to: 3800, q: 0.9 })
    }
  }

  // Two riffles, in time with the deck's riffle animation: the halves fall together card by
  // card, then the deck is tapped square.
  function shuffle() {
    const now = ready()?.audio.currentTime
    if (now === undefined) return
    for (const start of [0.3, 0.92]) {
      const cards = 16
      for (let index = 0; index < cards; index++) {
        const at = now + start + 0.2 * Math.pow(index / cards, 0.85) + Math.random() * 0.006
        hiss(at, 0.018, 0.12 + Math.random() * 0.12, { type: 'highpass', from: 2200, q: 0.7 })
      }
      hiss(now + start + 0.23, 0.07, 0.3, { type: 'bandpass', from: 380, q: 1.4 })
    }
  }

  // A new turn: a bright rising chime when it is yours, a softer two notes for anyone else's.
  function turn(yours: boolean) {
    const now = ready()?.audio.currentTime
    if (now === undefined) return
    const notes = yours ? [659.25, 783.99, 1046.5] : [783.99, 587.33]
    notes.forEach((frequency, index) => {
      const at = now + index * (yours ? 0.11 : 0.14)
      const last = index === notes.length - 1
      tone(at, frequency, last ? 0.9 : 0.45, yours ? 0.3 : 0.16)
      tone(at, frequency * 2, last ? 0.5 : 0.25, yours ? 0.06 : 0.03, 'triangle')
    })
  }

  return { draw, shuffle, turn }
}
