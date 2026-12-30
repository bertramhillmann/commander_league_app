<template>
  <Teleport to="body">
    <Transition name="add-game">
      <div v-if="open" class="add-game" @mousedown.self="close">
        <section ref="panel" class="add-game__panel" role="dialog" aria-modal="true" aria-labelledby="add-game-title" tabindex="-1">
          <span class="add-game__corner add-game__corner--tl" aria-hidden="true" />
          <span class="add-game__corner add-game__corner--tr" aria-hidden="true" />
          <span class="add-game__corner add-game__corner--bl" aria-hidden="true" />
          <span class="add-game__corner add-game__corner--br" aria-hidden="true" />
          <button type="button" class="add-game__close" aria-label="Close" @click="close">×</button>

          <div class="add-game__scroll">
            <header class="add-game__head">
              <p class="add-game__eyebrow">Played on paper</p>
              <h2 id="add-game-title" class="add-game__title">Add a game</h2>
              <p class="add-game__note">
                {{ isAdmin ? 'It counts as soon as you save it.' : 'It is listed as waiting until an admin approves it.' }}
              </p>
            </header>
            <GamesGameEntryForm ref="form" @saved="emit('saved', $event)" />
          </div>
        </section>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
const props = defineProps<{ open: boolean }>()
const emit = defineEmits<{ close: [], saved: [result: { pending: boolean }] }>()

const { isAdmin } = useAuth()
const { askConfirm, question } = useConfirmDialog()

const panel = ref<HTMLElement | null>(null)
const form = ref<{ dirty: boolean } | null>(null)

useScrollLock(() => props.open)

/** A half-filled form is not thrown away by a stray click. */
async function close() {
  if (question.value) return
  if (form.value?.dirty && !await askConfirm({
    title: 'Discard this game?',
    message: 'What you entered so far is lost.',
    confirmLabel: 'Discard',
    danger: true,
  })) return
  emit('close')
}

function onKeydown(event: KeyboardEvent) {
  // A question on top, or a field's open suggestions, take the Escape first. The question is
  // answered by the time the key gets here, so its dialog is told by where the key was pressed.
  if (event.key !== 'Escape' || event.defaultPrevented || question.value) return
  if ((event.target as Element | null)?.closest?.('.admin-dialog')) return
  void close()
}

watch(() => props.open, (open) => {
  if (!import.meta.client) return
  if (open) {
    document.addEventListener('keydown', onKeydown)
    void nextTick(() => panel.value?.focus())
  } else {
    document.removeEventListener('keydown', onKeydown)
  }
}, { immediate: true })
onBeforeUnmount(() => document.removeEventListener('keydown', onKeydown))
</script>

<style lang="scss" scoped>
.add-game {
  @include dialog-backdrop;
  overflow-y: auto;
}

// The frame: fixed height, its corners pinned to it. Content scrolls inside.
.add-game__panel {
  @include dialog-panel;
}

.add-game__scroll {
  min-height: 0;
  margin: 36px 14px 36px 0;
  padding: 0 calc(#{$spacing-8} - 14px) 0 $spacing-8;
  overflow-y: auto;
  scrollbar-width: thin;
  scrollbar-color: rgba($color-accent, 0.3) transparent;
}

.add-game__corner {
  @include dialog-corner;
}

.add-game__close {
  @include dialog-close;
}

.add-game__head {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: $spacing-2;
  margin-bottom: $spacing-6;
  text-align: center;
}

.add-game__eyebrow {
  @include ui-label;
  color: $color-accent;
  letter-spacing: 0.2em;
}

.add-game__title {
  margin: 0;
  color: $color-text;
  font-family: $font-family-ornament;
  font-size: $font-size-3xl;
  font-weight: normal;
}

.add-game__note {
  color: $color-text-muted;
  font-size: $font-size-sm;
}

.add-game-enter-active,
.add-game-leave-active {
  transition: opacity 180ms ease;

  .add-game__panel { transition: transform 220ms ease; }
}

.add-game-enter-from,
.add-game-leave-to {
  opacity: 0;

  .add-game__panel { transform: translateY(12px) scale(0.985); }
}

@media (prefers-reduced-motion: reduce) {
  .add-game-enter-active .add-game__panel,
  .add-game-leave-active .add-game__panel { transition: none; }
}

@media (max-width: $breakpoint-md) {
  .add-game {
    padding: 0;
    place-items: stretch;
  }

  .add-game__panel {
    width: 100%;
    min-height: 100vh;
    max-height: 100vh;
  }

  .add-game__scroll { padding: 0 $spacing-2 0 $spacing-4; }
}
</style>
