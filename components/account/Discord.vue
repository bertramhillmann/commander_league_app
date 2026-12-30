<template>
  <div id="discord">
  <AccountPanel id="account-discord" title="Discord" eyebrow="League server">
    <template #intro>
      <span v-if="info.username">Verified as {{ info.username }}. </span>
      <span v-if="busy">Checking Discord…</span>
      <span v-else-if="info.action === 'both' || info.action === 'join'">Approval joins {{ info.guild }} if you're not already there.</span>
      <span v-else-if="info.action === 'link'">Verify your identity only. Joining is currently unavailable.</span>
      <span v-else-if="info.state === 'connected'">Connected to {{ info.guild }}. {{ info.sync }}</span>
      <span v-else-if="info.state === 'screening'">Complete server screening in Discord to finish setup.</span>
      <span v-else-if="info.state === 'absent'">You’re outside the server. Joining is currently unavailable.</span>
      <span v-else-if="info.state === 'unlinked'">Discord sign-in isn’t configured. Ask a league admin to check the OAuth settings.</span>
      <span v-else-if="info.state === 'unknown'">Couldn’t verify Discord server membership. Try again shortly.</span>
      <span v-else-if="info.state === 'unavailable'">The league server couldn’t check your Discord account. Ask a league admin to check the server logs.</span>
      <span v-else>Couldn’t load Discord status. Check your connection and sign in again.</span>
    </template>
    <p v-if="info.inactive">League participation is inactive. You can still watch as a spectator.</p>
    <p v-if="error" role="alert">{{ error }}</p>
    <div class="account-actions">
      <button v-if="info.action" type="button" class="account-button account-button--primary" :disabled="busy" @click="act(info.action)">
        {{ info.action === 'both' ? 'Connect Discord & Join Server' : info.action === 'join' ? 'Join Server' : 'Connect Discord' }}
      </button>
      <button type="button" class="account-button account-button--info" :disabled="busy" @click="refresh">Refresh status</button>
      <button v-if="info.username" type="button" class="account-button account-button--danger" :disabled="busy" @click="act('disconnect')">Disconnect</button>
    </div>
    <small v-if="info.username">Disconnect removes your link and managed League Member role. You stay on the server.</small>
  </AccountPanel>
  </div>
</template>

<script setup lang="ts">
const info = ref<{ username?: string, action?: string | null, state?: string, guild?: string, inactive?: boolean, sync?: string }>({})
const busy = ref(true)
const error = ref(useRoute().query.discord === 'failed' ? 'Discord approval did not finish. Check your status before trying again.' : '')
async function refresh() {
  busy.value = true
  info.value = await $fetch('/api/discord/status').catch(() => ({}))
  busy.value = false
}
async function act(action: string) {
  if (action === 'disconnect' && !confirm('Disconnect Discord and remove your League Member role?')) return
  busy.value = true
  error.value = ''
  try {
    const result = await $fetch<{ url?: string }>('/api/discord/action', { method: 'POST', headers: { 'X-Discord-Action': 'account' }, body: { action } })
    if (result.url) return location.assign(result.url)
    await refresh()
  } catch {
    error.value = 'Action unavailable. Finish any active voice game, then refresh and try again in your signed-in browser.'
    busy.value = false
  }
}
onMounted(refresh)
</script>

<style lang="scss" scoped>
@use './account-form.scss';

#discord { scroll-margin-top: 6rem; }

// Discord's blurple in place of the panel's gold.
$discord: #5865f2;
$discord-light: #949cf7;

#discord .account-panel {
  border-color: rgba($discord, 0.45);
  background:
    radial-gradient(120% 60% at 50% 0%, rgba($discord, 0.22), transparent 65%),
    linear-gradient(180deg, #14152a, #09091a);
  box-shadow:
    0 1.2rem 3rem rgba(0, 0, 0, 0.55),
    inset 0 0 0 3px rgba(9, 9, 26, 0.9),
    inset 0 0 0 4px rgba($discord, 0.2);

  :deep(.account-panel__corner) { border-color: rgba($discord-light, 0.8); }
  :deep(.account-panel__eyebrow) { color: $discord-light; }
  :deep(.account-panel__title) { color: #fff; }
  :deep(.account-panel__intro) { color: #b5bac1; }

  .account-button--primary {
    border-color: $discord;
    background: $discord;
    color: #fff;

    &:hover:not(:disabled),
    &:focus-visible { border-color: #4752c4; background: #4752c4; color: #fff; }
  }

  .account-button--info {
    border-color: rgba($discord, 0.7);
    color: $discord-light;

    &:hover:not(:disabled),
    &:focus-visible { border-color: $discord; background: rgba($discord, 0.2); color: #fff; }
  }
}
</style>
