import { isUnlockFound } from '~/composables/unlocks/useUnlocks'
import { DISTORTED_LETTERS, DISTORTION_GRACE, KOZILEK_CHANCE } from '~/utils/kozilek'

/**
 * THE GREAT DISTORTION (unlock 'kozilek', server/utils/kozilek): 1 app load in 100 (signed in), if the
 * server says so, the letter K goes missing from every text of the app (components/UI/KozilekDistortion:
 * texts, placeholders, what is typed, chat messages), and a black box waits at the bottom of the screen.
 * Every page change takes the next letter of KOZILEK (O, Z, I, L, E); once all are gone one more page
 * change is forgiven (`DISTORTION_GRACE`), the next ends it. "kozilek" typed into the box claims it.
 * In memory: a reload ends it. Started in app.vue.
 */

/** How many letters of KOZILEK are missing; 0 while nothing is distorted. */
export const kozilekLetters = ref(0)

/** After the app loaded, before it begins. */
const START_MS = 2500

let forgiven = 0

function end() {
  kozilekLetters.value = 0
}

/** The black box: "kozilek" was typed. It ends either way. */
export async function speakKozilek() {
  if (!kozilekLetters.value) return
  end()
  await $fetch('/api/unlocks/kozilek', { method: 'POST' }).catch(() => {})
}

export function useKozilek() {
  if (import.meta.server) return
  const route = useRoute()
  const { user } = useAuth()
  let rolled = false

  watch(user, (who) => {
    if (kozilekLetters.value) end()
    if (!who || rolled) return
    rolled = true
    if (Math.random() >= KOZILEK_CHANCE) return
    setTimeout(async () => {
      if (user.value !== who || kozilekLetters.value || isUnlockFound('kozilek') || document.visibilityState !== 'visible') return
      const free = await $fetch<{ free: boolean }>('/api/unlocks/kozilek').then(answer => answer.free, () => false)
      if (!free || user.value !== who) return
      forgiven = 0
      kozilekLetters.value = 1
    }, START_MS)
  }, { immediate: true })

  watch(() => route.path, () => {
    if (!kozilekLetters.value) return
    if (kozilekLetters.value < DISTORTED_LETTERS.length) kozilekLetters.value++
    else if (forgiven < DISTORTION_GRACE) forgiven++
    else end()
  })
}
