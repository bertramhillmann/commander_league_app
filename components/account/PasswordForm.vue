<template>
  <form class="account-form" novalidate @submit.prevent="save">
    <!-- Lets password managers attach the new password to the right account. -->
    <input type="text" class="account-form__username" :value="loginName" autocomplete="username" readonly tabindex="-1" aria-hidden="true" />

    <div class="account-field">
      <label class="account-field__label" for="account-current-password">
        {{ mustChange ? 'Temporary password' : 'Current password' }}
      </label>
      <input id="account-current-password" v-model="current" type="password" class="account-field__input" autocomplete="current-password" />
    </div>

    <div class="account-field">
      <label class="account-field__label" for="account-new-password">New password</label>
      <input
        id="account-new-password"
        v-model="next"
        type="password"
        class="account-field__input"
        :class="{ 'account-field__input--invalid': nextProblem }"
        autocomplete="new-password"
        :aria-invalid="Boolean(nextProblem)"
        aria-describedby="account-new-password-hint"
      />
      <span v-if="nextProblem" class="account-field__error" role="alert">{{ nextProblem }}</span>
      <span id="account-new-password-hint" class="account-field__hint">
        At least {{ PASSWORD_MIN_LENGTH }} characters. A few words you will remember work well.
      </span>
    </div>

    <div class="account-field">
      <label class="account-field__label" for="account-repeat-password">Repeat new password</label>
      <input
        id="account-repeat-password"
        v-model="repeat"
        type="password"
        class="account-field__input"
        :class="{ 'account-field__input--invalid': repeatProblem }"
        autocomplete="new-password"
        :aria-invalid="Boolean(repeatProblem)"
      />
      <span v-if="repeatProblem" class="account-field__error" role="alert">{{ repeatProblem }}</span>
    </div>

    <div class="account-actions">
      <button type="submit" class="account-button account-button--primary" :disabled="saving || !canSave">
        {{ saving ? 'Changing…' : 'Change password' }}
      </button>
      <p v-if="status" class="account-status" :class="`account-status--${status.tone}`" role="status">{{ status.text }}</p>
    </div>
  </form>
</template>

<script setup lang="ts">
// Same limits as server/utils/passwords.ts, which has the final say.
const PASSWORD_MIN_LENGTH = 8
const PASSWORD_MAX_LENGTH = 200

defineProps<{ loginName: string, mustChange: boolean }>()
const emit = defineEmits<{ changed: [] }>()

const current = ref('')
const next = ref('')
const repeat = ref('')
const saving = ref(false)
const status = ref<{ tone: 'ok' | 'error', text: string } | null>(null)

const nextProblem = computed(() => {
  if (!next.value) return null
  if (next.value.length < PASSWORD_MIN_LENGTH) return `Use at least ${PASSWORD_MIN_LENGTH} characters.`
  if (next.value.length > PASSWORD_MAX_LENGTH) return `Use at most ${PASSWORD_MAX_LENGTH} characters.`
  return null
})
const repeatProblem = computed(() => (repeat.value && repeat.value !== next.value ? 'The passwords do not match.' : null))
const canSave = computed(() => Boolean(current.value && next.value && repeat.value && !nextProblem.value && !repeatProblem.value))

watch([current, next, repeat], () => {
  if (status.value?.tone === 'error') status.value = null
})

async function save() {
  if (!canSave.value) return
  saving.value = true
  status.value = null
  try {
    await $fetch('/api/account/password', {
      method: 'POST',
      body: { currentPassword: current.value, newPassword: next.value, repeatPassword: repeat.value },
    })
    current.value = next.value = repeat.value = ''
    status.value = { tone: 'ok', text: 'Password changed. You were signed out everywhere else.' }
    emit('changed')
  } catch (error: any) {
    status.value = { tone: 'error', text: error?.data?.statusMessage ?? 'Could not change your password. Try again.' }
  } finally {
    saving.value = false
  }
}
</script>

<style lang="scss" scoped>
@use './account-form.scss';

.account-form__username {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  opacity: 0;
  pointer-events: none;
}
</style>
