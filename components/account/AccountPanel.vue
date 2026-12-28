<template>
  <section class="account-panel" :class="{ 'account-panel--danger': danger }" :aria-labelledby="headingId">
    <span class="account-panel__corner account-panel__corner--tl" aria-hidden="true" />
    <span class="account-panel__corner account-panel__corner--br" aria-hidden="true" />
    <header class="account-panel__head">
      <p v-if="eyebrow" class="account-panel__eyebrow">{{ eyebrow }}</p>
      <h2 :id="headingId" class="account-panel__title">{{ title }}</h2>
      <p v-if="$slots.intro" class="account-panel__intro"><slot name="intro" /></p>
    </header>
    <slot />
  </section>
</template>

<script setup lang="ts">
const props = defineProps<{ title: string, eyebrow?: string, id: string, danger?: boolean }>()
const headingId = computed(() => `${props.id}-title`)
</script>

<style lang="scss" scoped>
// The user menu's panel, as a page section: dark plate, gold hairline, corner marks.
.account-panel {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: $spacing-4;
  padding: $spacing-6;
  border: 1px solid rgba($color-accent, 0.3);
  background:
    radial-gradient(120% 60% at 50% 0%, rgba($color-accent, 0.07), transparent 65%),
    linear-gradient(180deg, #15120f, #0a0908);
  box-shadow:
    0 1.2rem 3rem rgba(0, 0, 0, 0.55),
    inset 0 0 0 3px rgba(10, 9, 8, 0.9),
    inset 0 0 0 4px rgba($color-accent, 0.1);
  color: $color-text;

  @media (max-width: 560px) {
    padding: $spacing-4;
  }
}

.account-panel__corner {
  position: absolute;
  width: 14px;
  height: 14px;
  border: 0 solid rgba($color-accent, 0.7);
  pointer-events: none;

  &--tl { top: 5px; left: 5px; border-top-width: 1px; border-left-width: 1px; }
  &--br { right: 5px; bottom: 5px; border-right-width: 1px; border-bottom-width: 1px; }
}

.account-panel__head {
  display: flex;
  flex-direction: column;
  gap: $spacing-1;
}

.account-panel__eyebrow {
  @include ui-label(0.68rem);
  letter-spacing: 0.3em;
  color: $color-accent;
}

.account-panel__title {
  font-size: $font-size-xl;
}

.account-panel__intro {
  color: $color-text-muted;
  font-size: $font-size-sm;
}

// Something in this panel needs the player's attention: the gold turns red.
.account-panel--danger {
  border-color: rgba($color-danger, 0.75);
  background:
    radial-gradient(120% 60% at 50% 0%, rgba($color-danger, 0.2), transparent 65%),
    linear-gradient(180deg, #1a0f0d, #0c0807);
  box-shadow:
    0 1.2rem 3rem rgba(0, 0, 0, 0.55),
    inset 0 0 0 3px rgba(10, 9, 8, 0.9),
    inset 0 0 0 4px rgba($color-danger, 0.3);

  .account-panel__corner {
    border-color: $color-danger;
  }

  .account-panel__eyebrow,
  .account-panel__title {
    color: #e06a5c;
  }
}
</style>
