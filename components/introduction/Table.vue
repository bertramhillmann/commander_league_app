<template>
  <IntroductionChapter eyebrow="Online spielen" title="Euer Tisch steht im Browser" lead="Einladen, Deck wählen, Karten ziehen. Ohne Installation.">
    <IntroductionClip name="table" label="Eine Commander-Partie am Online-Tisch" ratio="0.8" :active="active" />
    <template #notes>
      <ul>
        <li><strong>Alles da:</strong> Stack, Marken, Commander-Schaden, Würfel.</li>
        <li><strong>Das Ergebnis zählt sofort.</strong> Vor Ort mit Papierkarten geht natürlich auch.</li>
      </ul>
    </template>
  </IntroductionChapter>
</template>

<script setup lang="ts">
defineProps<{ active?: boolean, starter?: unknown }>()
defineEmits<{ next: [], starter: [value: unknown] }>()
</script>
