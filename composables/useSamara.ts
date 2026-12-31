import { closeChatWith, openSamaraChat, receiveTape, samaraSays } from '~/composables/useChat'
import { isUnlockFound } from '~/composables/useUnlocks'
import { SAMARA, SAMARA_LINE } from '~/utils/samara'

/**
 * YOU ARE DEAD (unlock 'samara'): the browser's part. The server decides every step
 * (server/utils/samara, server/api/unlocks/samara.{get,post}.ts); this plays them.
 * 1. On a page change, 1 in `TAPE_CHANCE`: asks for a tape. Late at night with two others online
 *    the server names one of them, whose chat opens with "Das musst du dir ansehen!" (useChat
 *    `receiveTape`, components/UI/ChatTape). Once per page load at most.
 * 2. Clicking it: the first tape plays (components/UI/SamaraCurse), nothing else can be touched.
 * 3. Then, and after any reload, the phone rings in the middle of the screen until it is picked up:
 *    Samara's chat opens with her one line and closes itself `SAMARA_LEAVES_MS` later.
 * 4. Seven days after the call, the first time the app is entered (page load, or back in front):
 *    the second tape. Over, or reloaded while it ran: the unlock.
 * Started by components/UI/SamaraCurse (app.vue, signed in only).
 */

const TAPE_CHANCE = 1 / 100
const SAMARA_SPEAKS_MS = 1500
const SAMARA_LEAVES_MS = 5000

type Stage = 'ringing' | 'cursed' | 'finale' | null
type Status = { stage: Stage, dueInMs?: number }

/** Where the signed-in player is in it, as the server says. */
export const samaraStage = ref<Stage>(null)
/** The tape playing now, if any. */
export const samaraTape = ref<'first' | 'second' | null>(null)

let tapeArrived = false
let busy = false

const post = <T = { ok: boolean }>(step: string) => $fetch<T>('/api/unlocks/samara', { method: 'POST', body: { step } })

/** Where they are; a due curse or a second tape cut short goes on at once. */
async function loadStatus() {
  if (busy || samaraTape.value) return
  const status = await $fetch<Status>('/api/unlocks/samara').catch(() => null)
  if (!status) return
  samaraStage.value = status.stage ?? null
  if (status.stage === 'cursed' && status.dueInMs === 0) await beginFinale()
  else if (status.stage === 'finale') await claim()
}

async function maybeTape(chatShown: boolean) {
  if (!chatShown || tapeArrived || busy || samaraStage.value || samaraTape.value || isUnlockFound('samara')) return
  if (Math.random() >= TAPE_CHANCE) return
  busy = true
  try {
    const answer = await post<{ from?: string }>('tape').catch(() => null)
    if (!answer?.from) return
    tapeArrived = true
    receiveTape(answer.from)
  } finally {
    busy = false
  }
}

/** The link in the tape's message was clicked. */
export async function watchTape() {
  if (busy || samaraTape.value || samaraStage.value || isUnlockFound('samara')) return
  busy = true
  try {
    const answer = await post('watch').catch(() => null)
    if (!answer?.ok) return
    samaraStage.value = 'ringing'
    samaraTape.value = 'first'
  } finally {
    busy = false
  }
}

/** The tape playing now is over (or would not play). */
export function endTape() {
  const tape = samaraTape.value
  samaraTape.value = null
  if (tape === 'second') void claim()
}

/** The phone was picked up. */
export async function answerPhone() {
  if (busy || samaraStage.value !== 'ringing') return
  busy = true
  try {
    const answer = await post('answer').catch(() => null)
    if (!answer) return
    if (!answer.ok) {
      // Someone else got there first, or it is over: the phone stops.
      samaraStage.value = null
      void loadStatus()
      return
    }
    samaraStage.value = 'cursed'
    openSamaraChat()
    setTimeout(() => {
      samaraSays(SAMARA_LINE)
      setTimeout(() => closeChatWith(SAMARA.key), SAMARA_LEAVES_MS)
    }, SAMARA_SPEAKS_MS)
  } finally {
    busy = false
  }
}

async function beginFinale() {
  const answer = await post('finale').catch(() => null)
  if (!answer?.ok) return
  samaraStage.value = 'finale'
  samaraTape.value = 'second'
}

async function claim() {
  await post('claim').catch(() => null)
  samaraStage.value = null
}

/** Starts it for the signed-in player. */
export function useSamara() {
  if (import.meta.server) return
  const route = useRoute()
  const { user } = useAuth()
  // Where the chat window shows (app.vue, components/UI/SignedInLayer): not at a table, not on full-screen pages.
  const chatShown = () => route.meta.standalone !== true && !route.path.startsWith('/play/table/')

  watch(user, (signedIn) => {
    samaraStage.value = null
    samaraTape.value = null
    if (signedIn) void loadStatus()
  }, { immediate: true })

  watch(() => route.path, () => {
    if (user.value) void maybeTape(chatShown())
  })

  // Back in front of the app: entering it again, for the second tape.
  const onVisible = () => {
    if (document.visibilityState === 'visible' && user.value && samaraStage.value === 'cursed') void loadStatus()
  }
  onMounted(() => document.addEventListener('visibilitychange', onVisible))
  onBeforeUnmount(() => document.removeEventListener('visibilitychange', onVisible))

  // Somebody else has it: the phone stops ringing.
  watch(() => isUnlockFound('samara'), (found) => {
    if (found && !samaraTape.value) samaraStage.value = null
  })
}
