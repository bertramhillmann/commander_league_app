<template>
  <div class="ornate-heading" :class="{ 'ornate-heading--left': align === 'left' }">
    <svg
      class="ornate-heading__sigil"
      viewBox="0 0 400 160"
      aria-hidden="true"
      focusable="false"
    >
      <g fill="none" stroke="currentColor" stroke-width="1">
        <!-- Astrolabe rings, cut off at the baseline -->
        <path d="M70 160 A130 130 0 0 1 330 160" />
        <path d="M100 160 A100 100 0 0 1 300 160" opacity="0.7" />
        <path d="M150 160 A50 50 0 0 1 250 160" opacity="0.45" />
        <!-- Crossing rays -->
        <path d="M200 8 L200 70" />
        <path d="M118 18 L178 66" opacity="0.8" />
        <path d="M282 18 L222 66" opacity="0.8" />
        <path d="M60 40 L150 82" opacity="0.4" />
        <path d="M340 40 L250 82" opacity="0.4" />
        <!-- Ray caps -->
        <path d="M112 12 L124 24 M124 12 L112 24" />
        <path d="M276 12 L288 24 M288 12 L276 24" />
      </g>
      <!-- Centre diamond -->
      <path d="M200 30 L208 40 L200 50 L192 40 Z" fill="currentColor" opacity="0.85" />
    </svg>

    <p v-if="eyebrow" class="ornate-heading__eyebrow">{{ eyebrow }}</p>
    <component :is="tag" class="ornate-heading__title">
      <slot>{{ title }}</slot>
    </component>
    <p v-if="subtitle" class="ornate-heading__subtitle">{{ subtitle }}</p>
  </div>
</template>

<script setup lang="ts">
withDefaults(defineProps<{
  title?: string
  eyebrow?: string
  subtitle?: string
  tag?: 'h1' | 'h2' | 'h3'
  align?: 'center' | 'left'
}>(), {
  title: '',
  eyebrow: '',
  subtitle: '',
  tag: 'h2',
  align: 'center',
})
</script>

<style lang="scss" scoped>
.ornate-heading {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  padding-top: 3.6rem;
  margin-bottom: $spacing-6;
  text-align: center;
  isolation: isolate;

  &__sigil {
    position: absolute;
    top: 0;
    left: 50%;
    z-index: -1;
    width: min(340px, 80%);
    height: auto;
    transform: translateX(-50%);
    color: rgba($color-accent, 0.26);
    pointer-events: none;
  }

  &__eyebrow {
    @include ui-label(0.68rem);
    letter-spacing: 0.3em;
    color: $color-text-muted;
    margin-bottom: 4px;
  }

  &__title {
    margin: 0;
    font-family: $font-family-display;
    font-size: clamp(1.5rem, 2.4vw, 2.1rem);
    font-weight: $font-weight-semibold;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: $color-accent;
    text-shadow: 0 2px 12px rgba(0, 0, 0, 0.9);
  }

  &__subtitle {
    max-width: 46rem;
    margin-top: $spacing-2;
    color: $color-text-muted;
    font-size: $font-size-sm;
  }

  &--left {
    align-items: flex-start;
    text-align: left;

    .ornate-heading__sigil {
      left: 0;
      transform: translateX(-28%);
      width: min(320px, 80%);
    }
  }
}
</style>
