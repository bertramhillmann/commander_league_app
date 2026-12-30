<template>
  <span v-if="voice.url" class="voice-links">
    <a v-if="appUrl" class="voice voice--live" :href="appUrl">{{ seated ? 'Join voice' : 'Listen on Discord' }} ↗</a>
    <a v-else class="voice voice--live" :href="voice.url" target="_blank" rel="noopener noreferrer">{{ seated ? 'Join voice' : 'Listen on Discord' }} ↗</a>
    <a v-if="appUrl" class="voice voice--web" :href="voice.url" target="_blank" rel="noopener noreferrer">in browser</a>
  </span>
  <a v-else-if="voice.account" class="voice" href="/account#discord" target="_blank" rel="noopener">Set up Discord ↗</a>
  <span v-else-if="voice.pending !== undefined" class="voice">{{ voice.pending ? 'Preparing voice…' : 'Voice unavailable' }}</span>
</template>

<script setup lang="ts">
const props = defineProps<{ table: string, seated: boolean }>()
const voice = ref<{ url?: string, account?: boolean, pending?: boolean }>({})
// Phones hand discord.com links to the installed app. Desktop browsers keep them,
// so the button opens the desktop app directly. Set after mount to match SSR.
const desktop = ref(false)
const appUrl = computed(() => desktop.value && voice.value.url?.startsWith('https://discord.com/channels/')
  ? voice.value.url.replace('https://discord.com/', 'discord://-/') : '')
let timer: ReturnType<typeof setTimeout>
let stopped = false
async function refreshVoice() {
  const table = props.table
  const result = await $fetch('/api/discord/voice', { query: { table } }).catch(() => ({}))
  if (table === props.table) voice.value = result
  if (!stopped) timer = setTimeout(refreshVoice, 12000)
}
watch(() => props.table, () => { voice.value = {} })
onMounted(() => {
  const ipad = /Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1
  desktop.value = !ipad && !/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)
  refreshVoice()
})
onBeforeUnmount(() => { stopped = true; clearTimeout(timer) })
</script>

<style scoped>
.voice { color: #e9c57b; font-size: .85rem; line-height: 1.3; display: inline-block; padding: .35rem; }
.voice-links { display: inline-flex; flex-wrap: wrap; align-items: center; gap: .25rem .5rem; }
/* The browser fallback sits before the button, so the button itself ends the row. */
a.voice--web { font-size: .75rem; opacity: .8; order: -1; }
a.voice:hover, a.voice:focus-visible { text-decoration: underline; }

/* An open voice channel calls out in Discord's own blurple and breathes until it is used. */
a.voice--live {
  color: #fff;
  background: #5865f2;
  border: 1px solid #7983f5;
  border-radius: 999px;
  /* The table bar's 26px, so the pill lines up with the controls beside it. */
  display: inline-flex;
  align-items: center;
  box-sizing: border-box;
  height: 26px;
  padding: 0 .85rem;
  font-size: .8rem;
  line-height: 1;
  font-weight: 600;
  text-decoration: none;
  white-space: nowrap;
  box-shadow: 0 0 0 0 rgba(88, 101, 242, .65);
  animation: voice-call 2s ease-out infinite;
  transition: background-color .15s ease;
}
a.voice--live:hover, a.voice--live:focus-visible {
  background: #4752c4;
  color: #fff;
  text-decoration: none;
}
a.voice--live:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
@keyframes voice-call {
  0% { box-shadow: 0 0 0 0 rgba(88, 101, 242, .65); }
  70% { box-shadow: 0 0 0 .55rem rgba(88, 101, 242, 0); }
  100% { box-shadow: 0 0 0 0 rgba(88, 101, 242, 0); }
}
@media (prefers-reduced-motion: reduce) {
  a.voice--live { animation: none; box-shadow: 0 0 .5rem rgba(88, 101, 242, .6); transition: none; }
}
</style>
