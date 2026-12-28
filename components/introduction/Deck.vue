<template>
  <IntroductionChapter eyebrow="Deckbau" title="Aus deinem Pool wird ein Deck" lead="100 Karten, ein Commander und nur, was in deinem Pool liegt.">
    <IntroductionClip name="deck" label="Ein Commander-Deck in der Liga-App bauen" ratio="0.8" :active="active" />
    <template #notes>
      <ul>
        <li><strong>Scannen statt tippen.</strong> Die Handykamera erkennt deine gezogenen Karten.</li>
        <li><strong>Mitgedacht.</strong> Die App prüft Kartenzahl, Farbidentität und Pool.</li>
      </ul>
    </template>
  </IntroductionChapter>
</template>

<script setup lang="ts">
defineProps<{ active?: boolean, starter?: unknown }>()
defineEmits<{ next: [], starter: [value: unknown] }>()
</script>
