<template>
  <!-- The app's confirm question (useConfirmDialog): the standard modal (AdminDialog). -->
  <AdminDialog
    id="confirm-dialog"
    :open="Boolean(question)"
    :eyebrow="current?.eyebrow ?? 'Please confirm'"
    :title="current?.title ?? ''"
    :layer="10100"
    @close="answer(false)"
  >
    <p v-if="current?.message" class="admin-dialog__note">{{ current.message }}</p>
    <p v-if="current?.notice" class="admin-dialog__notice" role="note">{{ current.notice }}</p>
    <label v-if="current?.checkbox" class="confirm-dialog__check">
      <input v-model="checked" type="checkbox" />
      {{ current.checkbox }}
    </label>
    <template #actions>
      <button type="button" class="admin-dialog__btn" @click="answer(false)">
        {{ current?.cancelLabel ?? 'Cancel' }}
      </button>
      <button
        ref="confirmButton"
        type="button"
        class="admin-dialog__btn"
        :class="current?.danger ? 'admin-dialog__btn--danger' : 'admin-dialog__btn--primary'"
        @click="answer(true)"
      >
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
const checked = ref(false)

watch(question, async (next) => {
  if (!next) return
  current.value = next
  checked.value = false
  // Focus inside the dialog: Enter confirms, Escape cancels.
  await nextTick()
  confirmButton.value?.focus()
})

function answer(confirmed: boolean) {
  question.value?.resolve(confirmed, checked.value)
}
</script>

<style lang="scss" scoped>
.confirm-dialog__check {
  display: inline-flex;
  align-items: center;
  gap: $spacing-2;
  margin-top: $spacing-1;
  color: $color-text-muted;
  font-size: $font-size-sm;
  cursor: pointer;

  input {
    accent-color: $color-accent;
    cursor: pointer;
  }
}
</style>
