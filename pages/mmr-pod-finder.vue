<template>
  <div class="page page--play">
    <UIOrnateHeading
      tag="h1"
      eyebrow="Season 2027"
      title="Play"
      subtitle="Pick a pod and choose saved cardpool decks. When everyone is present and ready, open a live Commander table."
    />

    <GamesGameMatchMaking allow-create :show-header="false" />
  </div>
</template>

<script setup lang="ts">
definePageMeta({ alias: '/play' })
</script>
