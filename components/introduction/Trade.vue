<template>
  <IntroductionChapter
    layout="flip"
    eyebrow="Tauschen"
    title="Traden im Old-School Sammelkarten-Style"
    lead="Getauscht wird digital, aber es fühlt sich an wie früher auf dem Schulhof: Jeder Pool wächst nur langsam, jede gute Karte ist begehrt. Die eine, die dir fehlt, liegt bei jemand anderem, und der will was dafür."
  >
    <IntroductionClip name="trade" label="Karten mit einem anderen Ligamitglied tauschen" ratio="0.8" :active="active" />
    <template #notes>
      <ul>
        <li><strong>Hand drauf.</strong> Zeigen, feilschen, nachlegen. Erst wenn beide einschlagen, wechseln die Karten den Besitzer.</li>
        <li><strong>Wer hat sie?</strong> Ein Klick auf eine Karte zeigt, in wessen Pool sie liegt, wie das Blättern in fremden Sammelordnern.</li>
        <li><strong>Traden auch in Paper.</strong> Scannt eure Karten und aktualisiert Paper-Trades direkt in der App.</li>
      </ul>
    </template>
  </IntroductionChapter>
</template>

<script setup lang="ts">
defineProps<{ active?: boolean, starter?: unknown }>()
defineEmits<{ next: [], starter: [value: unknown] }>()
</script>
