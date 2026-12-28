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
