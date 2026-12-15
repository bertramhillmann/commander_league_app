<template>
  <Teleport to="body">
    <Transition name="admin-dialog">
      <div
        v-if="open"
        class="admin-dialog"
        role="dialog"
        aria-modal="true"
        :aria-labelledby="`${id}-title`"
        :style="layer ? { zIndex: layer } : undefined"
        @click.self="$emit('close')"
        @keydown.esc="$emit('close')"
      >
        <div class="admin-dialog__panel">
          <p v-if="eyebrow" class="admin-dialog__eyebrow">{{ eyebrow }}</p>
          <h2 :id="`${id}-title`" class="admin-dialog__title">{{ title }}</h2>
          <slot />
          <div v-if="$slots.actions" class="admin-dialog__actions">
            <slot name="actions" />
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
// layer: a z-index above the default, for dialogs that open over other dialogs.
const props = defineProps<{ open: boolean, id: string, title: string, eyebrow?: string, layer?: number }>()
defineEmits<{ close: [] }>()

useScrollLock(() => props.open)
</script>

<style lang="scss" scoped>
// The commander dialog: centred over the blurred page.
.admin-dialog {
  position: fixed;
  inset: 0;
  z-index: 10000;
  display: grid;
  place-items: center;
  padding: $spacing-6;
  overflow-y: auto;
  background: radial-gradient(
    circle at 50% 50%,
    rgba(0, 0, 0, 0.94) 0%,
    rgba(0, 0, 0, 0.82) 35%,
    rgba(0, 0, 0, 0.55) 70%,
    rgba(0, 0, 0, 0.35) 100%
  );
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
}

.admin-dialog__panel {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: $spacing-4;
  max-width: min(32rem, 100%);
  text-align: center;
}

.admin-dialog__eyebrow {
  @include ui-label(0.68rem);
  letter-spacing: 0.3em;
  color: $color-accent;
}

.admin-dialog__title {
  margin-top: -$spacing-2;
  font-size: $font-size-2xl;
}

.admin-dialog__actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: $spacing-3;

  // On phones the buttons stack, the main action (always last in the slot) on top.
  @media (max-width: $breakpoint-sm) {
    flex-direction: column-reverse;
    align-items: center;
  }
}

:slotted(.admin-dialog__note) {
  color: $color-text-muted;
  font-size: $font-size-sm;
}

.admin-dialog-enter-active,
.admin-dialog-leave-active {
  transition: opacity 0.2s ease;

  .admin-dialog__panel {
    transition: transform 0.2s ease;
  }
}

.admin-dialog-enter-from,
.admin-dialog-leave-to {
  opacity: 0;

  .admin-dialog__panel {
    transform: scale(0.96);
  }
}
</style>
