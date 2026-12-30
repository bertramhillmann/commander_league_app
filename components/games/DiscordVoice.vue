<template>
  <a v-if="voice.url" class="voice" :href="voice.url" target="_blank" rel="noopener noreferrer">{{ seated ? 'Join voice' : 'Listen on Discord' }} ↗</a>
  <a v-else-if="voice.account" class="voice" href="/account#discord" target="_blank" rel="noopener">Set up Discord ↗</a>
  <span v-else-if="voice.pending !== undefined" class="voice">{{ voice.pending ? 'Preparing voice…' : 'Voice unavailable' }}</span>
</template>

<script setup lang="ts">
const props = defineProps<{ table: string, seated: boolean }>()
const voice = ref<{ url?: string, account?: boolean, pending?: boolean }>({})
let timer: ReturnType<typeof setTimeout>
let stopped = false
async function refreshVoice() {
  const table = props.table
  const result = await $fetch('/api/discord/voice', { query: { table } }).catch(() => ({}))
  if (table === props.table) voice.value = result
  if (!stopped) timer = setTimeout(refreshVoice, 12000)
}
watch(() => props.table, () => { voice.value = {} })
onMounted(refreshVoice)
onBeforeUnmount(() => { stopped = true; clearTimeout(timer) })
</script>

<style scoped>
.voice { color: #e9c57b; font-size: .85rem; line-height: 1.3; display: inline-block; padding: .35rem; }
a.voice:hover, a.voice:focus-visible { text-decoration: underline; }
</style>
