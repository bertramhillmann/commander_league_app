<template>
  <!-- Seen only: whatever it hangs under needs its own aria-label. Spans, so it may sit in a link or button. -->
  <span class="hover-tip" aria-hidden="true">
    <span class="hover-tip__title">{{ title }}</span>
    <span class="hover-tip__text"><slot /></span>
  </span>
</template>

<script setup lang="ts">
/**
 * The app's own mouse-over, in place of a `title`. Put it directly inside the link or button
 * it explains, which must be `position: relative`; it shows below while that is hovered or
 * focused by keyboard.
 */
defineProps<{ title: string }>()
</script>

<style lang="scss" scoped>
.hover-tip {
  position: absolute;
  top: calc(100% + 14px);
  left: 50%;
  z-index: 50;
  display: grid;
  justify-items: center;
  gap: 6px;
  padding: $spacing-3 $spacing-4;
  border: 1px solid rgba($color-accent, 0.4);
  background: linear-gradient(180deg, #13100d, #0b0908);
  box-shadow: inset 0 0 0 3px #0b0908, inset 0 0 0 4px rgba($color-accent, 0.1), 0 18px 36px -12px rgba(0, 0, 0, 0.95);
  color: $color-text;
  font-size: $font-size-xs;
  line-height: 1.4;
  text-shadow: none;
  white-space: nowrap;
  pointer-events: none;
  opacity: 0;
  visibility: hidden;
  transform: translate(-50%, -4px);
  transition: opacity 140ms ease, transform 140ms ease, visibility 140ms;
}

.hover-tip__title {
  @include ui-label(0.64rem);
  letter-spacing: 0.2em;
  margin-right: -0.2em; // the last letter's spacing, so it stays centred
  color: $color-accent;
}

:focus-visible > .hover-tip {
  opacity: 1;
  visibility: visible;
  transform: translate(-50%, 0);
}

// Only with a real pointer: a tap would leave it standing.
@media (hover: hover) {
  :hover > .hover-tip {
    opacity: 1;
    visibility: visible;
    transform: translate(-50%, 0);
    transition-delay: 120ms;
  }
}

@media (prefers-reduced-motion: reduce) {
  .hover-tip {
    transition: none;
  }
}
</style>
