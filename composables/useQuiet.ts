import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import { formatPlayerName } from '~/utils/playerNames'
import { isUnlockFound } from '~/composables/useUnlocks'
import { dropGhostMessages, quietSays } from '~/composables/useChat'
import { deathAngelKey } from '~/composables/useQuietState'
import { QUIET_CHANCE, QUIET_REPLIES, QUIET_SCRIPT, quietPage } from '~/utils/quiet'

/**
 * THE QUIET PLACE (unlock 'quiet', server/utils/quiet): on an app load or a page change (where the chat
 * shows), 1 in 100, the server picks another player who is online. Their chat opens with
 * `QUIET_SCRIPT`, written in this browser only: they see nothing. Whatever the player sends to them
 * meanwhile stays here too (useChat `send`).
 *
 * No answer through the whole script: the icon. An answer: ":)", "thx", "thx for letting it in"; their
 * picture and name turn into the DEATH ANGEL's (`deathAngelKey`) in this browser, 3 s later the screen
 * goes black (components/UI/QuietDark), then the dashboard, and it is over. The lines stay in the chat
 * until the next app load. In memory: a reload ends it. Started in app.vue.
 */

/** nameKey of the player it seems to come from, while it runs; '' otherwise. */
export const quietPartnerKey = ref('')
/** The screen is black. */
export const quietDark = ref(false)

const REPLY_MS = 1000
const ANGEL_MS = 3000
const DARK_MS = 2200

let partnerName = ''
let epoch = 0
let timers: ReturnType<typeof setTimeout>[] = []
let where: () => string = () => 'die app'

function later(ms: number, run: () => void) {
  const story = epoch
  timers.push(setTimeout(() => {
    if (story === epoch) run()
  }, ms))
}

function clearTimers() {
  timers.forEach(clearTimeout)
  timers = []
}

function end() {
  epoch++
  clearTimers()
  quietPartnerKey.value = ''
}

function begin(partner: string) {
  epoch++
  clearTimers()
  partnerName = partner
  quietPartnerKey.value = normalizeDeckIdentityKey(partner)
  let at = 0
  QUIET_SCRIPT.forEach((line, index) => {
    later(at, () => quietSays(partnerName, line.page ? `${line.text} ${where()}` : line.text, line.yellow ? { yellow: true } : {}, index === 0))
    at += line.after
  })
  // Not one answer.
  later(at, () => {
    end()
    void $fetch('/api/unlocks/quiet', { method: 'POST', body: { step: 'claim' } }).catch(() => {})
  })
}

/** composables/useChat: the player answered. */
export function quietHeard() {
  if (!quietPartnerKey.value) return
  const key = quietPartnerKey.value
  const name = partnerName
  clearTimers()
  epoch++
  const story = epoch
  void $fetch('/api/unlocks/quiet', { method: 'POST', body: { step: 'answered' } }).catch(() => {})
  const after = (ms: number, run: () => void) => timers.push(setTimeout(() => {
    if (story === epoch) run()
  }, ms))
  QUIET_REPLIES.forEach((reply, index) => after(REPLY_MS * (index + 1), () => quietSays(name, reply)))
  const angelAt = REPLY_MS * (QUIET_REPLIES.length + 1)
  after(angelAt, () => (deathAngelKey.value = key))
  after(angelAt + ANGEL_MS, () => (quietDark.value = true))
  after(angelAt + ANGEL_MS + DARK_MS, () => {
    void Promise.resolve(navigateTo('/dashboard')).finally(() => {
      deathAngelKey.value = ''
      quietDark.value = false
      end()
    })
  })
}

export function useQuiet() {
  if (import.meta.server) return
  const route = useRoute()
  const { user } = useAuth()
  const { displayName } = usePlayerNames()
  // Where the chat window shows (app.vue, components/UI/SignedInLayer).
  const chatShown = () => route.meta.standalone !== true && !route.path.startsWith('/play/table/') && !route.path.startsWith('/admin') && route.path !== '/login'
  let asking = false

  where = () => {
    const routeName = String(route.name ?? '')
    const tab = typeof route.query.tab === 'string' ? route.query.tab : ''
    if (routeName !== 'players-playerId') return quietPage(routeName, tab)
    const key = normalizeDeckIdentityKey(String(route.params.playerId ?? ''))
    return quietPage(routeName, tab, {
      own: key === normalizeDeckIdentityKey(formatPlayerName(user.value ?? '')),
      theirs: key === quietPartnerKey.value,
      name: displayName(String(route.params.playerId ?? '')),
    })
  }

  async function roll() {
    if (!user.value || quietPartnerKey.value || deathAngelKey.value || asking || !chatShown() || isUnlockFound('quiet')) return
    if (Math.random() >= QUIET_CHANCE) return
    asking = true
    const who = user.value
    const partner = await $fetch<{ partner: string | null }>('/api/unlocks/quiet').then(answer => answer.partner, () => null)
    asking = false
    if (partner && user.value === who && !quietPartnerKey.value && chatShown()) begin(partner)
  }

  // Left over from before a reload: those lines were never kept.
  onMounted(() => setTimeout(dropGhostMessages))

  // Opening the app (once the player is known) and every page change.
  watch(user, (who) => {
    if (quietPartnerKey.value) end()
    if (who) setTimeout(() => void roll(), 3000)
  }, { immediate: true })
  watch(() => route.path, () => void roll())
}
