<template>
  <IntroductionChapter
    eyebrow="Online spielen"
    title="Das Battlefield im Browser"
    lead="Kein Zettel, nichts Nachtragen: Wer killt wen? Wer zieht wieviele Karten? Die App schreibt alles mit!"
  >
    <IntroductionClip name="table" label="Eine Commander-Partie am Online-Tisch" ratio="0.8" :active="active" />
    <template #notes>
      <ul>
        <li><strong>Vom Pool aufs Battlefield.</strong> Alle deine Decks ohne Imports direkt im Online-Tables verwenden.</li>
        <li><strong>Kein Cheaten.</strong> Mulligans, Draws, Discards - was geht wohin? Alles im Log ersichtlich!</li>
        <li><strong>Lieber Pappe in der Hand?</strong> Dann trefft euch am Küchentisch: Paper-Partien zählen genauso.</li>
      </ul>
    </template>
  </IntroductionChapter>
</template>

<script setup lang="ts">
defineProps<{ active?: boolean, starter?: unknown }>()
defineEmits<{ next: [], starter: [value: unknown] }>()
</script>
