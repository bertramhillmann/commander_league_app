<template>
  <!-- A guided tour for people thinking about joining: chapters side by side, one per screen,
       to swipe through. Reached by its link only: nothing in the app points here. -->
  <main class="intro">
    <ClientOnly>
      <LazyUIFirestormBackground v-if="burning" class="intro__fire" />
    </ClientOnly>

    <header class="intro__top">
      <span class="intro__mark">LCL</span>
      <nav class="intro__steps" aria-label="Kapitel">
        <button
          v-for="(chapter, position) in chapters"
          :key="chapter.id"
          type="button"
          class="intro__step"
          :class="{ 'intro__step--done': position < index, 'intro__step--now': position === index }"
          :aria-label="`Kapitel ${position + 1}: ${chapter.label}`"
          :aria-current="position === index ? 'step' : undefined"
          @click="goTo(position)"
        />
      </nav>
      <NuxtLink to="/rules" class="intro__rules">Regeln</NuxtLink>
    </header>

    <!-- Sparks fly across at every change of chapter. -->
    <ClientOnly>
      <IntroductionSparks ref="sparks" class="intro__sparks" />
    </ClientOnly>

    <div ref="track" class="intro__track" @scroll.passive="onScroll">
      <section
        v-for="(chapter, position) in chapters"
        :id="chapter.id"
        :key="chapter.id"
        :ref="element => { if (element) sections[position] = element as HTMLElement }"
        class="intro__chapter"
        :class="{ 'intro__chapter--far': Math.abs(position - index) > 1 }"
        :aria-label="chapter.label"
        :inert="position !== index"
      >
        <component
          :is="chapter.component"
          v-if="opened.has(position)"
          :active="position === index"
          :starter="starter"
          @next="goTo(position + 1)"
          @starter="starter = $event"
        />
      </section>
    </div>

    <footer class="intro__bottom">
      <button type="button" class="intro__back" :disabled="index === 0" aria-label="Zurück" @click="goTo(index - 1)">‹</button>
      <p class="intro__where" aria-live="polite">
        <span class="intro__count">{{ index + 1 }} / {{ chapters.length }}</span>
        {{ chapters[index]?.label }}
      </p>
      <!-- On the first chapter the button burns like "Play a game" in the app's menu. -->
      <button v-if="index === 0" type="button" class="intro__next intro__next--burn" @click="goTo(1)">
        <UIPlayEmbers :speed="2" :max="30" />
        <span class="intro__next-label">Los geht’s</span>
      </button>
      <button v-else-if="index < chapters.length - 1" type="button" class="intro__next" @click="goTo(index + 1)">Weiter</button>
      <button v-else type="button" class="intro__next intro__next--quiet" @click="goTo(0)">Von vorn</button>
    </footer>
  </main>
</template>

<script setup lang="ts">
import IntroductionWelcome from '~/components/introduction/Welcome.vue'
import {
  LazyIntroductionDeck, LazyIntroductionDisplay, LazyIntroductionIdea, LazyIntroductionJoin, LazyIntroductionLeague, LazyIntroductionLooster,
  LazyIntroductionLoserPoints, LazyIntroductionMmr, LazyIntroductionMmrLadder, LazyIntroductionPaper, LazyIntroductionPod, LazyIntroductionRating,
  LazyIntroductionScan, LazyIntroductionSeasons, LazyIntroductionSets, LazyIntroductionTable, LazyIntroductionTrade,
} from '#components'
import type { StarterSetView } from '~/utils/starterSets'

// Open to everyone, like the rules; standalone: without the app's bars and footer (app.vue).
definePageMeta({ public: true, standalone: true })

const origin = useRequestURL({ xForwardedProto: true, xForwardedHost: true }).origin
const title = 'Limited Commander League 2027'
const description = 'Ein Display, ein Commander, ein Jahr: So läuft unsere Commander-Liga.'
useSeoMeta({
  title,
  description,
  ogTitle: title,
  ogDescription: description,
  ogType: 'website',
  ogImage: `${origin}/tour/preview.jpg`,
  twitterCard: 'summary_large_image',
  // Shared by link, not found by search.
  robots: 'noindex, nofollow',
})

