<template>
  <!-- Holding Space anywhere takes the player to their own cardpool. Same look as the confirm question. -->
  <AdminDialog
    id="cardpool-shortcut"
    :open="phase === 'prompt' || phase === 'leaving'"
    eyebrow="Keep holding Space"
    title="Going to your cardpool"
    :layer="10100"
    @close="cancel"
  >
    <div class="cardpool-shortcut__bar" aria-hidden="true">
      <span class="cardpool-shortcut__fill" :style="{ animationDuration: `${TRAVEL_MS}ms` }" />
    </div>
    <p class="admin-dialog__note">Let go to stay on this page.</p>
  </AdminDialog>
</template>

<script setup lang="ts">
/** How long Space is held before the dialog shows. */
const PROMPT_MS = 500
/** How long it is held after that before the cardpool opens. */
const TRAVEL_MS = 1000

const route = useRoute()
const { user, ready, mustChangePassword, ensureSession } = useAuth()
const { locked: starterLocked } = useStarterStatus()
const { question: confirmQuestion } = useConfirmDialog()
const { question: sourceQuestion } = useCardSourcePrompt()
const { request: scannerRequest } = useCardImport()

// waiting: Space is down, nothing shown yet. leaving: the cardpool is being opened.
const phase = ref<'idle' | 'waiting' | 'prompt' | 'leaving'>('idle')
let timer: ReturnType<typeof setTimeout> | undefined
/** Space is still down from a hold that started here, even if that hold was cancelled or is done. */
let held = false
/** This hold got as far as the dialog, so letting go must not also click the focused button. */
let prompted = false

/** Space types or picks something here, so it is left alone. */
function usesSpace(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable || target.closest('textarea, select')) return true
  return target instanceof HTMLInputElement
    && !['button', 'checkbox', 'radio', 'range', 'reset', 'submit'].includes(target.type)
}

/** Space clicks, toggles or types here. Anywhere else the browser only scrolls the page with it. */
function hasSpaceAction(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false
  return target.isContentEditable || Boolean(target.closest('button, input, textarea, select, summary, audio, video'))
}

function isOwnCardpool() {
  const { playerId } = route.params
  return route.path.startsWith('/players/')
    && route.query.tab === 'cardpool'
    && typeof playerId === 'string'
    && playerId.toLowerCase() === user.value?.toLowerCase()
}

function isAvailable() {
  // Admin pages can load without the session; it is fetched before the dialog shows.
  if (ready.value && !user.value) return false
  // The route middleware would send these players elsewhere.
  if (mustChangePassword.value || starterLocked.value) return false
  // These stay open across pages and wait for an answer (or hold unsaved scans).
  if (confirmQuestion.value || sourceQuestion.value || scannerRequest.value) return false
  return !/^\/play(\/|$)/.test(route.path) && !isOwnCardpool()
}

function cancel() {
  if (phase.value === 'leaving') return
  clearTimeout(timer)
  phase.value = 'idle'
}

async function showPrompt() {
  await ensureSession()
  // Let go, or something opened, in the meantime.
  if (phase.value !== 'waiting') return
  if (!user.value || !isAvailable()) return cancel()
  prompted = true
  phase.value = 'prompt'
  timer = setTimeout(openCardpool, TRAVEL_MS)
}

// HEARTHSTONE (unlock 'hearthstone'): the first trip home this way. Asked once per page load.
let hearthstoneAsked = false

async function openCardpool() {
  if (!user.value) return cancel()
  phase.value = 'leaving'
  try {
    const failed = await navigateTo({
      path: `/players/${encodeURIComponent(formatPlayerName(user.value))}`,
      query: { tab: 'cardpool' },
    })
    if (!failed && !hearthstoneAsked && !isUnlockFound('hearthstone')) {
      hearthstoneAsked = true
      void $fetch('/api/unlocks/hearthstone', { method: 'POST' }).catch(() => { hearthstoneAsked = false })
    }
  } finally {
    phase.value = 'idle'
  }
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && phase.value === 'prompt') {
    // Only this dialog closes, not a popup below it.
    event.stopPropagation()
    cancel()
    return
  }
  if (event.code !== 'Space') return
  // Space never scrolls the page, on any page.
  if (!event.ctrlKey && !event.altKey && !event.metaKey && !hasSpaceAction(event.target)) event.preventDefault()
  if (event.repeat) {
    // The rest of a hold is not a key press for the page, nor for the cardpool after arriving there.
    if (held) {
      event.preventDefault()
      event.stopPropagation()
    }
    return
  }
  if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return
  if (phase.value !== 'idle' || usesSpace(event.target) || !isAvailable()) return
  held = true
  prompted = false
  phase.value = 'waiting'
  timer = setTimeout(showPrompt, PROMPT_MS)
}

function onKeyup(event: KeyboardEvent) {
  if (event.code !== 'Space' || !held) return
  if (prompted) {
    event.preventDefault()
    event.stopPropagation()
  }
  release()
}

/** Also when the window loses focus: the keyup then never arrives. */
function release() {
  held = false
  cancel()
}

// The page changed some other way during the hold.
watch(() => route.fullPath, cancel)

// Capture: before the page's own key handlers.
onMounted(() => {
  window.addEventListener('keydown', onKeydown, true)
  window.addEventListener('keyup', onKeyup, true)
  window.addEventListener('blur', release)
})
onBeforeUnmount(() => {
  clearTimeout(timer)
  window.removeEventListener('keydown', onKeydown, true)
  window.removeEventListener('keyup', onKeyup, true)
  window.removeEventListener('blur', release)
})
</script>

<style lang="scss" scoped>
.cardpool-shortcut__bar {
  width: min(16rem, 70vw);
  height: 4px;
  overflow: hidden;
  background: rgba($color-accent, 0.16);
}

.cardpool-shortcut__fill {
  display: block;
  height: 100%;
  background: linear-gradient(90deg, $color-primary, $color-primary-light 55%, $color-accent);
  transform-origin: left;
  animation: cardpool-shortcut-fill linear both;
}

@keyframes cardpool-shortcut-fill {
  from { transform: scaleX(0); }
  to { transform: scaleX(1); }
}
</style>
