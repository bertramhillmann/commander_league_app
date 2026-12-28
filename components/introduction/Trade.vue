<template>
  <IntroductionChapter eyebrow="Tauschen" title="Was dir fehlt, hat jemand anderes" lead="Stöbere in den Pools der anderen, frag Karten an und biete eigene dafür.">
    <IntroductionClip name="trade" label="Karten mit einem anderen Ligamitglied tauschen" ratio="0.8" :active="active" />
    <template #notes>
      <ul>
        <li><strong>Beide sagen Ja.</strong> Erst dann wechseln die Karten den Pool.</li>
        <li><strong>Oder mit L‑Punkten.</strong> Leg <IconsLPointIcon :size="13" />L‑Punkte auf deine Seite, statt Karten oder obendrauf.</li>
        <li><strong>Auch am echten Tisch.</strong> Karten scannen, Person wählen, fertig.</li>
      </ul>
    </template>
  </IntroductionChapter>
</template>

<script setup lang="ts">
defineProps<{ active?: boolean, starter?: unknown }>()
defineEmits<{ next: [], starter: [value: unknown] }>()
</script>
