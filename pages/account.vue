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
          <template #intro>Pick how your name appears to other players across the league.</template>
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
      </template>
    </div>
  </div>
</template>

<script setup lang="ts">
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
