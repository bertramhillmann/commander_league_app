<template>
  <UITopMenu />

  <div class="page page--admin-settings">
    <div class="settings-shell">
      <AdminNav />
      <header class="settings-hero">
        <div>
          <p class="settings-hero__eyebrow">Admin Controls</p>
          <h1 class="settings-hero__title">Discord</h1>
          <p class="settings-hero__subtitle">The official Discord server of the league.</p>
        </div>

        <div class="settings-hero__actions">
          <button type="submit" form="discord-form" class="btn btn--primary" :disabled="saving || !loaded || invalid">
            {{ saving ? 'Saving...' : 'Save Discord' }}
          </button>
        </div>
      </header>

      <p v-if="successMessage" class="form-msg form-msg--success" role="status">{{ successMessage }}</p>
      <p v-if="errorMessage" class="form-msg form-msg--error" role="alert">{{ errorMessage }}</p>

      <form v-if="loaded" id="discord-form" class="settings-card" novalidate @submit.prevent="save">
        <div class="settings-card__header">
          <h2 class="settings-card__title">Server Link</h2>
          <p class="settings-card__subtitle">
            Use an invite that never expires: Discord's own default runs out after a few days. Leave the field empty to remove the link.
          </p>
        </div>

        <label class="form-field discord-link">
          <span class="form-label">Official Link</span>
          <input
            v-model="link"
            type="url"
            inputmode="url"
            autocomplete="off"
            spellcheck="false"
            class="form-input"
            placeholder="https://discord.gg/abc123"
            :maxlength="MAX_DISCORD_URL_LENGTH"
            :aria-invalid="invalid"
            aria-describedby="discord-link-help"
          />
          <span id="discord-link-help" class="form-help" :class="{ 'form-help--error': invalid }">
            {{ invalid ? 'This is no link to a Discord server.' : 'An invite (discord.gg/…) or a link to a channel (discord.com/channels/…).' }}
          </span>
        </label>

        <p class="discord-saved">
          <template v-if="savedUrl">
            Saved link: <a :href="savedUrl" target="_blank" rel="noopener noreferrer">{{ savedUrl }}</a>
          </template>
          <template v-else>No link is saved.</template>
        </p>
      </form>
    </div>
  </div>
</template>

<script setup lang="ts">
import { MAX_DISCORD_URL_LENGTH, normalizeDiscordUrl, type DiscordSettings } from '~/utils/discord'

definePageMeta({ middleware: [] })

const { refreshSession, isAdmin } = useAuth()
await refreshSession()
if (!isAdmin.value) await navigateTo('/login')

const link = ref('')
const savedUrl = ref('')
const loaded = ref(false)
const saving = ref(false)
const successMessage = ref('')
const errorMessage = ref('')

const invalid = computed(() => Boolean(link.value.trim()) && !normalizeDiscordUrl(link.value))

const { data, error: loadError } = await useFetch<DiscordSettings>('/api/discord', { key: 'admin-discord' })
if (data.value) applySettings(data.value)
else if (isAdmin.value) errorMessage.value = loadError.value?.data?.statusMessage ?? 'Failed to load the Discord link.'

function applySettings({ url }: DiscordSettings) {
  link.value = url
  savedUrl.value = url
  loaded.value = true
}

async function save() {
  if (saving.value || invalid.value) return
  saving.value = true
  successMessage.value = ''
  errorMessage.value = ''
  try {
    applySettings(await $fetch<DiscordSettings>('/api/admin/discord', { method: 'PUT', body: { url: link.value } }))
    successMessage.value = savedUrl.value ? 'Discord link saved.' : 'Discord link removed.'
  } catch (error: any) {
    errorMessage.value = error?.data?.statusMessage ?? 'Failed to save the Discord link.'
  } finally {
    saving.value = false
  }
}
</script>

<style lang="scss" scoped src="~/assets/styles/admin-settings.scss" />

<style lang="scss" scoped>
.discord-link {
  max-width: 560px;
}

.discord-saved {
  margin: $spacing-4 0 0;
  color: $color-text-muted;
  font-size: $font-size-sm;
  overflow-wrap: anywhere;

  a { color: $color-accent; }
}
</style>
