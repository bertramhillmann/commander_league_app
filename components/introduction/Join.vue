<template>
  <div class="join">
    <p class="join__eyebrow">{{ starter ? `Du startest mit ${starter.name}` : 'Dein Platz am Tisch' }}</p>
    <h2 class="join__title"><span class="gilt-line">Bist du</span><span class="gilt-line">dabei?</span></h2>
    <ol class="join__steps">
      <li><b>Melde dich</b> bei Thrym oder Robert oder bei der Person, die dir den Link geschickt hat.</li>
      <li><b>Besorg dir ein Display</b> aus einem der {{ settings.starter.sets.length }} Startsets. Mehr musst du nicht kaufen, eine Teilnahmegebühr gibt es nicht.</li>
      <li><b>Öffne es vor Zeugen,</b> vor Ort oder per Webcam, und bau dein erstes Deck.</li>
    </ol>
    <div class="join__links">
      <NuxtLink to="/rules" class="join__main">Alle Regeln lesen</NuxtLink>
      <NuxtLink to="/login" class="join__login">Ich habe schon einen Zugang</NuxtLink>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { StarterSetView } from '~/utils/starterSets'

defineProps<{ active?: boolean, starter?: StarterSetView | null }>()
defineEmits<{ next: [], starter: [value: unknown] }>()

const { settings } = useLeagueSettings()
</script>

<style lang="scss" scoped>
.gilt-line {
  @include gilt-line;
  // As on the first chapter.
  -webkit-text-stroke: 0;
}

.join {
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
    letter-spacing: 0.18em;
    color: $color-accent;
  }

  &__title {
    display: grid;
    justify-items: center;
    font-size: min(14vw, 11dvh, 5.4rem);
    line-height: 1.05;
    @include cast-gilt-shadow;
  }

  &__steps {
    display: grid;
    gap: $spacing-3;
    width: min(100%, 32rem);
    padding: 0;
    list-style: none;
    counter-reset: step;
    text-align: left;
    line-height: 1.4;
    text-shadow: 0 1px 6px #000;

    li {
      position: relative;
      counter-increment: step;
      padding-left: 2.8rem;
    }

    li::before {
      content: counter(step);
      position: absolute;
      top: 0;
      left: 0;
      font-family: $font-family-display;
      font-size: 2.1rem;
      font-weight: $font-weight-semibold;
      line-height: 1;
      color: $color-primary-light;
    }

    b {
      font-weight: $font-weight-semibold;
      color: $color-accent-light;
    }
  }

  &__links {
    display: grid;
    justify-items: center;
    gap: $spacing-2;
    margin-top: $spacing-2;
  }

  &__main {
    padding: 15px $spacing-8;
    @include button-major;
  }

  &__login {
    padding: 10px;
    color: $color-text-muted;
    font-size: $font-size-sm;
    text-decoration: underline;
    text-underline-offset: 3px;
  }
}

// Small phones: smaller type, so the buttons stay on screen.
@media (max-width: #{$breakpoint-lg - 1px}) and (max-height: 660px) and (min-height: 481px) {
  .join {
    gap: $spacing-2;

    &__title {
      font-size: min(12vw, 9dvh, 5.4rem);
    }

    &__steps {
      gap: $spacing-2;
      font-size: 0.88rem;

      li::before {
        font-size: 1.7rem;
      }
    }

    &__links {
      gap: 0;
      margin-top: 0;
    }

    &__main {
      padding-block: 12px;
    }
  }
}
</style>
