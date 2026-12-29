<template>
  <div class="chapter">
    <!-- One screen of the introduction: heading, something to look at or play with, a few notes.
         Phones stack them; wide screens lay them out as the chapter asks (layout). -->
    <!-- Behind it all, filling the screen: a picture the chapter may set (backdrop). -->
    <div v-if="$slots.backdrop" class="chapter__backdrop" aria-hidden="true"><slot name="backdrop" /></div>
    <div class="chapter__inner" :class="`chapter__inner--${solo ? 'solo' : layout}`">
      <header class="chapter__head">
        <p v-if="eyebrow" class="chapter__eyebrow">{{ eyebrow }}</p>
        <h2 class="chapter__title">{{ title }}</h2>
        <p v-if="lead || $slots.lead" class="chapter__lead"><slot name="lead">{{ lead }}</slot></p>
      </header>
      <div class="chapter__visual"><slot /></div>
      <div v-if="$slots.notes" ref="notes" class="chapter__notes"><slot name="notes" /></div>
    </div>
  </div>
</template>

<script setup lang="ts">
// On wide screens: side puts the text left of the visual, flip right of it, stack above it
// with the notes in columns below. solo: one narrow centred column.
withDefaults(defineProps<{
  title: string
  eyebrow?: string
  lead?: string
  solo?: boolean
  layout?: 'side' | 'flip' | 'stack'
}>(), { layout: 'side' })

// Phones with room for one note only: the notes take turns, five seconds each.
// The query matches the one-note rule below (and stops where the notes give way).
const ONE_NOTE = '(max-width: 1023px) and (max-height: 700px) and (min-height: 661px)'
const notes = ref<HTMLElement>()
let turn = 0
let rotation: ReturnType<typeof setInterval> | undefined
let query: MediaQueryList | undefined

const items = () => [...(notes.value?.querySelectorAll<HTMLElement>('li') ?? [])]
function mark() {
  items().forEach((item, position) => item.classList.toggle('is-shown', position === turn))
}
function rotate() {
  clearInterval(rotation)
  turn = 0
  mark()
  if (!query?.matches || items().length < 2) return
  rotation = setInterval(() => {
    turn = (turn + 1) % items().length
    mark()
  }, 5000)
}

onMounted(() => {
  query = window.matchMedia(ONE_NOTE)
  query.addEventListener('change', rotate)
  rotate()
})
onBeforeUnmount(() => {
  clearInterval(rotation)
  query?.removeEventListener('change', rotate)
})
</script>

<style lang="scss" scoped>
.chapter {
  position: relative;
  isolation: isolate;
  display: flex;
  height: 100%;
  // Small phones and large type: the chapter scrolls inside its own screen.
  overflow: hidden auto;
  scrollbar-width: none;

  &::-webkit-scrollbar {
    display: none;
  }

  &__backdrop {
    position: absolute;
    inset: 0;
    z-index: -1;
    overflow: hidden;
    pointer-events: none;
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

// Phones: two notes at most, so the chapter fits its screen.
@media (max-width: #{$breakpoint-lg - 1px}) {
  .chapter__notes :deep(li:nth-child(n + 3)) {
    display: none;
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

    // All notes in one cell, one shown at a time: they fade over into each other.
    &__notes :deep(ul) {
      grid-template-areas: 'note';
    }

    &__notes :deep(li),
    &__notes :deep(li:nth-child(n + 3)) {
      display: block;
      grid-area: note;
      opacity: 0;
      visibility: hidden;
      transition: opacity 0.6s ease, visibility 0.6s;
    }

    // The first one until the turns begin (and on the server).
    &__notes :deep(ul:not(:has(.is-shown)) > li:first-child),
    &__notes :deep(li.is-shown) {
      opacity: 1;
      visibility: visible;
    }
  }
}

// Small phones: the lead and the visual tell it, the notes wait for a bigger screen.
@media (max-width: #{$breakpoint-lg - 1px}) and (max-height: 660px) and (min-height: 481px) {
  .chapter__notes {
    display: none;
  }
}

// Wide screens: text and visual side by side, either way round.
@media (min-width: $breakpoint-lg), (max-height: 480px) and (min-width: 640px) {
  .chapter__inner--side,
  .chapter__inner--flip {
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

  .chapter__inner--flip {
    grid-template: 'visual head' auto 'visual notes' auto / minmax(0, 3fr) minmax(0, 2fr);
  }
}

@media (min-width: $breakpoint-lg) {
  .chapter__notes :deep(ul) {
    gap: $spacing-4;
  }

  // Heading on top, the visual across the whole width below it, the notes side by side under that.
  .chapter__inner--stack {
    gap: $spacing-6;
    width: min(100%, 72rem);

    .chapter__lead {
      max-width: 44rem;
    }

    .chapter__notes {
      font-size: $font-size-base;

      :deep(ul) {
        grid-auto-columns: minmax(0, 1fr);
        grid-auto-flow: column;
        gap: $spacing-8;
      }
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

  .chapter__inner--side,
  .chapter__inner--flip {
    column-gap: $spacing-6;
  }
}

@media (prefers-reduced-motion: reduce) {
  .chapter__notes :deep(li) {
    transition: none;
  }
}
</style>
