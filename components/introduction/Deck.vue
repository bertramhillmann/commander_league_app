<template>
  <IntroductionChapter
    eyebrow="Deckbau"
    title="Aus deinem Display wird ein Deck"
    lead="Dein digitaler Kartenpool ist die einzige Quelle der Wahrheit. Karten kommen nur auf den vorgesehenen Wegen hinein: So bleibt dein Pool das ganze Jahr über begrenzt, und typische Commander-Staples und Powerhouses bleiben draußen."
  >
    <IntroductionClip name="deck" label="Ein Commander-Deck in der Liga-App bauen" ratio="0.8" :active="active" />
    <template #notes>
      <ul>
        <li><strong>Nur was im Pool liegt.</strong> Der Deckbuilder kennt deine Karten und sonst keine.</li>
        <li><strong>Mitgedacht.</strong> Die App prüft Kartenzahl, Farbidentität und Pool, Game Changer, erlaubte Kombos usw.</li>
      </ul>
    </template>
  </IntroductionChapter>
</template>

<script setup lang="ts">
defineProps<{ active?: boolean, starter?: unknown }>()
defineEmits<{ next: [], starter: [value: unknown] }>()
</script>
