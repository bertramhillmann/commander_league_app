import { isUnlockFound } from '~/composables/useUnlocks'
import { endVladChat, openVladChat, vladSays } from '~/composables/useChat'
import { leagueTimeOf } from '~/utils/timeZone'
import {
  isVladNight, VLAD_CHANCE, VLAD_GIVES_UP, VLAD_INSIST, VLAD_INTRO, VLAD_PATIENCE, VLAD_THANKS, vladReply,
} from '~/utils/vlad'

/**
 * LET THE RIGHT ONE IN (unlock 'dracula', utils/vlad, server/utils/vlad): on a page change at night
 * (where the chat shows) 1 in 100, if the server says so, Vlad's chat opens and he asks to be
 * invited (`VLAD_INTRO`), then again every `INSIST_MS` while the player does not write
 * (`VLAD_PATIENCE` times, then he leaves). Whatever the player writes gets one of his answers.
 *
 * His door or "@inv: vlad" (components/UI/ChatWindow) let him in: blood runs down the screen
 * (components/UI/VladBlood) and it is over. His name in the chat's head leads to his profile
 * (pages/players/[playerId] with `vladHere`); in his cardpool Henrika lets him in, Thirst for
 * Discovery claims the unlock and goes to the dashboard. In memory: a reload ends it. Started in
 * app.vue.
 */

/** He is in the chat (and his profile exists) right now. */
export const vladHere = ref(false)
/** Blood runs down the screen (components/UI/VladBlood). */
export const vladBlood = ref(false)

/** Between two of his first lines. */
const LINE_MS = 2200
/** How often he asks again while the player does nothing. */
const INSIST_MS = 30_000
/** Before he answers the player. */
const REPLY_MS = 1500
/** How long the blood runs. */
const BLOOD_MS = 6500
/** His last line stays this long before his chat closes. */
const LEAVE_MS = 4000

let epoch = 0
let insisted = 0
let insistTimer: ReturnType<typeof setTimeout> | undefined
let lastReply = ''

function later(ms: number, run: () => void) {
  const story = epoch
  setTimeout(() => {
    if (vladHere.value && story === epoch) run()
  }, ms)
}

function insistLater() {
  clearTimeout(insistTimer)
  const story = epoch
  insistTimer = setTimeout(() => {
    if (!vladHere.value || story !== epoch) return
    if (insisted >= VLAD_PATIENCE) {
      vladSays(VLAD_GIVES_UP)
      later(LEAVE_MS, end)
      return
    }
    vladSays(VLAD_INSIST[insisted % VLAD_INSIST.length]!)
    insisted++
    insistLater()
  }, INSIST_MS)
}

function begin() {
  epoch++
  insisted = 0
  lastReply = ''
  vladHere.value = true
  openVladChat()
  VLAD_INTRO.forEach((line, index) => later(700 + index * LINE_MS, () => vladSays(line.text, line.door)))
  later(700 + VLAD_INTRO.length * LINE_MS, insistLater)
}

function end() {
  epoch++
  clearTimeout(insistTimer)
  vladHere.value = false
  endVladChat()
}

/** composables/useChat: the player wrote to him. He answers, and waits again before insisting. */
export function vladHeard() {
  if (!vladHere.value) return
  insisted = 0
  clearTimeout(insistTimer)
  later(REPLY_MS, () => {
    lastReply = vladReply(lastReply)
    vladSays(lastReply)
    insistLater()
  })
}

/** His door, "@inv: vlad" or Henrika in his cardpool: he is in. */
export function letVladIn() {
  if (!vladHere.value || vladBlood.value) return
  epoch++
  clearTimeout(insistTimer)
  void $fetch('/api/unlocks/dracula', { method: 'POST', body: { step: 'letIn' } }).catch(() => {})
  vladBlood.value = true
  const story = epoch
  setTimeout(() => {
    vladBlood.value = false
    if (story !== epoch) return
    vladSays(VLAD_THANKS)
    setTimeout(() => {
      if (story === epoch) end()
    }, LEAVE_MS)
  }, BLOOD_MS)
}

/** Thirst for Discovery in his cardpool: the unlock, and back to the dashboard. */
export async function outwitVlad() {
  if (!vladHere.value || vladBlood.value) return
  const unlocked = await $fetch<{ unlocked: boolean }>('/api/unlocks/dracula', { method: 'POST', body: { step: 'claim' } })
    .then(answer => answer.unlocked, () => false)
  end()
  if (unlocked) await navigateTo('/dashboard')
}

export function useVlad() {
  if (import.meta.server) return
  const route = useRoute()
  const { user } = useAuth()
  // Where the chat window shows (app.vue, components/UI/SignedInLayer).
  const chatShown = () => route.meta.standalone !== true && !route.path.startsWith('/play/table/') && !route.path.startsWith('/admin') && route.path !== '/login'
  let asking = false

  // Left over from before a reload: his chat is not kept.
  onMounted(() => setTimeout(() => {
    if (!vladHere.value) endVladChat()
  }))

  watch(() => route.path, async () => {
    if (!user.value || vladHere.value || asking || !chatShown() || isUnlockFound('dracula')) return
    if (!isVladNight(leagueTimeOf(Date.now())) || Math.random() >= VLAD_CHANCE) return
    asking = true
    const who = user.value
    const free = await $fetch<{ free: boolean }>('/api/unlocks/dracula').then(answer => answer.free, () => false)
    asking = false
    if (free && user.value === who && !vladHere.value) begin()
  })

  watch(user, () => {
    if (vladHere.value) end()
  })
}
