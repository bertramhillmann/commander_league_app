<template>
  <IntroductionChapter
    layout="flip"
    eyebrow="Tauschen"
    title="Traden im Old-School TCG-Style"
    lead="Trades werden digital getrackt, aber es fühlt sich an wie früher auf dem Schulhof: Jeder Pool wächst nur langsam, sogar Commons sind begehrt. Was dir fehlt, hat jemand anders!"
  >
    <IntroductionClip name="trade" label="Karten mit einem anderen Ligamitglied tauschen" ratio="0.8" :active="active" />
    <template #notes>
      <ul>
        <li><strong>Hand drauf.</strong> Zeigen, feilschen, nachlegen. Erst wenn beide einschlagen, wechseln die Karten den Besitzer.</li>
        <li><strong>Wantlist.</strong> Markier Karten, die dir gefallen und lass deine Kontrahenten wissen, was du brauchst.</li>
        <li><strong>Traden auch in Paper.</strong> Scannt eure Karten und aktualisiert Paper-Trades direkt in der App.</li>
      </ul>
    </template>
  </IntroductionChapter>
</template>

<script setup lang="ts">
defineProps<{ active?: boolean, starter?: unknown }>()
defineEmits<{ next: [], starter: [value: unknown] }>()
</script>
