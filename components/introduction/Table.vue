<template>
  <IntroductionChapter
    eyebrow="Online spielen"
    title="Euer Tisch steht im Browser"
    lead="Kein Zettel, kein Nachtragen: Am Online-Tisch spielt jeder ein geprüftes Deck aus seinem Pool, und die App schreibt alles mit."
  >
    <IntroductionClip name="table" label="Eine Commander-Partie am Online-Tisch" ratio="0.8" :active="active" />
    <template #notes>
      <ul>
        <li><strong>Nur legale Decks.</strong> Auf den Tisch kommt, was im Pool liegt und die Prüfung besteht. Keine Proxys, keine Diskussion.</li>
        <li><strong>Zählt sofort.</strong> Platzierungen, Commander-MMR, Spielzeit und Statistiken landen direkt in der Liga.</li>
        <li><strong>Lieber Karten in der Hand?</strong> Dann trefft euch am Küchentisch: Paper-Partien zählen genauso.</li>
      </ul>
    </template>
  </IntroductionChapter>
</template>

<script setup lang="ts">
defineProps<{ active?: boolean, starter?: unknown }>()
defineEmits<{ next: [], starter: [value: unknown] }>()
</script>
