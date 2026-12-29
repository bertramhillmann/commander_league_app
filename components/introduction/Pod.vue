<template>
  <IntroductionChapter
    layout="stack"
    eyebrow="Losspielen"
    title="Pod wählen, einladen, Fight!"
    lead="Auf der Play-Seite siehst du, wer gerade online ist. Klick deine Mitspieler an, schick die Einladungen los, und sobald alle bereit sind, eröffnet der Launcher die Partie."
  >
    <!-- The /play page, played back: three players picked, invited, and the fight intro. -->
    <div class="pod" role="img" aria-label="Auf der Play-Seite werden drei Mitspieler ausgewählt und eingeladen, dann startet das Kampf-Intro der Partie.">
      <div ref="frame" class="pod__frame" aria-hidden="true">
        <div class="pod__page">
          <header class="pod__head">
            <span class="pod__title">Choose your pod</span>
            <span class="pod__counter">{{ chosen.length + 1 }}<small>/5</small></span>
          </header>

          <div class="pod__create" :class="{ 'pod__create--shown': chosen.length > 0 }">
            <p>{{ message }}</p>
            <span ref="send" class="pod__send" :class="{ 'pod__send--sent': sent, 'pod__send--pressed': pressed === 'send' }">
              <UIPlayEmbers v-if="chosen.length && !sent" :speed="2" :max="24" />
              <span>{{ sent ? 'Invitations sent' : `Send ${chosen.length === 1 ? 'invitation' : `${chosen.length} invitations`}` }}</span>
            </span>
          </div>

          <div class="pod__picker">
            <div
              v-for="player in players"
              :key="player.name"
              :ref="element => cards[player.name] = element as HTMLElement"
              class="pod__card"
              :class="{
                'pod__card--on': player.self || chosen.includes(player.name),
                'pod__card--pressed': pressed === player.name,
                'pod__card--spare': player.spare,
              }"
            >
              <span class="pod__portrait" :style="{ '--tone': player.tone }">{{ player.name[0] }}</span>
              <span v-if="player.self || chosen.includes(player.name)" class="pod__fire"><UIPlayEmbers :speed="4" :max="24" /></span>
              <span v-if="player.self || chosen.includes(player.name)" class="pod__seal">✓</span>
              <span class="pod__body">
                <span class="pod__name">{{ player.name }}</span>
                <span class="pod__status" :class="`pod__status--${statusOf(player).kind}`"><i />{{ statusOf(player).label }}</span>
                <span class="pod__rating"><IconsPlayerRatingIcon :size="18" />{{ player.rating }}</span>
                <span class="pod__signature"><IconsTierIcon :tier="getCommanderTierFromMMR(player.topMmr)" :size="14" /><span>{{ player.commander.name }}</span></span>
              </span>
            </div>
          </div>
        </div>

        <span class="pod__cursor" :class="{ 'pod__cursor--click': clicking }" :style="cursorStyle">
          <svg viewBox="0 0 24 24"><path d="M4 2l15 11.5-6.6.9 3.9 7.2-2.9 1.5-3.8-7.3L4 20z" /></svg>
        </span>

        <IntroductionLauncher v-if="launching" class="pod__launcher" :class="{ 'pod__launcher--out': leaving }" :fighters="fighters" />
      </div>
    </div>
    <template #notes>
      <ul>
        <li><strong>Jeder wählt selbst.</strong> Wer annimmt, sucht sich im Lobby-Fenster seinen Commander aus und meldet sich bereit.</li>
        <li><strong>Offene Pods.</strong> Fehlt noch wer? Spring in einen offenen Pod oder schau einer laufenden Partie zu.</li>
        <li><strong>Mit großem Auftritt.</strong> Jede Partie startet mit eurem Kampf-Intro: Commander, Namen, Fight.</li>
      </ul>
    </template>
  </IntroductionChapter>
</template>

<script setup lang="ts">
import { getCommanderTierFromMMR } from '~/composables/useCommanderMMR'
import { DEMO_COMMANDERS, DEMO_PLAYERS } from '~/utils/introductionDemo'
import type { LauncherFighter } from '~/components/introduction/Launcher.vue'

