<template>
  <IntroductionChapter
    solo
    eyebrow="Dein Einstieg"
    title="Womit startest du?"
    :lead="`Alle beginnen mit einem Booster-Display. ${sets.length} Sets stehen zur Wahl.`"
  >
    <PlayersStarterCarousel
      v-if="sets.length"
      v-model="index"
      class="display"
      :sets="sets"
      label="Startdisplays"
      previous-label="Vorheriges Display"
      next-label="Nächstes Display"
      @choose="choose"
    >
      <template #meta="{ set }">{{ set.boosters }} {{ set.playBoosters ? 'Play' : 'Draft' }}-Booster · {{ set.expectedCards }} Karten</template>
    </PlayersStarterCarousel>
    <button v-if="sets[index]" type="button" class="display__choose" @click="choose(sets[index]!)">Damit würde ich starten</button>

    <!-- Desktop: the chosen set's art, blurred and dim behind everything, fading over a moment
         after the carousel comes to rest. -->
    <template #backdrop>
      <div class="backdrop">
        <div
          v-for="(set, position) in sets"
          :key="set.set"
          class="backdrop__layer"
          :class="{ 'backdrop__layer--shown': position === backdrop }"
          :style="set.coverUrl ? { backgroundImage: `url(${JSON.stringify(set.coverUrl)})` } : undefined"
        />
      </div>
    </template>
  </IntroductionChapter>
</template>

<script setup lang="ts">
import { introductionSets } from '~/utils/introduction'
import type { StarterSetView } from '~/utils/starterSets'

defineProps<{ active?: boolean, starter?: StarterSetView | null }>()
const emit = defineEmits<{ next: [], starter: [set: StarterSetView] }>()

const { settings } = useLeagueSettings()
const sets = computed(() => introductionSets(settings.value.starter.sets))
const index = ref(0)

// The backdrop follows the carousel a second later, so flicking through does not flash.
const backdrop = ref(0)
let settle: ReturnType<typeof setTimeout> | undefined
watch(index, (position) => {
  clearTimeout(settle)
  settle = setTimeout(() => (backdrop.value = position), 1000)
})
onBeforeUnmount(() => clearTimeout(settle))

function choose(set: StarterSetView) {
  emit('starter', set)
  emit('next')
}
</script>

<style lang="scss" scoped>
.display {
  gap: $spacing-3;

  // The slides are sized for a page of their own; here they share the screen with the text.
  :deep(.carousel) {
    padding: $spacing-2 0;
  }

  :deep(.slide) {
    width: min(70vw, 24rem, 42dvh);
  }

  :deep(.slide__plate) {
    padding: 0 $spacing-2 $spacing-3;
  }

  :deep(.slide__meta) {
    letter-spacing: 0.08em;
  }
}

.display__choose {
  display: block;
  margin: $spacing-3 auto 0;
  padding: 13px $spacing-6;
  @include button-minor(0.72rem);
}

// ── The set's art behind the chapter ─────────────────────────────────────────

.backdrop {
  position: absolute;
  inset: 0;
  // Faded out entirely before any edge: an oval from the centre, and a soft fade at top and
  // bottom, so the picture runs into the page without a cut under the menu or above the footer.
  mask-image:
    radial-gradient(ellipse 68% 64% at 50% 50%, #000 30%, rgba(0, 0, 0, 0.55) 62%, transparent 100%),
    linear-gradient(180deg, transparent, #000 22%, #000 78%, transparent);
  mask-composite: intersect;

  // The page's own clotted red laid over the picture by colour: it keeps its light and shade
  // but takes on the page's hue, a trace of the set's colours still showing through.
  &::before {
    content: '';
    position: absolute;
    z-index: 1;
    inset: 0;
    background: $color-primary-dark;
    mix-blend-mode: color;
    opacity: 0.7;
  }

  // Dark at the edges and under the text, so the picture is only a mood.
  &::after {
    content: '';
    position: absolute;
    z-index: 2;
    inset: 0;
    background:
      radial-gradient(ellipse 75% 70% at 50% 50%, rgba(5, 4, 4, 0.05), rgba(5, 4, 4, 0.85) 100%),
      linear-gradient(180deg, rgba(5, 4, 4, 0.6), transparent 25%, transparent 75%, rgba(5, 4, 4, 0.7));
  }
}

.backdrop__layer {
  position: absolute;
  inset: -4%;
  background: center 30% / cover no-repeat;
  filter: blur(12px) saturate(0.9) brightness(0.7);
  opacity: 0;
  transform: scale(1.06);
  transition: opacity 1.6s ease, transform 1.6s ease;

  &--shown {
    opacity: 0.75;
    transform: scale(1);
    // Drifting closer, very slowly, while it is shown.
    animation: backdrop-drift 24s ease-in-out 1.6s infinite alternate;
  }
}

@keyframes backdrop-drift {
  to { transform: scale(1.08); }
}

// Phones: the screen belongs to the carousel.
@media (max-width: #{$breakpoint-lg - 1px}) {
  .backdrop {
    display: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .backdrop__layer {
    transition: opacity 0.6s ease;

    &--shown {
      animation: none;
    }
  }
}

// A phone with the browser's own bars showing, or on its side.
@media (max-width: #{$breakpoint-lg - 1px}) and (max-height: 700px) {
  .display {
    gap: $spacing-2;

    :deep(.carousel) {
      padding: 6px 0 0;
    }

    :deep(.slide) {
      width: min(70vw, 24rem, 38dvh);
    }
  }

  .display__choose {
    margin-top: $spacing-2;
  }
}
</style>
