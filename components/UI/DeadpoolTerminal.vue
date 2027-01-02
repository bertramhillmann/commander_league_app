<template>
  <Teleport to="body">
    <Transition name="deadpool-terminal">
      <div v-if="deadpoolTerminal" class="dp-term" role="log" aria-live="polite" aria-label="Terminal">
        <header class="dp-term__bar">
          <span class="dp-term__dot dp-term__dot--red" />
          <span class="dp-term__dot dp-term__dot--yellow" />
          <span class="dp-term__dot dp-term__dot--green" />
          <span class="dp-term__title">deadpool@app: ~</span>
        </header>
        <pre class="dp-term__screen"><template v-for="(line, index) in shown" :key="index"><span :class="lineClass(index)">{{ line }}</span>
</template><span class="dp-term__cursor">▌</span></pre>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import { deadpoolTerminal } from '~/composables/unlocks/useDeadpool'
import { endDeadpool } from '~/composables/useChat'
import { TERMINAL_LINES } from '~/utils/deadpool'

/**
 * THE FOURTH WALL (utils/deadpool): Deadpool unlocks himself. Commands are typed key by key,
 * answers come at once; then his chat closes and the server is asked for the unlock.
 */
const TYPE_MS = 55
const ANSWER_PAUSE_MS = 700
const DONE_MS = 1400

const shown = ref<string[]>([])
let running = false

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))
const lineClass = (index: number) => {
  const line = TERMINAL_LINES[index] ?? ''
  if (line.startsWith('>')) return 'dp-term__command'
  return line.includes('DENIED') ? 'dp-term__denied' : 'dp-term__granted'
}

async function run() {
  if (running) return
  running = true
  shown.value = []
  await wait(500)
  for (const line of TERMINAL_LINES) {
    if (line.startsWith('>')) {
      shown.value = [...shown.value, '']
      for (const char of line) {
        shown.value = [...shown.value.slice(0, -1), shown.value.at(-1)! + char]
        await wait(TYPE_MS + Math.random() * 40)
      }
      await wait(ANSWER_PAUSE_MS)
    } else {
      shown.value = [...shown.value, line]
      await wait(ANSWER_PAUSE_MS)
    }
  }
  await wait(DONE_MS)
  endDeadpool()
  try {
    await $fetch('/api/unlocks/deadpool', { method: 'POST' })
  } catch {
    // He tried.
  }
  deadpoolTerminal.value = false
  running = false
}

watch(deadpoolTerminal, (open) => {
  if (open) void run()
}, { immediate: true })
</script>

<style scoped>
.dp-term {
  position: fixed;
  left: 50%;
  top: 50%;
  z-index: 2147482000;
  width: min(92vw, 26rem);
  transform: translate(-50%, -50%);
  overflow: hidden;
  border: 1px solid #3a3a3a;
  border-radius: 8px;
  background: #0c0c0c;
  box-shadow: 0 18px 50px rgb(0 0 0 / 60%);
  font-family: ui-monospace, 'Cascadia Mono', Consolas, 'Courier New', monospace;
}

.dp-term__bar {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 7px 10px;
  background: #1f1f1f;
}

.dp-term__dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
}

.dp-term__dot--red { background: #ff5f57; }
.dp-term__dot--yellow { background: #febc2e; }
.dp-term__dot--green { background: #28c840; }

.dp-term__title {
  margin-left: 8px;
  color: #9a9a9a;
  font-size: 0.75rem;
}

.dp-term__screen {
  min-height: 8.5rem;
  margin: 0;
  padding: 12px 14px 16px;
  color: #d8d8d8;
  font-size: 0.9rem;
  line-height: 1.55;
  white-space: pre-wrap;
}

.dp-term__command { color: #e8e8e8; }
.dp-term__denied { color: #ff4d4d; font-weight: 700; }
.dp-term__granted { color: #3ddc63; font-weight: 700; }

.dp-term__cursor {
  color: #e8e8e8;
  animation: dp-blink 1s steps(1) infinite;
}

@keyframes dp-blink {
  50% { opacity: 0; }
}

.deadpool-terminal-enter-active,
.deadpool-terminal-leave-active {
  transition: opacity 0.2s ease;
}

.deadpool-terminal-enter-from,
.deadpool-terminal-leave-to {
  opacity: 0;
}
</style>