const props = defineProps<{ active?: boolean, starter?: unknown }>()
defineEmits<{ next: [], starter: [value: unknown] }>()

const byName = (name: string) => DEMO_PLAYERS.find(player => player.name === name)!
// You, three to invite, and one more who stays out (left out on small frames).
const players = [
  { name: 'Alex', tone: '#b0812f', rating: 1796, topMmr: 2246, commander: DEMO_COMMANDERS.maralen, self: true, spare: false },
  ...['Mira', 'Jonas', 'Selin', 'Kaito'].map((name, index) => {
    const player = byName(name)
    return { ...player, commander: DEMO_COMMANDERS[player.topCommander], self: false, spare: index === 3 }
  }),
]
const INVITED = ['Mira', 'Jonas', 'Selin']

const fighters: LauncherFighter[] = [
  { name: 'Alex', commander: DEMO_COMMANDERS.maralen.name, art: DEMO_COMMANDERS.maralen.art, you: true },
  ...INVITED.map((name) => {
    const commander = DEMO_COMMANDERS[byName(name).topCommander]
    return { name, commander: commander.name, art: commander.art }
  }),
]

const chosen = ref<string[]>([])
const sent = ref(false)
/** Invited players who answered: accepted, then ready. */
const answered = ref<Record<string, 'accepted' | 'ready'>>({})
const pressed = ref<string | null>(null)
const clicking = ref(false)
const launching = ref(false)
const leaving = ref(false)

function statusOf(player: typeof players[number]) {
  if (player.self) return { kind: 'self', label: 'You' }
  const answer = answered.value[player.name]
  if (answer === 'ready') return { kind: 'ready', label: 'Ready' }
  if (answer === 'accepted') return { kind: 'member', label: 'Choosing a commander' }
  if (sent.value && chosen.value.includes(player.name)) return { kind: 'member', label: 'Invited' }
  return player.name === 'Kaito' ? { kind: 'away', label: 'Away' } : { kind: 'online', label: 'Online' }
}

const message = computed(() => sent.value
  ? 'Invitations sent. Ready up once everyone has accepted.'
  : `${chosen.value.join(', ')} selected. Send the invitations when your pod is complete.`)

// ── The pointer ────────────────────────────────────────────────────────────

const frame = ref<HTMLElement | null>(null)
const send = ref<HTMLElement | null>(null)
const cards: Record<string, HTMLElement | null> = {}
const cursor = ref({ x: 0.82, y: 1.1 })
const cursorStyle = computed(() => ({ left: `${cursor.value.x * 100}%`, top: `${cursor.value.y * 100}%` }))

/** Where an element's middle is in the frame, as fractions of its size; layout boxes, so the chapter's fade does not skew it. */
function middleOf(element: HTMLElement | null | undefined) {
  const box = frame.value
  if (!element || !box) return cursor.value
  let x = element.offsetWidth / 2
  let y = element.offsetHeight * 0.45
  let node: HTMLElement | null = element
  while (node && node !== box) {
    x += node.offsetLeft
    y += node.offsetTop
    node = node.offsetParent as HTMLElement | null
  }
  return { x: x / box.clientWidth, y: y / box.clientHeight }
}

// ── The timeline ───────────────────────────────────────────────────────────

const timers: Array<ReturnType<typeof setTimeout>> = []
const later = (ms: number, run: () => void) => timers.push(setTimeout(run, ms))
function stop() {
  timers.splice(0).forEach(clearTimeout)
}

function reset() {
  chosen.value = []
  sent.value = false
  answered.value = {}
  pressed.value = null
  launching.value = false
  leaving.value = false
  cursor.value = { x: 0.82, y: 1.1 }
}

function click(target: string, then: () => void) {
  clicking.value = true
  pressed.value = target
  later(160, () => {
    clicking.value = false
    pressed.value = null
    then()
  })
}

