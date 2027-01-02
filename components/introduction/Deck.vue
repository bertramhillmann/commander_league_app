<template>
  <IntroductionChapter
    eyebrow="Deckbau"
    title="Aus deinem Display wird ein Deck"
    lead="Der digitale Kartenpool ist unsere Single Source of Truth. Keine Karten, die die App nicht kennt: ein langsam wachsenden Cardpool - typische Commander-Staples und Powerhouses sind extrem rare."
  >
    <IntroductionClip name="deck" label="Ein Commander-Deck in der Liga-App bauen" ratio="0.8" :active="active" />
    <template #notes>
      <ul>
        <li><strong>Bau dein Deck direkt.</strong> Wie bei Archidekt oder Moxfield. Nur besser ;)</li>
        <li><strong>Legality-Check.</strong> Die App prüft Kartenzahl, Farbidentität und Pool, Game Changer, erlaubte Kombos usw.</li>
      </ul>
    </template>
  </IntroductionChapter>
</template>

<script setup lang="ts">
defineProps<{ active?: boolean, starter?: unknown }>()
defineEmits<{ next: [], starter: [value: unknown] }>()
</script>
