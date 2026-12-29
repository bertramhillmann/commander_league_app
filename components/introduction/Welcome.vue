<template>
  <div class="welcome">
    <p class="welcome__eyebrow">Limited Commander League 2027</p>
    <h1 class="welcome__title">
      <span class="gilt-line">Ein Display.</span>
      <span class="gilt-line">Ein Jahr.</span>
      <!-- The longest line: on a phone it breaks in two rather than shrinking the others. -->
      <span class="welcome__long">
        <span class="welcome__fire">Unzählige</span> <span class="welcome__fire">Schlachten.</span>
        <!-- Sparks flying off the burning words, only while the chapter is on screen. -->
        <span v-if="active" class="welcome__sparks"><UIPlayEmbers :speed="2.6" :max="46" /></span>
      </span>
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

    // The bevel shadow on the gilt lines only: the fire has its own glow.
    > .gilt-line {
      @include cast-gilt-shadow;
    }
  }

  // "Unzählige Schlachten." on two lines on a phone, on one where it fits.
  &__long {
    position: relative;
    display: grid;
    justify-items: center;

    // Heat haze behind the words, swelling and sinking like a fire breathing.
    &::before {
      content: '';
      position: absolute;
      inset: 10% -8% -6%;
      z-index: -1;
      background:
        radial-gradient(50% 60% at 30% 70%, rgba(#f4581c, 0.45), transparent 70%),
        radial-gradient(45% 55% at 72% 65%, rgba($color-primary-light, 0.5), transparent 70%);
      filter: blur(18px);
      animation: welcome-haze 2.8s ease-in-out infinite alternate;
      pointer-events: none;
    }
  }

  // The burning words: molten bands flowing up through the letters, a flickering glow round them.
  &__fire {
    display: block;
    margin-right: -0.06em;
    white-space: nowrap;
    background:
      linear-gradient(0deg, rgba(70, 0, 0, 0.75) 0%, transparent 45%),
      repeating-linear-gradient(0deg, #9e0d0a 0, #d8240f 0.22em, #ff5a1a 0.4em, #ff9a2e 0.52em, #ffd27a 0.6em, #ff7a1f 0.68em, #d8240f 0.85em, #9e0d0a 1em);
    background-size: 100% 100%, 100% 1em;
    -webkit-background-clip: text;
    background-clip: text;
    color: transparent;
    filter:
      drop-shadow(0 0 0.06em rgba(255, 170, 60, 0.7))
      drop-shadow(0 0 0.3em rgba(230, 50, 15, 0.55))
      drop-shadow(0 5px 7px rgba(0, 0, 0, 0.85));
    animation: welcome-flow 1.4s linear infinite, welcome-flicker 2.3s steps(1, end) infinite;

    & + & {
      animation-delay: 0s, -1.1s;
    }
  }

  // Taller than the words: the sparks rise well above them.
  &__sparks {
    position: absolute;
    inset: -0.9em -0.4em -0.05em;
    z-index: 1;
    pointer-events: none;
    mix-blend-mode: screen;

    // Only the sparks: the embers' own coals would draw a box round the words.
    :deep(.play-embers__heat) {
      display: none;
    }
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

@keyframes welcome-flow {
  to { background-position: 0 0, 0 -1em; }
}

// Uneven, like a real flame: brighter, dimmer, a flare, settle.
@keyframes welcome-flicker {
  0% {
    filter: drop-shadow(0 0 0.06em rgba(255, 170, 60, 0.7)) drop-shadow(0 0 0.3em rgba(230, 50, 15, 0.55)) drop-shadow(0 5px 7px rgba(0, 0, 0, 0.85));
  }

  23% {
    filter: drop-shadow(0 0 0.08em rgba(255, 190, 80, 0.85)) drop-shadow(0 0 0.42em rgba(240, 70, 20, 0.7)) drop-shadow(0 5px 7px rgba(0, 0, 0, 0.85));
  }

  41% {
    filter: drop-shadow(0 0 0.05em rgba(255, 150, 50, 0.6)) drop-shadow(0 0 0.24em rgba(210, 40, 12, 0.45)) drop-shadow(0 5px 7px rgba(0, 0, 0, 0.85));
  }

  67% {
    filter: drop-shadow(0 0 0.1em rgba(255, 210, 110, 0.9)) drop-shadow(0 0 0.5em rgba(255, 80, 25, 0.75)) drop-shadow(0 5px 7px rgba(0, 0, 0, 0.85));
  }

  82% {
    filter: drop-shadow(0 0 0.06em rgba(255, 165, 55, 0.7)) drop-shadow(0 0 0.32em rgba(225, 50, 15, 0.55)) drop-shadow(0 5px 7px rgba(0, 0, 0, 0.85));
  }
}

@keyframes welcome-haze {
  from { opacity: 0.55; transform: scale(0.96, 0.9); }
  to { opacity: 1; transform: scale(1.04, 1.08); }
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
  .welcome__hint span,
  .welcome__long::before,
  .welcome__fire { animation: none; }

  .welcome__sparks { display: none; }
}
</style>