function run() {
  reset()
  let at = 500
  for (const name of INVITED) {
    later(at, () => (cursor.value = middleOf(cards[name])))
    later(at + 700, () => click(name, () => chosen.value.push(name)))
    at += 1050
  }
  later(at, () => (cursor.value = middleOf(send.value)))
  later(at + 750, () => click('send', () => (sent.value = true)))
  at += 1400
  INVITED.forEach((name, index) => {
    later(at + index * 380, () => (answered.value = { ...answered.value, [name]: 'accepted' }))
    later(at + 1300 + index * 300, () => (answered.value = { ...answered.value, [name]: 'ready' }))
  })
  at += 2700
  later(at, () => {
    cursor.value = { x: 0.82, y: 1.1 }
    launching.value = true
  })
  at += 4600
  later(at, () => (leaving.value = true))
  later(at + 500, run)
}

let calm = false
onMounted(() => {
  calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  watch(() => props.active, (active) => {
    stop()
    if (!active) return reset()
    if (calm) {
      // Still: the pod as it stands just before the start.
      chosen.value = [...INVITED]
      sent.value = true
      answered.value = Object.fromEntries(INVITED.map(name => [name, 'ready']))
      return
    }
    run()
  }, { immediate: true })
})
onBeforeUnmount(stop)
</script>

<style lang="scss" scoped>
.pod {
  display: grid;
  justify-items: center;
}

// A window onto the app: wide on large screens, upright on phones.
.pod__frame {
  position: relative;
  width: min(100%, calc(50dvh * 1.9));
  aspect-ratio: 1.9;
  overflow: hidden;
  border: 1px solid rgba($color-accent, 0.35);
  background:
    radial-gradient(70% 60% at 50% 0%, rgba($color-primary-dark, 0.35), transparent 70%),
    #060505;
  box-shadow: 0 1.5rem 3.5rem -1rem #000, 0 0 3rem -1rem rgba($color-primary-light, 0.35);
  container-type: inline-size;
  user-select: none;
}

.pod__page {
  display: flex;
  flex-direction: column;
  gap: 2.2cqi;
  height: 100%;
  padding: 2.6cqi 3cqi;
  font-size: 1.45cqi;
}

.pod__head {
  display: flex;
  align-items: center;
  gap: 1.5em;
}

.pod__title {
  display: flex;
  flex: 1;
  align-items: center;
  gap: 1em;
  @include ui-label(1em);
  letter-spacing: 0.22em;
  color: $color-accent;

  &::after {
    content: '';
    flex: 1;
    height: 1px;
    background: linear-gradient(90deg, rgba($color-accent, 0.4), transparent);
  }
}

.pod__counter {
  font-family: $font-family-display;
  font-size: 2em;
  font-weight: $font-weight-bold;
  line-height: 1;
  color: $color-accent-light;

  small {
    font-size: 0.5em;
    color: $color-text-muted;
    font-weight: $font-weight-normal;
  }
}

// The panel above the cards: who is picked, and the burning button.
.pod__create {
  display: flex;
  align-items: center;
  gap: 2em;
  min-height: 5.4em;
  padding: 0.9em 1.4em;
  border: 1px solid $border-color;
  background: $color-bg-card;
  opacity: 0;
  transform: translateY(-0.6em);
  transition: opacity 0.3s ease, transform 0.3s ease;

  &--shown {
    opacity: 1;
    transform: none;
  }

  p {
    flex: 1;
    color: $color-text-muted;
    font-size: 1.05em;
    line-height: 1.35;
  }
}

.pod__send {
  position: relative;
  isolation: isolate;
  flex: none;
  overflow: hidden;
  padding: 1em 2.2em;
  border: 1px solid rgba($color-primary-light, 0.55);
  background: linear-gradient(180deg, rgba($color-primary, 0.45), rgba($color-primary-dark, 0.55));
  color: $color-accent-light;
  @include ui-label(1em);
  letter-spacing: 0.18em;
  animation: pod-smoulder 2.4s ease-in-out infinite;
  transition: transform 0.12s ease, background 0.2s ease;

  > span:last-child {
    position: relative;
    z-index: 1;
    text-shadow: 0 0 6px rgba(0, 0, 0, 0.8);
  }

  &--pressed {
    transform: scale(0.95);
  }

  &--sent {
    border-color: $border-color-strong;
    background: $color-bg-sunken;
    color: $color-text-muted;
    animation: none;
  }
}

.pod__picker {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 1.6em;
  min-height: 0;
  padding-top: 1em;
}

