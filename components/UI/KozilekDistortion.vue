<template>
  <!-- THE GREAT DISTORTION (composables/useKozilek): the black box at the bottom of the screen. -->
  <div v-if="kozilekLetters" class="kozilek-box">
    <input
      v-model="spoken"
      class="kozilek-box__input"
      type="text"
      placeholder="THE GREAT DISTORTION"
      autocomplete="off"
      spellcheck="false"
      aria-label="THE GREAT DISTORTION"
      @keydown.enter="listen"
    >
  </div>
</template>

<script setup lang="ts">
import { kozilekLetters, speakKozilek } from '~/composables/useKozilek'
import { distortionPattern, isKozilek } from '~/utils/kozilek'
import { distortPage } from '~/utils/distortion'

const spoken = ref('')
let page: ReturnType<typeof distortPage> | null = null

function listen() {
  if (isKozilek(spoken.value)) void speakKozilek()
}
watch(spoken, listen)

/** What is typed (or pasted) anywhere else loses the missing letters too. */
function filterTyping(event: InputEvent) {
  const target = event.target as Element | null
  if (!target || target.closest('.kozilek-box')) return
  const pattern = distortionPattern(kozilekLetters.value)
  const text = event.data ?? event.dataTransfer?.getData('text/plain') ?? ''
  if (!pattern || !text || !pattern.test(text)) return
  event.preventDefault()
  const clean = text.replace(pattern, '')
  // The way the browser itself would have typed it, so the fields (and Vue) notice.
  if (clean) document.execCommand('insertText', false, clean)
}

watch(kozilekLetters, (count, before) => {
  if (count && !before) {
    spoken.value = ''
    page = distortPage(document.body, '.kozilek-box')
    page.start(distortionPattern(count))
    document.addEventListener('beforeinput', filterTyping, true)
  } else if (count) {
    page?.set(distortionPattern(count))
  } else {
    page?.stop()
    page = null
    document.removeEventListener('beforeinput', filterTyping, true)
  }
})

onBeforeUnmount(() => {
  page?.stop()
  document.removeEventListener('beforeinput', filterTyping, true)
})
</script>

<style lang="scss" scoped>
.kozilek-box {
  position: fixed;
  left: 50%;
  bottom: 18px;
  z-index: 9400;
  width: min(420px, calc(100vw - 32px));
  transform: translateX(-50%);
}

.kozilek-box__input {
  width: 100%;
  padding: 12px 16px;
  border: 1px solid #2a2a2a;
  border-radius: 6px;
  background: #000;
  color: #d9d4ff;
  font: inherit;
  letter-spacing: 0.12em;
  text-align: center;
  box-shadow: 0 0 24px rgba(90, 60, 160, 0.45);
  outline: none;

  &::placeholder {
    color: #5d5870;
  }

  &:focus {
    border-color: #4b3a7a;
  }
}
</style>
