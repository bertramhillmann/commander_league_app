<template>
  <!-- For now the dashboard is the player roster; the full standings, Looster
       table and league charts live on /statistics. -->
  <div class="page page--dashboard">
    <UIOrnateHeading
      tag="h1"
      eyebrow="Season 2027"
      title="Dashboard"
      :subtitle="`${standings.length} players on the ledger, ranked by Player Rating.`"
    />

    <PlayersPlayerRoster embers />
  </div>
</template>

<script setup lang="ts">
const { standings } = useLeagueState()
</script>