// A player card, after the /play page's.
.pod__card {
  --metal: #{$color-accent-dark};
  --metal-dark: #4a361a;

  position: relative;
  display: flex;
  flex-direction: column;
  min-width: 0;
  border: 1px solid $border-color;
  background: #050404;
  box-shadow: 0 1.2em 2.4em -1.1em rgba(0, 0, 0, 0.95);
  text-align: center;
  transition: transform 0.15s ease, border-color 0.2s ease;

  &::before {
    content: '';
    position: absolute;
    top: -1px;
    left: -1px;
    right: -1px;
    z-index: 3;
    height: 3px;
    background: linear-gradient(90deg, var(--metal-dark), var(--metal) 50%, var(--metal-dark));
    opacity: 0.55;
  }

  &--pressed {
    transform: scale(0.95);
  }

  // Chosen: it smoulders, a tongue of fire running round its edge.
  &--on {
    --metal: #f48034;
    --metal-dark: #{$color-primary-dark};

    border-color: rgba($color-primary-light, 0.75);
    animation: pod-smoulder 2.4s ease-in-out infinite;

    &::before {
      opacity: 1;
    }

    &::after {
      content: '';
      position: absolute;
      inset: -1px;
      z-index: 4;
      padding: 1px;
      background: conic-gradient(
        from var(--pod-fire-angle),
        transparent 0deg,
        transparent 160deg,
        rgba($color-primary-dark, 0.6) 230deg,
        rgba($color-primary, 0.9) 290deg,
        $color-primary-light 330deg,
        #f48034 352deg,
        transparent 360deg
      );
      -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
      -webkit-mask-composite: xor;
      mask: linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0);
      animation: pod-fire-run 3.2s linear infinite;
      pointer-events: none;
    }
  }
}

