<template>
  <div class="welcome">
    <p class="welcome__eyebrow">Limited Commander League 2027</p>
    <h1 class="welcome__title">
      <span class="gilt-line">Ein Display.</span>
      <span class="gilt-line">Ein Jahr.</span>
      <!-- The longest line: on a phone it breaks in two rather than shrinking the others. -->
      <span class="welcome__long"><span class="gilt-line">Unzählige</span> <span class="gilt-line">Schlachten.</span></span>
    </h1>
    <p class="welcome__lead">
      Du öffnest ein Booster-Display, baust daraus dein erstes Commander-Deck und verbesserst es ein Jahr lang mit Karten, die du in der Liga bekommst.
    </p>
    <dl class="welcome__facts">
      <div v-if="seasons.leagueStartDate"><dt>Start</dt><dd>{{ germanDay(seasons.leagueStartDate) }}</dd></div>
      <div><dt>Seasons</dt><dd>{{ seasons.seasonCount }}</dd></div>
      <div v-if="seasons.leagueEndDate"><dt>Ende</dt><dd>{{ germanDay(seasons.leagueEndDate) }}</dd></div>
    </dl>
    <p class="welcome__hint"><span aria-hidden="true">←</span> Wischen, um dich umzusehen</p>
  </div>
</template>

<script setup lang="ts">
import { germanDay } from '~/utils/introduction'

defineProps<{ active?: boolean, starter?: unknown }>()
defineEmits<{ next: [], starter: [value: unknown] }>()

const { settings } = useLeagueSettings()
const seasons = computed(() => settings.value.seasons)
</script>

<style lang="scss" scoped>
.gilt-line {
  @include gilt-line;
  // The outline shows this font's overlapping contours at these sizes.
  -webkit-text-stroke: 0;
}

.welcome {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: safe center;
  gap: $spacing-4;
  height: 100%;
  padding: $spacing-3 $spacing-4;
  overflow: hidden auto;
  text-align: center;
  scrollbar-width: none;

  &__eyebrow {
    @include ui-label(0.7rem);
    letter-spacing: 0.22em;
    color: $color-accent;
  }

  &__title {
    display: grid;
    justify-items: center;
    // Bounded by the height too, for phones on their side.
    font-size: min(10vw, 11dvh, 5rem);
    line-height: 1.12;
    @include cast-gilt-shadow;
  }

  // "Unzählige Schlachten." on two lines on a phone, on one where it fits.
  &__long {
    display: grid;
    justify-items: center;
  }

  &__lead {
    max-width: 32rem;
    font-size: $font-size-lg;
    line-height: 1.5;
    text-shadow: 0 1px 6px #000;
    text-wrap: pretty;
  }

  &__facts {
    display: flex;
    margin-top: $spacing-2;

    div {
      padding: 0 $spacing-4;
    }

    div + div {
      border-left: 1px solid rgba($color-accent, 0.3);
    }

    dt {
      @include ui-label(0.6rem);
      color: $color-text-muted;
    }

    dd {
      white-space: nowrap;
      font-weight: $font-weight-semibold;
      line-height: 1.35;
    }
  }

  &__hint {
    margin-top: $spacing-2;
    color: $color-text-muted;
    font-size: $font-size-sm;

    span {
      display: inline-block;
      color: $color-accent;
      animation: welcome-swipe 2.4s ease-in-out infinite;
    }
  }
}

@keyframes welcome-swipe {
  0%, 60%, 100% { transform: none; }
  80% { transform: translateX(-10px); }
}

// Nothing to swipe with a mouse.
@media (hover: hover) and (pointer: fine) {
  .welcome__hint { display: none; }
}

@media (min-width: $breakpoint-md) {
  .welcome__title { font-size: min(6.4vw, 12dvh, 5rem); }

  .welcome__long {
    display: flex;
    gap: 0.3em;
  }
}

@media (max-height: 480px) {
  .welcome { gap: $spacing-2; }
  .welcome__title { font-size: 11dvh; }

  .welcome__long {
    display: flex;
    gap: 0.3em;
  }
  .welcome__lead { font-size: $font-size-sm; }
}

@media (prefers-reduced-motion: reduce) {
  .welcome__hint span { animation: none; }
}
</style>