// Dates, points and weights come from the league settings, as in the rules.
const { init: initSettings } = useLeagueSettings()
await initSettings()

const chapters = [
  { id: 'start', label: 'Willkommen', component: IntroductionWelcome },
  { id: 'idee', label: 'Die Idee', component: LazyIntroductionIdea },
  { id: 'display', label: 'Dein Display', component: LazyIntroductionDisplay },
  { id: 'scannen', label: 'Karten scannen', component: LazyIntroductionScan },
  { id: 'deck', label: 'Dein Deck', component: LazyIntroductionDeck },
  { id: 'tausch', label: 'Traden', component: LazyIntroductionTrade },
  { id: 'pod', label: 'Losspielen', component: LazyIntroductionPod },
  { id: 'tisch', label: 'Online spielen', component: LazyIntroductionTable },
  { id: 'paper', label: 'Echte Pappe', component: LazyIntroductionPaper },
  { id: 'seasons', label: 'Vier Seasons', component: LazyIntroductionSeasons },
  { id: 'mmr', label: 'Commander-MMR', component: LazyIntroductionMmrLadder },
  { id: 'platz', label: 'Jeder Platz zählt', component: LazyIntroductionMmr },
  { id: 'rating', label: 'Player Rating', component: LazyIntroductionRating },
  { id: 'l-punkte', label: 'L-Punkte', component: LazyIntroductionLoserPoints },
  { id: 'looster', label: 'Looster', component: LazyIntroductionLooster },
  { id: 'sets', label: 'Erlaubte Sets', component: LazyIntroductionSets },
  { id: 'liga', label: 'Die Liga', component: LazyIntroductionLeague },
  { id: 'mitmachen', label: 'Mitmachen', component: LazyIntroductionJoin },
]

const track = ref<HTMLElement | null>(null)
/** The chapters' elements, by position (a v-for ref array would not keep the order). */
const sections: HTMLElement[] = []
const sparks = ref<{ burst: (direction: number) => void } | null>(null)
const index = ref(0)
/** The display picked in the display chapter; the last chapter comes back to it. */
const starter = ref<StarterSetView | null>(null)

// The fire is a canvas redrawn every frame: only where a chapter leaves room for it.
const burning = computed(() => index.value === 0 || index.value === chapters.length - 1)

// A chapter loads (its code, pictures and clip) once it is next in line, and then stays.
const opened = ref(new Set([0]))
function open(position: number) {
  if (position >= 0 && position < chapters.length) opened.value.add(position)
}

function show(position: number) {
  if (position === index.value) return
  index.value = position
  open(position)
  // The address names the chapter, so a single one can be shared. Not a navigation.
  history.replaceState(history.state, '', position ? `#${chapters[position]!.id}` : location.pathname)
}
watch(index, (position, previous) => {
  [position - 1, position + 1].forEach(open)
  sparks.value?.burst(Math.sign(position - previous))
})

// The change of chapter as a cross-fade: while the track scrolls, each chapter's content
// moves only part of the way, shrinks and fades by how far it is from the middle
// (--offset, signed, in chapter widths; --distance, the same without its sign).
let framed = 0
function stage() {
  framed = 0
  const element = track.value
  if (!element?.clientWidth) return
  const at = element.scrollLeft / element.clientWidth
  sections.forEach((section, position) => {
    const offset = Math.max(-1.5, Math.min(1.5, position - at))
    section.style.setProperty('--offset', offset.toFixed(4))
    section.style.setProperty('--distance', Math.abs(offset).toFixed(4))
  })
}

function onScroll() {
  const element = track.value
  if (element?.clientWidth) show(Math.round(element.scrollLeft / element.clientWidth))
  if (!framed) framed = requestAnimationFrame(stage)
}

function goTo(position: number, smooth = true) {
  const element = track.value
  if (!element || position < 0 || position >= chapters.length) return
  open(position)
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  // Far jumps go straight there instead of racing past every chapter on the way.
  const near = Math.abs(position - index.value) === 1
  element.scrollTo({ left: position * element.clientWidth, behavior: smooth && near && !calm ? 'smooth' : 'instant' })
}

