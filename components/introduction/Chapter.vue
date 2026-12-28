<template>
  <!-- One screen of the introduction: heading, something to look at or play with, a few notes.
       Phones stack them; wide screens put the text beside the visual. -->
  <div class="chapter">
    <div class="chapter__inner" :class="{ 'chapter__inner--solo': solo }">
      <header class="chapter__head">
        <p v-if="eyebrow" class="chapter__eyebrow">{{ eyebrow }}</p>
        <h2 class="chapter__title">{{ title }}</h2>
        <p v-if="lead" class="chapter__lead">{{ lead }}</p>
      </header>
      <div class="chapter__visual"><slot /></div>
      <div v-if="$slots.notes" class="chapter__notes"><slot name="notes" /></div>
    </div>
  </div>
</template>

<script setup lang="ts">
// solo: one centred column on wide screens too.
defineProps<{ title: string, eyebrow?: string, lead?: string, solo?: boolean }>()
</script>

<style lang="scss" scoped>
.chapter {
  display: flex;
  height: 100%;
  // Small phones and large type: the chapter scrolls inside its own screen.
  overflow: hidden auto;
  scrollbar-width: none;

  &::-webkit-scrollbar {
    display: none;
  }

  &__inner {
    display: grid;
    align-content: center;
    gap: $spacing-3;
    width: min(100%, 34rem);
    // auto, not align-items: center, so tall content can be scrolled to its top.
    margin: auto;
    padding: $spacing-2 $spacing-4;
  }

  &__head {
    text-align: center;
  }

  &__eyebrow {
    margin-bottom: 2px;
    @include ui-label(0.62rem);
    letter-spacing: 0.26em;
    color: $color-primary-light;
  }

  &__title {
    font-size: clamp(1.3rem, 6.4vw, 2.4rem);
    line-height: 1.1;
    text-wrap: balance;
  }

  &__lead {
    margin: $spacing-1 auto 0;
    max-width: 30rem;
    font-size: 0.94rem;
    line-height: 1.4;
    text-wrap: pretty;
  }

  &__visual {
    min-width: 0;
  }

  &__notes {
    min-width: 0;
    color: $color-text-muted;
    font-size: $font-size-sm;
    line-height: 1.4;

    :deep(ul) {
      display: grid;
      gap: 6px;
      padding: 0;
      list-style: none;
    }

    :deep(li) {
      position: relative;
      padding-left: 1.4rem;
    }

    // The app's diamond marks.
    :deep(li)::before {
      content: '';
      position: absolute;
      top: 0.5em;
      left: 0.2rem;
      width: 7px;
      height: 7px;
      background: $color-accent;
      transform: rotate(45deg);
    }

    :deep(strong) {
      color: $color-text;
      font-weight: $font-weight-semibold;
    }
  }
}

// A phone with the browser's own bars showing: tighter, and one note instead of two.
@media (max-width: #{$breakpoint-lg - 1px}) and (max-height: 700px) and (min-height: 481px) {
  .chapter {
    &__inner {
      gap: $spacing-2;
      padding-block: 4px;
    }

    &__title {
      font-size: clamp(1.2rem, 5.6vw, 2rem);
    }

    &__lead {
      font-size: 0.88rem;
    }

    &__notes :deep(li:nth-child(n + 2)) {
      display: none;
    }
  }
}

@media (min-width: $breakpoint-lg), (max-height: 480px) and (min-width: 640px) {
  .chapter__inner:not(.chapter__inner--solo) {
    grid-template: 'head visual' auto 'notes visual' auto / minmax(0, 2fr) minmax(0, 3fr);
    column-gap: $spacing-12;
    width: min(100%, 76rem);

    .chapter__head {
      grid-area: head;
      align-self: end;
      text-align: left;
    }

    .chapter__lead {
      margin-left: 0;
    }

    .chapter__visual {
      grid-area: visual;
      align-self: center;
    }

    .chapter__notes {
      grid-area: notes;
      align-self: start;
      font-size: $font-size-base;
    }
  }
}

// A phone on its side: hardly any height, so the title gives way first.
@media (max-height: 480px) {
  .chapter {
    &__title {
      font-size: 1.35rem;
    }

    &__lead,
    &__notes {
      font-size: 0.88rem !important;
    }
  }

  .chapter__inner:not(.chapter__inner--solo) {
    column-gap: $spacing-6;
  }
}
</style>