// No photos of made-up people: a lettered plate in their colour.
.pod__portrait {
  position: relative;
  display: grid;
  place-items: center;
  aspect-ratio: 4 / 4.2;
  overflow: hidden;
  background:
    radial-gradient(80% 70% at 50% 30%, color-mix(in srgb, var(--tone) 55%, transparent), transparent 75%),
    linear-gradient(160deg, #1a1714, #080707);
  color: color-mix(in srgb, var(--tone) 60%, #f6eddc);
  font-family: $font-family-display;
  font-size: 4.2em;
  font-weight: $font-weight-semibold;

  &::after {
    content: '';
    position: absolute;
    inset: 0;
    background: linear-gradient(180deg, transparent 50%, rgba(5, 4, 4, 0.96) 100%);
  }
}

.pod__fire {
  position: absolute;
  inset: -2.5em 0 0;
  z-index: 1;
  pointer-events: none;

  :deep(.play-embers__heat) {
    top: 50%;
    mix-blend-mode: screen;
  }
}

.pod__seal {
  position: absolute;
  top: 0.7em;
  right: 0.7em;
  z-index: 3;
  display: grid;
  place-items: center;
  width: 2.1em;
  height: 2.1em;
  background: linear-gradient(135deg, #ffc46e, #f48034 45%, $color-primary-dark);
  color: #0b0907;
  font-weight: $font-weight-bold;
  clip-path: polygon(50% 0, 100% 50%, 50% 100%, 0 50%);
}

.pod__body {
  position: relative;
  z-index: 2;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.35em;
  margin-top: -1.6em;
  padding: 0 0.6em 0.9em;
}

.pod__name {
  max-width: 100%;
  overflow: hidden;
  color: #f6eddc;
  font-family: $font-family-display;
  font-size: 1.35em;
  font-weight: $font-weight-semibold;
  letter-spacing: 0.06em;
  text-overflow: ellipsis;
  text-transform: uppercase;
  white-space: nowrap;
}

.pod__status {
  display: inline-flex;
  align-items: center;
  gap: 0.45em;
  max-width: 100%;
  overflow: hidden;
  @include ui-label(0.72em);
  color: $color-text-muted;
  white-space: nowrap;

  i {
    flex: none;
    width: 0.45em;
    height: 0.45em;
    background: currentColor;
    transform: rotate(45deg);
  }

  &--online,
  &--self,
  &--ready {
    color: $color-secondary;
  }

  &--member {
    color: $color-accent;
  }

  &--away {
    color: $color-warning;
  }
}

.pod__rating {
  display: inline-flex;
  align-items: center;
  gap: 0.35em;
  color: $color-accent-light;
  font-family: $font-family-display;
  font-size: 1.5em;
  font-weight: $font-weight-semibold;
  line-height: 1;
  font-variant-numeric: tabular-nums;

  img {
    width: 1em;
    height: 1em;
  }
}

.pod__signature {
  display: inline-flex;
  align-items: center;
  gap: 0.4em;
  max-width: 100%;
  color: $color-text-muted;
  font-size: 0.85em;

  img {
    width: 1.1em;
    height: 1.1em;
  }

  span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

// The pointer glides from target to target and presses down on a click.
.pod__cursor {
  position: absolute;
  z-index: 8;
  width: max(16px, 2.2cqi);
  margin: -2px 0 0 -3px;
  filter: drop-shadow(0 2px 3px rgba(0, 0, 0, 0.8));
  transition: left 0.65s cubic-bezier(0.45, 0, 0.2, 1), top 0.65s cubic-bezier(0.45, 0, 0.2, 1);

  svg {
    display: block;
    fill: #fff;
    stroke: #000;
    stroke-width: 1.2;
    transition: transform 0.12s ease;
  }

  // A ring where it clicks.
  &::after {
    content: '';
    position: absolute;
    top: 0;
    left: 0;
    width: 2.4em;
    height: 2.4em;
    margin: -1.2em;
    border: 2px solid $color-accent-light;
    border-radius: 50%;
    opacity: 0;
  }

  &--click {
    svg {
      transform: scale(0.82);
    }

    &::after {
      animation: pod-ring 0.45s ease-out;
    }
  }
}

.pod__launcher {
  z-index: 9;
  transition: opacity 0.45s ease-in, transform 0.45s ease-in;

  &--out {
    opacity: 0;
    transform: scale(1.06);
  }
}

// Phones: an upright frame, four cards in two rows, the panel over their bottom edge.
@media (max-width: #{$breakpoint-lg - 1px}) {
  .pod__frame {
    width: min(100%, calc(42dvh * 0.78));
    aspect-ratio: 0.78;
  }

  .pod__page {
    gap: 3cqi;
    padding: 4cqi;
    font-size: 3.1cqi;
  }

  .pod__picker {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 1.2em 1em;
    padding-top: 0.6em;
  }

  .pod__card--spare {
    display: none;
  }

  .pod__portrait {
    aspect-ratio: 4 / 2.4;
    font-size: 3em;
  }

  .pod__signature {
    display: none;
  }

  .pod__create {
    position: absolute;
    left: 4cqi;
    right: 4cqi;
    bottom: 4cqi;
    z-index: 6;
    flex-direction: column;
    align-items: stretch;
    gap: 0.7em;
    min-height: 0;
    background: rgba(10, 9, 8, 0.96);
    text-align: center;

    // Only the button: the cards say who is picked.
    p {
      display: none;
    }
  }
}

@media (max-width: #{$breakpoint-lg - 1px}) and (max-height: 700px) {
  .pod__frame {
    width: min(100%, calc(38dvh * 0.78));
  }
}

@property --pod-fire-angle {
  syntax: '<angle>';
  inherits: false;
  initial-value: 0deg;
}

@keyframes pod-fire-run {
  to { --pod-fire-angle: 360deg; }
}

@keyframes pod-smoulder {
  0%, 100% {
    box-shadow: inset 0 0 8px rgba($color-primary-light, 0.2), 0 0 10px rgba($color-primary, 0.35);
  }
  30% {
    box-shadow: inset 0 0 14px rgba($color-primary-light, 0.35), 0 0 22px rgba($color-primary-light, 0.5);
  }
  70% {
    box-shadow: inset 0 0 16px rgba(#f48034, 0.3), 0 0 26px rgba($color-primary-light, 0.55);
  }
}

@keyframes pod-ring {
  from {
    opacity: 0.9;
    transform: scale(0.3);
  }
  to {
    opacity: 0;
    transform: scale(1.2);
  }
}

@media (prefers-reduced-motion: reduce) {
  .pod__card--on,
  .pod__card--on::after,
  .pod__send {
    animation: none;
  }
}
</style>
