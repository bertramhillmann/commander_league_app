<template>
  <form class="account-form" novalidate @submit.prevent="save">
    <div class="account-field">
      <label class="account-field__label" for="account-login-name">Login name</label>
      <input id="account-login-name" class="account-field__input" :value="loginName" readonly aria-describedby="account-login-name-hint" />
      <span id="account-login-name-hint" class="account-field__hint">
        You sign in with this name and it stays in links to your profile. It never changes.
      </span>
    </div>

    <div class="account-field">
      <label class="account-field__label" for="account-display-name">Display name</label>
      <input
        id="account-display-name"
        v-model="draft"
        class="account-field__input"
        :class="{ 'account-field__input--invalid': problem }"
        :maxlength="DISPLAY_NAME_MAX_LENGTH + 8"
        :placeholder="loginName"
        autocomplete="nickname"
        spellcheck="false"
        :aria-invalid="Boolean(problem)"
        aria-describedby="account-display-name-hint"
      />
      <span v-if="problem" class="account-field__error" role="alert">{{ problem }}</span>
      <span id="account-display-name-hint" class="account-field__hint">
        What other players see. {{ DISPLAY_NAME_MIN_LENGTH }}–{{ DISPLAY_NAME_MAX_LENGTH }} characters: letters, digits, spaces and - _ . '
        Leave it empty to show your login name.
      </span>
    </div>

    <div class="account-actions">
      <button type="submit" class="account-button account-button--primary" :disabled="saving || !changed || Boolean(problem)">
        {{ saving ? 'Saving…' : 'Save display name' }}
      </button>
      <p v-if="status" class="account-status" :class="`account-status--${status.tone}`" role="status">{{ status.text }}</p>
    </div>
  </form>
</template>

<script setup lang="ts">
import { DISPLAY_NAME_MAX_LENGTH, DISPLAY_NAME_MIN_LENGTH, displayNameProblem, normalizeDisplayName } from '~/utils/displayNames'

const props = defineProps<{ loginName: string, displayName: string }>()
const emit = defineEmits<{ saved: [displayName: string] }>()

const draft = ref(props.displayName)
const saved = ref(props.displayName)
const saving = ref(false)
const status = ref<{ tone: 'ok' | 'error', text: string } | null>(null)

watch(() => props.displayName, (value) => {
  draft.value = value
  saved.value = value
})

const problem = computed(() => displayNameProblem(draft.value))
const changed = computed(() => normalizeDisplayName(draft.value) !== saved.value)

watch(draft, () => { status.value = null })

async function save() {
  if (problem.value || !changed.value) return
  saving.value = true
  status.value = null
  try {
    const result = await $fetch<{ ok: boolean, displayName: string | null }>('/api/account/display-name', {
      method: 'PUT',
      body: { displayName: normalizeDisplayName(draft.value) },
    })
    saved.value = draft.value = result.displayName ?? ''
    status.value = { tone: 'ok', text: result.displayName ? 'Saved. Other players now see this name.' : 'Saved. Your login name is shown again.' }
    emit('saved', saved.value)
  } catch (error: any) {
    status.value = { tone: 'error', text: error?.data?.statusMessage ?? 'Could not save your display name. Try again.' }
  } finally {
    saving.value = false
  }
}
</script>

<style lang="scss" scoped>
@use './account-form.scss';
</style>
