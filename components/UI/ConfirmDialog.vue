<template>
  <!-- The app's confirm question (useConfirmDialog): the same look as the admin dialogs. -->
  <AdminDialog
    id="confirm-dialog"
    :open="Boolean(question)"
    :eyebrow="current?.eyebrow ?? 'Please confirm'"
    :title="current?.title ?? ''"
    :layer="10100"
    @close="answer(false)"
  >
    <p v-if="current?.message" class="admin-dialog__note">{{ current.message }}</p>
    <template #actions>
      <button type="button" class="confirm-btn confirm-btn--muted" @click="answer(false)">
        {{ current?.cancelLabel ?? 'Cancel' }}
      </button>
      <button ref="confirmButton" type="button" class="confirm-btn confirm-btn--primary" @click="answer(true)">
        {{ current?.confirmLabel ?? 'Confirm' }}
      </button>
    </template>
  </AdminDialog>
</template>

<script setup lang="ts">
const { question } = useConfirmDialog()

// Kept while the dialog fades out, so its text does not vanish mid-transition.
const current = ref(question.value)
const confirmButton = ref<HTMLButtonElement>()

watch(question, async (next) => {
  if (!next) return
  current.value = next
  // Focus inside the dialog: Enter confirms, Escape cancels.
  await nextTick()
  confirmButton.value?.focus()
})

function answer(confirmed: boolean) {
  question.value?.resolve(confirmed)
}
</script>

<style lang="scss" scoped>
.confirm-btn {
  appearance: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 8px 14px;
  border: 1px solid transparent;
  border-radius: $border-radius-md;
  font: inherit;
  font-size: $font-size-sm;
  font-weight: $font-weight-semibold;
  white-space: nowrap;
  cursor: pointer;

  &:focus-visible {
    outline: 2px solid rgba($color-accent, 0.7);
    outline-offset: 2px;
  }
}

.confirm-btn--muted {
  background: rgba($color-bg-elevated, 0.68);
  border-color: rgba($border-color, 0.75);
  color: $color-text-muted;
}

.confirm-btn--primary {
  background: $color-primary;
  border-color: rgba($color-primary-light, 0.4);
  color: $color-text;
}
</style>
