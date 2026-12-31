<template>
  <div class="page page--account">
    <UIOrnateHeading tag="h1" eyebrow="Season 2027" title="My Account" :subtitle="`Signed in as ${shownName}`" />

    <div class="account">
      <div v-if="mustChangePassword" class="account__notice" role="alert">
        <span class="account__notice-mark" aria-hidden="true">!</span>
        <div>
          <p class="account__notice-title">Choose a new password</p>
          <p>
            An admin reset your password. Replace the temporary one below before you continue —
            the rest of the league opens again once it is changed.
          </p>
        </div>
      </div>

      <p v-if="error" class="account__note account__note--error">Could not load your account. Reload the page to try again.</p>

      <template v-else-if="account">
        <AccountPanel id="account-name" eyebrow="Identity" title="Your name">
          <template #intro>Pick how your name and picture appear to other players across the league.</template>
          <AccountPlayerIconPicker :login-name="account.user" />
          <AccountDisplayNameForm :login-name="account.user" :display-name="account.displayName" @saved="onDisplayNameSaved" />
        </AccountPanel>

        <AccountPanel id="account-password" eyebrow="Security" title="Password">
          <template #intro>
            <template v-if="account.passwordChangedAt">Last changed {{ formatDate(account.passwordChangedAt) }}.</template>
            <template v-else>You have not set your own password yet.</template>
          </template>
          <AccountPasswordForm :login-name="account.user" :must-change="mustChangePassword" @changed="onPasswordChanged" />
          <p v-if="account.hasSharedPassword" class="account__note">
            The password the league organiser gave you may keep working alongside your own. That is intended.
          </p>
        </AccountPanel>

        <AccountDiscord />

        <AccountPanel v-if="push" id="account-push" eyebrow="Missives" title="Push notifications">
          <template #intro>Choose what also reaches your phone. In the app you see all of them either way.</template>
          <AccountPushForm :configured="push.configured" :preferences="push.preferences" />
        </AccountPanel>

        <AccountPanel id="account-camera" eyebrow="This device" title="Camera" :danger="cameraMissing">
          <template #intro>The card scanner reads your cards with this device's camera. The permission is kept per device and browser.</template>
          <div class="account__camera" :class="{ 'account__camera--granted': cameraAccess === 'granted', 'account__camera--missing': cameraMissing }">
            <svg class="account__camera-icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M4 8.5h3l1.6-2.5h6.8L17 8.5h3v10H4z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" />
              <circle cx="12" cy="13.2" r="3.4" fill="none" stroke="currentColor" stroke-width="1.5" />
            </svg>
            <span class="account__camera-text">
              <strong>{{ cameraRequesting ? 'Asking for camera…' : cameraLabel }}</strong>
              <small>{{ cameraHint }}</small>
            </span>
            <button
              v-if="cameraAccess === 'granted'"
              type="button"
              class="account__button"
              @click="openCardImport()"
            >
              Import cards
            </button>
            <button
              v-else
              type="button"
              class="account__button"
              :disabled="cameraRequesting || cameraAccess === 'unsupported'"
              @click="requestCameraAccess"
            >
              {{ cameraAccess === 'denied' ? 'Ask again' : 'Allow camera' }}
            </button>
          </div>
        </AccountPanel>
      </template>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { PushPreferences } from '~/utils/missives'

type Account = {
  user: string
  displayName: string
  hasDatabasePassword: boolean
  hasSharedPassword: boolean
  mustChangePassword: boolean
  passwordChangedAt: string | null
}

useHead({ title: 'My Account' })

const { user, displayName: authDisplayName, mustChangePassword } = useAuth()
const { setDisplayName } = usePlayerNames()

const { data: account, error, refresh } = await useFetch<Account>('/api/account', { key: 'account' })
const { data: push } = await useFetch<{ configured: boolean, preferences: PushPreferences }>('/api/account/push', { key: 'account-push' })

const {
  access: cameraAccess,
  requesting: cameraRequesting,
  label: cameraLabel,
  hint: cameraHint,
  refresh: refreshCameraAccess,
  requestAccess: requestCameraAccess,
} = useCameraAccess()
const { openCardImport } = useCardImport()
onMounted(() => void refreshCameraAccess())
// Not while 'unknown': the panel would flash red before the permission is read.
const cameraMissing = computed(() => cameraAccess.value !== 'granted' && cameraAccess.value !== 'unknown')

const shownName = computed(() => authDisplayName.value ?? user.value ?? '')

function onDisplayNameSaved(value: string) {
  if (!user.value) return
  setDisplayName(user.value, value)
  authDisplayName.value = value || user.value
  if (account.value) account.value = { ...account.value, displayName: value }
}

async function onPasswordChanged() {
  mustChangePassword.value = false
  await refresh()
}

function formatDate(value: string) {
  return new Date(value).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })
}
</script>

<style lang="scss" scoped>
.account {
  display: flex;
  flex-direction: column;
  gap: $spacing-6;
  width: min(100%, 44rem);
  margin: 0 auto $spacing-12;
}

.account__notice {
  display: flex;
  gap: $spacing-3;
  padding: $spacing-4;
  border: 1px solid rgba($color-warning, 0.6);
  border-left-width: 3px;
  background: rgba($color-warning, 0.1);
  color: $color-text;
  font-size: $font-size-sm;
}

.account__notice-mark {
  display: inline-grid;
  flex-shrink: 0;
  place-items: center;
  width: 22px;
  height: 22px;
  border-radius: $border-radius-full;
  background: $color-warning;
  color: $color-text-inverse;
  font-weight: $font-weight-bold;
}

.account__notice-title {
  margin-bottom: 2px;
  color: $color-warning;
  @include ui-label(0.74rem);
}

.account__camera {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: $spacing-3;

  &--granted .account__camera-icon {
    color: $color-accent;
  }

  &--missing {
    .account__camera-icon,
    .account__camera-text strong {
      color: #e06a5c;
    }

    .account__button {
      border-color: $color-danger;
      background: rgba($color-danger, 0.12);
      color: #e06a5c;

      &:hover:not(:disabled),
      &:focus-visible {
        background: $color-danger;
        color: $color-text;
      }
    }
  }
}

.account__camera-icon {
  flex-shrink: 0;
  width: 28px;
  height: 28px;
  color: $color-text-muted;
}

.account__camera-text {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 2px;
  min-width: 12rem;

  strong {
    @include ui-label(0.74rem);
  }

  small {
    color: $color-text-muted;
    font-size: $font-size-xs;
  }
}

.account__button {
  padding: 8px 16px;
  border: 1px solid $color-accent;
  background: rgba($color-accent, 0.08);
  color: $color-accent;
  font-family: $font-family-ui;
  font-size: $font-size-sm;
  font-weight: $font-weight-semibold;
  cursor: pointer;

  &:hover:not(:disabled),
  &:focus-visible {
    background: $color-accent;
    color: $color-text-inverse;
  }

  &:disabled {
    cursor: default;
    opacity: 0.5;
  }
}

.account__note {
  color: $color-text-muted;
  font-size: $font-size-xs;

  &--error {
    color: #e06a5c;
    font-size: $font-size-sm;
    text-align: center;
  }
}
</style>
