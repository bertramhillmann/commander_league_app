<template>
  <!-- The framed popup of the tickets page, in the trade dialog's look. -->
  <Teleport to="body">
    <Transition name="ticket-frame">
      <div v-if="open" class="ticket-frame" @mousedown.self="$emit('close')" @keydown.esc="$emit('close')">
        <section
          ref="panel"
          class="ticket-frame__panel"
          role="dialog"
          aria-modal="true"
          :aria-labelledby="labelledby"
          tabindex="-1"
        >
          <span class="ticket-frame__corner ticket-frame__corner--tl" aria-hidden="true" />
          <span class="ticket-frame__corner ticket-frame__corner--tr" aria-hidden="true" />
          <span class="ticket-frame__corner ticket-frame__corner--bl" aria-hidden="true" />
          <span class="ticket-frame__corner ticket-frame__corner--br" aria-hidden="true" />

          <button type="button" class="ticket-frame__close" aria-label="Close" @click="$emit('close')">×</button>

          <div class="ticket-frame__scroll">
            <slot />
          </div>
        </section>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
const props = defineProps<{ open: boolean, labelledby: string }>()
defineEmits<{ close: [] }>()

const panel = ref<HTMLElement>()
useScrollLock(() => props.open)

// Focus the panel, so Escape closes it right away.
watch(() => props.open, async (open) => {
  if (!open) return
  await nextTick()
  panel.value?.focus()
})
</script>

<style lang="scss" scoped>
.ticket-frame {
  position: fixed;
  inset: 0;
  z-index: 1300;
  display: grid;
  place-items: center;
  padding: $spacing-6;
  overflow-y: auto;
  background:
    radial-gradient(80% 60% at 50% 0%, rgba($color-primary-dark, 0.35), transparent 70%),
    rgba(3, 3, 3, 0.82);
}

.ticket-frame__panel {
  position: relative;
  display: flex;
  flex-direction: column;
  width: min(100%, 720px);
  max-height: calc(100vh - #{$spacing-6 * 2});
  border: 1px solid rgba($color-accent, 0.28);
  background:
    radial-gradient(120% 50% at 50% 0%, rgba($color-accent, 0.07), transparent 60%),
    linear-gradient(180deg, #14110e, #0a0908 40%);
  box-shadow:
    0 2rem 5rem rgba(0, 0, 0, 0.7),
    inset 0 0 0 4px rgba(10, 9, 8, 0.9),
    inset 0 0 0 5px rgba($color-accent, 0.12);
  outline: none;
}

.ticket-frame__scroll {
  min-height: 0;
  margin: 36px 14px 32px 0;
  overflow-y: auto;
  padding: 0 calc(#{$spacing-8} - 14px) 0 $spacing-8;
  scrollbar-width: thin;
  scrollbar-color: rgba($color-accent, 0.3) transparent;
}

.ticket-frame__corner {
  position: absolute;
  width: 18px;
  height: 18px;
  border-color: rgba($color-accent, 0.6);
  border-style: solid;
  pointer-events: none;

  &--tl { top: 8px; left: 8px; border-width: 1px 0 0 1px; }
  &--tr { top: 8px; right: 8px; border-width: 1px 1px 0 0; }
  &--bl { bottom: 8px; left: 8px; border-width: 0 0 1px 1px; }
  &--br { bottom: 8px; right: 8px; border-width: 0 1px 1px 0; }
}

.ticket-frame__close {
  position: absolute;
  top: $spacing-3;
  right: $spacing-4;
  z-index: 1;
  width: 34px;
  height: 34px;
  border: 1px solid transparent;
  background: transparent;
  color: $color-text-muted;
  font-size: 1.5rem;
  line-height: 1;
  cursor: pointer;
  transition: color $transition-fast, border-color $transition-fast;

  &:hover,
  &:focus-visible {
    color: $color-accent;
    border-color: rgba($color-accent, 0.4);
  }
}

.ticket-frame-enter-active,
.ticket-frame-leave-active {
  transition: opacity 180ms ease;

  .ticket-frame__panel {
    transition: transform 220ms ease;
  }
}

.ticket-frame-enter-from,
.ticket-frame-leave-to {
  opacity: 0;

  .ticket-frame__panel {
    transform: translateY(12px) scale(0.98);
  }
}

@media (max-width: $breakpoint-sm) {
  .ticket-frame {
    padding: $spacing-2;
  }

  .ticket-frame__panel {
    max-height: calc(100vh - #{$spacing-2 * 2});
  }

  .ticket-frame__scroll {
    padding: 0 $spacing-3 0 $spacing-4;
  }
}
</style>
