<template>
  <UITopMenu />
  <div class="page page--create-game">

    <div class="page-inner">
      <AdminNav class="create-game-admin-nav" />
      <h1 class="page-title">Create Game</h1>
      <GamesGameEntryForm success-message="Game saved successfully!" @saved="refreshLeagueState" />
    </div>
  </div>
</template>

<script setup lang="ts">
definePageMeta({
  // Before anything renders, so the page also opens for an admin who reloads it or follows a link.
  middleware: [async () => {
    const nuxtApp = useNuxtApp()
    const { ensureSession, isAdmin } = useAuth()
    await ensureSession()
    if (!isAdmin.value) return nuxtApp.runWithContext(() => navigateTo('/login'))
  }],
})

const { refresh: refreshLeagueState, init: initLeagueState } = useLeagueState()
await initLeagueState()
</script>

<style lang="scss" scoped>
.page--create-game {
  min-height: 100vh;
}

.page-inner {
  max-width: 1280px;
  margin: 0 auto;
  padding: $spacing-6 $spacing-6 $spacing-12;
}

.create-game-admin-nav {
  margin-bottom: $spacing-6;
}

.page-title {
  margin: 0 0 $spacing-6;
  font-size: $font-size-3xl;
  color: $color-accent;
  text-transform: uppercase;
  letter-spacing: 0.08em;
}
</style>
