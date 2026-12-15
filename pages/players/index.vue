<template>
  <div class="page page--players">
    <UIOrnateHeading
      tag="h1"
      eyebrow="Season 2027"
      title="Players"
      :subtitle="`${standings.length} players on the ledger, ranked by Player Rating.`"
    />

    <PlayersPlayerRoster carousel />
  </div>
</template>

<script setup lang="ts">
const { standings } = useLeagueState()
</script>
