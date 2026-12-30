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
    <div class="actions">
      <button v-if="info.action" type="button" class="btn btn--primary" :disabled="busy" @click="act(info.action)">
        {{ info.action === 'both' ? 'Connect Discord & Join Server' : info.action === 'join' ? 'Join Server' : 'Connect Discord' }}
      </button>
      <button type="button" :disabled="busy" @click="refresh">Refresh status</button>
      <button v-if="info.username" type="button" :disabled="busy" @click="act('disconnect')">Disconnect</button>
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

<style scoped>
#discord { scroll-margin-top: 6rem; }
.actions { display: flex; flex-wrap: wrap; align-items: center; gap: .75rem; }
button { color: #e9c57b; padding: .6rem; cursor: pointer; }
button:disabled { opacity: .6; }
</style>
