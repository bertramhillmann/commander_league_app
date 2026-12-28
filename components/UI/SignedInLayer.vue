<template>
  <!-- What floats over the pages for a signed-in player. app.vue loads it as a chunk of its own,
       so visitors of the public pages (introduction, rules, login) never download it. -->
  <UINotifications />
  <TradesTradeDialog />
  <ClientOnly>
    <!-- Card scanner (user menu, dashboard, cardpool) and its "where do these cards come from?" question. -->
    <ScannerImportHost />
    <TradesPaperTradeHost />
    <CardsCardSourcePrompt />
    <!-- Desktop: every player and who is online, at the right edge. -->
    <UIPlayersWidget v-if="playersWidget" />
    <!-- Chats with other players. The play table shows its own, to keep it under its popups. -->
    <UIChatWindow v-if="chat && !atTable" />
    <!-- The Play lobby stays connected on every page so invitations arrive anywhere.
         A table runs its own connection, so the lobby steps aside there. -->
    <GamesPlayLobby v-if="!starterLocked && !atTable" />
  </ClientOnly>
</template>

<script setup lang="ts">
defineProps<{ playersWidget: boolean, chat: boolean }>()

const route = useRoute()
const { locked: starterLocked } = useStarterStatus()
const atTable = computed(() => route.path.startsWith('/play/table/'))
</script>
