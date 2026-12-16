<template>
  <div class="page page--players">
    <UIOrnateHeading
      tag="h1"
      eyebrow="Season 2027"
      title="Players"
      :subtitle="`${standings.length} players competing. Do you have what it takes to stop Franz this year?`"
    />

    <PlayersPlayerRoster carousel />
  </div>
</template>

<script setup lang="ts">
const { standings } = useLeagueState()
</script>
