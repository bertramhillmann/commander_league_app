import knockSound from '~/assets/audio/knock.mp3'
import { isUnlockFound } from '~/composables/unlocks/useUnlocks'
import { BABADOOK_CHANCE, BABADOOK_FIELDS, BABADOOK_IGNORE_MS, BABADOOK_VERSES, oneLine } from '~/utils/babadook'

/**
 * WHY CAN'T YOU BE NORMAL?! (unlock 'babadook', server/utils/babadook): 1 app load in 100 (signed in),
 * if the server says so, up to `BABADOOK_FIELDS` random text fields of the page fill with one of his
 * verses, with a knock; again on every page change. The player focusing such a field brings him
 * (components/UI/Babadook, at the bottom of the screen). From then on he follows every page change,
 * knocking. Clicked, he is gone and so is the chance; not clicked for `BABADOOK_IGNORE_MS` (3 min),
 * he fades away and the icon is claimed. The fields only show the verse (their value, not the app's
 * data) and get their text back when it ends. In memory: a reload ends it. Started in app.vue.
 */

/** Where he is: nowhere, in the text fields, or at the bottom of the screen. */
export const babadookPhase = ref<'off' | 'lurking' | 'here'>('off')
/** Where at the bottom he stands (left edge, in % of the width). */
export const babadookSpot = ref(50)

/** After the app loaded, before he knocks. */
const START_MS = 3000
/** After a page change, for its fields to be there. */
const SETTLE_MS = 900

type Field = HTMLInputElement | HTMLTextAreaElement
/** The fields he filled: what they held before, and his verse. */
const filled = new Map<Field, { before: string, verse: string }>()
let ignoreTimer: ReturnType<typeof setTimeout> | undefined
let knockAudio: HTMLAudioElement | null = null

function knock() {
  try {
    knockAudio ??= new Audio(knockSound)
    knockAudio.currentTime = 0
    void knockAudio.play().catch(() => {})
  } catch {
    // No sound, still there.
  }
}

const TEXT_TYPES = new Set(['', 'text', 'search', 'email', 'url'])
function isTextField(element: Element): element is Field {
  if (element instanceof HTMLTextAreaElement) return !element.disabled && !element.readOnly
  return element instanceof HTMLInputElement && TEXT_TYPES.has(element.type) && !element.disabled && !element.readOnly
}

/** Up to `BABADOOK_FIELDS` text fields of the page get a verse; a knock if any did (unless `silent`). */
function fillFields(silent = false) {
  const visible = [...document.querySelectorAll('input, textarea')]
    .filter(isTextField)
    .filter(field => !field.closest('.kozilek-box') && !filled.has(field) && field.getClientRects().length > 0)
  const onScreen = visible.filter((field) => {
    const box = field.getBoundingClientRect()
    return box.bottom > 0 && box.top < window.innerHeight
  })
  const pool = (onScreen.length ? onScreen : visible).sort(() => Math.random() - 0.5).slice(0, BABADOOK_FIELDS)
  for (const field of pool) {
    const verse = BABADOOK_VERSES[Math.floor(Math.random() * BABADOOK_VERSES.length)]!
    const shown = field instanceof HTMLTextAreaElement ? verse : oneLine(verse)
    filled.set(field, { before: field.value, verse: shown })
    field.value = shown
  }
  if (pool.length && !silent) knock()
}

/** The fields he filled get their text back, where his verse is still in them. */
function emptyFields() {
  for (const [field, { before, verse }] of filled) {
    if (field.isConnected && field.value === verse) field.value = before
  }
  filled.clear()
}

function moveOn() {
  babadookSpot.value = 8 + Math.random() * 64
}

function onFocus(event: FocusEvent) {
  if (babadookPhase.value !== 'lurking' || !(event.target instanceof Element) || !filled.has(event.target as Field)) return
  babadookPhase.value = 'here'
  moveOn()
  ignoreTimer = setTimeout(ignoredLongEnough, BABADOOK_IGNORE_MS)
}

function end() {
  babadookPhase.value = 'off'
  clearTimeout(ignoreTimer)
  document.removeEventListener('focusin', onFocus, true)
  emptyFields()
}

function ignoredLongEnough() {
  if (babadookPhase.value !== 'here') return
  end()
  void $fetch('/api/unlocks/babadook', { method: 'POST' }).catch(() => {})
}

/** components/UI/Babadook: he was clicked. He is gone, and with him the chance. */
export function clickedBabadook() {
  if (babadookPhase.value === 'here') end()
}

export function useBabadook() {
  if (import.meta.server) return
  const route = useRoute()
  const { user } = useAuth()
  let rolled = false

  watch(user, (who) => {
    if (babadookPhase.value !== 'off') end()
    if (!who || rolled) return
    rolled = true
    if (Math.random() >= BABADOOK_CHANCE) return
    setTimeout(async () => {
      if (user.value !== who || babadookPhase.value !== 'off' || isUnlockFound('babadook') || document.visibilityState !== 'visible') return
      const free = await $fetch<{ free: boolean }>('/api/unlocks/babadook').then(answer => answer.free, () => false)
      if (!free || user.value !== who) return
      babadookPhase.value = 'lurking'
      document.addEventListener('focusin', onFocus, true)
      fillFields()
    }, START_MS)
  }, { immediate: true })

  // He follows. Every page gets its verses.
  watch(() => route.path, () => {
    if (babadookPhase.value === 'off') return
    emptyFields()
    const here = babadookPhase.value === 'here'
    if (here) {
      moveOn()
      knock()
    }
    setTimeout(() => {
      // One knock per page: once he is here, he knocked already.
      if (babadookPhase.value !== 'off') fillFields(here)
    }, SETTLE_MS)
  })
}