// On the window, so the keys work without clicking into the page first.
function onKey(event: KeyboardEvent) {
  const delta = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
  // The display slider and the range inputs use the arrow keys themselves.
  if (!delta || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return
  if (event.target instanceof HTMLInputElement) return
  event.preventDefault()
  goTo(index.value + delta)
}

let resize: ResizeObserver | undefined
onMounted(() => {
  window.addEventListener('keydown', onKey)
  stage()
  const wanted = chapters.findIndex(chapter => `#${chapter.id}` === location.hash)
  if (wanted > 0) {
    show(wanted)
    goTo(wanted, false)
  }
  // The second chapter waits until the first one is on screen.
  setTimeout(() => open(index.value + 1), 600)

  // Turning the phone changes the chapters' width: stay on the one being read.
  let width = track.value!.clientWidth
  resize = new ResizeObserver(() => {
    if (!track.value || track.value.clientWidth === width) return
    width = track.value.clientWidth
    goTo(index.value, false)
  })
  resize.observe(track.value!)
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey)
  cancelAnimationFrame(framed)
  resize?.disconnect()
})
</script>

<style lang="scss" scoped>
.intro {
  // Fixed: phones neither scroll the page nor move their address bar while swiping.
  position: fixed;
  inset: 0;
  z-index: 0;
  display: grid;
  grid-template-rows: auto minmax(0, 1fr) auto;
  height: 100vh;
  height: 100dvh;
  overflow: hidden;
  background:
    radial-gradient(70% 45% at 50% 0%, rgba($color-primary-dark, 0.28), transparent 70%),
    radial-gradient(80% 40% at 50% 100%, rgba($color-primary-dark, 0.25), transparent 70%),
    #050404;

  &__top {
    position: relative;
    z-index: 2;
    display: flex;
    align-items: center;
    gap: $spacing-3;
    width: min(100%, 76rem);
    margin: 0 auto;
    padding: calc(4px + env(safe-area-inset-top)) $spacing-4 0;
  }

  &__mark {
    font-family: $font-family-display;
    font-size: 1.25rem;
    line-height: 1;
    letter-spacing: 0.04em;
  }

  &__rules {
    // Tall enough for a thumb.
    padding: 13px 0;
    @include ui-label(0.66rem);
    color: $color-text-muted;
  }

  &__steps {
    display: flex;
    flex: 1;
    gap: 4px;
  }

  &__step {
    flex: 1;
    height: 40px;
    padding: 0;
    border: 0;
    // Only the middle of the button is drawn: a thin line with room to tap around it.
    background: linear-gradient(rgba($color-accent, 0.2), rgba($color-accent, 0.2)) center / 100% 3px no-repeat;
    cursor: pointer;
    transition: background-size $transition-base;

    &--done {
      background-image: linear-gradient($color-accent-dark, $color-accent-dark);
    }

    &--now {
      background-image: linear-gradient(90deg, $color-primary-light, $color-accent-light);
      background-size: 100% 5px;
    }
  }

  &__track {
    position: relative;
    z-index: 1;
    display: flex;
    min-height: 0;
    overflow-x: auto;
    overflow-y: hidden;
    overscroll-behavior-x: contain;
    scroll-snap-type: x mandatory;
    scrollbar-width: none;

    &::-webkit-scrollbar {
      display: none;
    }
  }

  &__chapter {
    flex: 0 0 100%;
    min-width: 0;
    scroll-snap-align: start;
    scroll-snap-stop: always;

    // The chapter's own content: follows the scroll only part of the way, and fades.
    > :deep(*) {
      opacity: calc(1 - var(--distance, 0) * 1.1);
      transform: translateX(calc(var(--offset, 0) * -28%)) scale(calc(1 - var(--distance, 0) * 0.06));
      will-change: transform, opacity;
    }

    // Visited chapters stay mounted: those out of reach of a swipe hold still.
    &--far {
      > :deep(*) {
        will-change: auto;
      }

      :deep(*),
      :deep(*::before),
      :deep(*::after) {
        animation-play-state: paused !important;
      }
    }
  }

  &__sparks {
    position: absolute;
    inset: 0;
    z-index: 3;
    pointer-events: none;
  }

  &__bottom {
    position: relative;
    z-index: 2;
    display: flex;
    align-items: center;
    gap: $spacing-3;
    width: min(100%, 76rem);
    margin: 0 auto;
    padding: $spacing-2 $spacing-4 calc(#{$spacing-2} + env(safe-area-inset-bottom));
  }

  &__back {
    display: grid;
    place-items: center;
    flex: 0 0 48px;
    height: 48px;
    border: 1px solid rgba($color-accent, 0.35);
    background: rgba(5, 4, 4, 0.8);
    color: $color-accent-light;
    font-size: 1.6rem;
    line-height: 1;
    cursor: pointer;

    &:disabled {
      visibility: hidden;
    }
  }

  &__where {
    display: flex;
    flex: 1;
    flex-direction: column;
    align-items: center;
    min-width: 0;
    @include ui-label(0.66rem);
    line-height: 1.5;
    color: $color-text;
    text-align: center;
  }

  &__count {
    color: $color-text-muted;
    font-variant-numeric: tabular-nums;
  }

  &__next {
    min-width: 7.5rem;
    height: 48px;
    padding: 0 $spacing-4;
    @include button-major;

    &--quiet {
      border-color: rgba($color-accent, 0.35);
      background: rgba(5, 4, 4, 0.8);
      box-shadow: none;
    }

    // The first chapter's button: a smouldering plate with embers rising inside and a
    // tongue of fire running round its edge, as "Play a game" in the app's top menu.
    &--burn {
      position: relative;
      isolation: isolate;
      overflow: hidden;
      border-color: rgba($color-primary-light, 0.55);
      background: linear-gradient(180deg, rgba($color-primary, 0.45), rgba($color-primary-dark, 0.55));
      color: $color-accent-light;
      animation: intro-smoulder 2.4s ease-in-out infinite;

      &::before {
        content: '';
        position: absolute;
        inset: 0;
        z-index: 2;
        padding: 1px;
        background: conic-gradient(
          from var(--intro-fire-angle),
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
        animation: intro-fire-run 2.6s linear infinite;
        pointer-events: none;
      }

      &:hover,
      &:focus-visible {
        border-color: #f48034;
        background: linear-gradient(180deg, rgba($color-primary-light, 0.55), rgba($color-primary, 0.55));
        color: $color-text;
      }
    }
  }

  &__next-label {
    position: relative;
    z-index: 1;
    text-shadow: 0 0 6px rgba(0, 0, 0, 0.8);
  }
}

// Desktop: a bolder change of chapter, the leaving one sinking back out of focus.
@media (hover: hover) and (pointer: fine) {
  .intro__chapter > :deep(*) {
    opacity: calc(1 - var(--distance, 0) * 1.4);
    transform:
      translateX(calc(var(--offset, 0) * -55%))
      scale(calc(1 - var(--distance, 0) * 0.14));
    filter: blur(calc(var(--distance, 0) * 9px));
  }
}

@media (prefers-reduced-motion: reduce) {
  .intro__chapter > :deep(*) {
    opacity: 1;
    transform: none;
    filter: none;
  }

  .intro__next--burn,
  .intro__next--burn::before {
    animation: none;
  }
}

@property --intro-fire-angle {
  syntax: '<angle>';
  inherits: false;
  initial-value: 0deg;
}

@keyframes intro-fire-run {
  to { --intro-fire-angle: 360deg; }
}

@keyframes intro-smoulder {
  0%, 100% {
    box-shadow: inset 0 0 6px rgba($color-primary-light, 0.25), 0 0 8px rgba($color-primary, 0.35);
  }
  30% {
    box-shadow: inset 0 0 12px rgba($color-primary-light, 0.45), 0 0 18px rgba($color-primary-light, 0.5);
  }
  45% {
    box-shadow: inset 0 0 8px rgba($color-primary-light, 0.3), 0 0 10px rgba($color-primary, 0.4);
  }
  70% {
    box-shadow: inset 0 0 14px rgba(#f48034, 0.35), 0 0 22px rgba($color-primary-light, 0.55);
  }
}

// A phone on its side: every line counts.
@media (max-height: 480px) {
  .intro {
    &__where {
      flex-direction: row;
      justify-content: center;
      gap: $spacing-2;
    }

    &__back,
    &__next {
      height: 40px;
    }
  }
}
</style>
