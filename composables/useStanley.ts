import type { RouteLocationNormalizedLoaded } from 'vue-router'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import { formatPlayerName } from '~/utils/playerNames'
import { isUnlockFound } from '~/composables/useUnlocks'
import { endNarrator, narratorSays } from '~/composables/useChat'
import { NARRATOR_LINES as LINES, NARRATOR_PATIENCE, STANLEY_CHANCE, storyPage, wrongPage, type StanleyPlace } from '~/utils/stanley'

/**
 * THE STANLEY PARABLE (unlock 'stanley', server/utils/stanley): 1 app load in 100 (signed in, where the
 * chat shows) the Narrator begins, if the server says so (GET, notes the offer). His chat
 * (useChat `narratorSays`, no answers) tells the player where they go: the statistics, their own
 * profile (5 s of admiring), their own cardpool (the profile's cardpool tab). There
 * components/UI/StanleyTrail draws the yellow line; followed to its end it claims the unlock (POST).
 *
 * A page change somewhere else is a wrong turn: he guides them back (`NARRATOR_PATIENCE` times over
 * the whole story), the next one ends it. Touching another card ends it too. Ended, his chat
 * closes and is forgotten; another app load may bring him again. In memory: a reload ends it.
 * Started in app.vue.
 */

/** Set (to when) while the yellow line shows (components/UI/StanleyTrail); 0 without it. */
export const stanleyTrail = ref(0)

/** After the app loaded, before he begins. */
const START_MS = 3000
/** Between two of his lines. */
const LINE_MS = 1600
/** How long the player admires themselves on their profile. */
const ADMIRE_MS = 5000
/** His last line stays this long before his chat closes. */
const LEAVE_MS = 5000

type Where = { key: string, place: StanleyPlace | null, here: string }

let running = false
/** Goes up when the story ends: what was waiting for it is dropped. */
let epoch = 0
/** Goes up on every page change: what was waiting for the page left behind is dropped. */
let page = 0
let goal: StanleyPlace = 'statistics'
let name = ''
let wrongTurns = 0
let offTrack = false
let backs = 0
/** The order of the later guides (utils/stanley `guide`). */
let guides: number[] = []
/** When his last line so far shows: the next one comes `LINE_MS` after it. */
let nextLineAt = 0
let where: () => Where = () => ({ key: '', place: null, here: '' })

/** Runs `run` in `ms`, if the story still goes on (and, with `thisPage`, the player is still on this page). */
function later(ms: number, run: () => void, thisPage = false) {
  const story = epoch
  const at = page
  setTimeout(() => {
    if (!running || story !== epoch || (thisPage && at !== page)) return
    run()
  }, Math.max(0, ms))
}

/** One of his lines, after the ones before it. */
function say(text: string) {
  nextLineAt = Math.max(Date.now(), nextLineAt) + LINE_MS
  later(nextLineAt - Date.now(), () => narratorSays(text))
}

/** `ms` after his last line so far, while the player is still on this page. */
function afterLines(ms: number, run: () => void) {
  later(Math.max(Date.now(), nextLineAt) - Date.now() + ms, run, true)
}

function end() {
  running = false
  epoch++
  stanleyTrail.value = 0
  endNarrator()
}

function begin() {
  running = true
  epoch++
  page++
  goal = 'statistics'
  wrongTurns = 0
  offTrack = false
  backs = 0
  guides = Array.from({ length: LINES.guides }, (_, index) => index).sort(() => Math.random() - 0.5)
  nextLineAt = 0
  endNarrator()
  say(LINES.start(name))
  // Already there: he said so.
  if (where().place === 'statistics') afterLines(1200, arrive)
}

/** The player is where the story wanted them. */
function arrive() {
  if (goal === 'statistics') {
    goal = 'profile'
    say(LINES.profile(name))
  } else if (goal === 'profile') {
    say(LINES.admire(name))
    afterLines(ADMIRE_MS, () => {
      goal = 'cardpool'
      say(LINES.cardpool(name))
    })
  } else {
    say(LINES.trail(name))
    afterLines(300, () => (stanleyTrail.value = Date.now()))
  }
}

function moved(now: Where) {
  if (!running) return
  page++
  stanleyTrail.value = 0
  if (now.place === goal) {
    if (offTrack) say(LINES.back(name, backs++))
    offTrack = false
    afterLines(900, arrive)
    return
  }
  wrongTurns++
  if (wrongTurns > NARRATOR_PATIENCE) {
    say(LINES.giveUp(name))
    later(Math.max(Date.now(), nextLineAt) - Date.now() + LEAVE_MS, end)
    return
  }
  offTrack = true
  const variant = wrongTurns === 1 ? null : guides[(wrongTurns - 2) % guides.length]!
  for (const line of LINES.guide(name, now.here, storyPage(goal, name), variant)) say(line)
}

/** components/UI/StanleyTrail: the line was followed to its last card. */
export function stanleyFollowed() {
  if (!running) return
  stanleyTrail.value = 0
  const story = epoch
  void $fetch<{ unlocked: boolean }>('/api/unlocks/stanley', { method: 'POST' })
    .then(({ unlocked }) => unlocked, () => false)
    .then((unlocked) => {
      if (story !== epoch) return
      if (unlocked) say(LINES.done(name))
      later(Math.max(Date.now(), nextLineAt) - Date.now() + (unlocked ? LEAVE_MS : 1500), end)
    })
}

/** components/UI/StanleyTrail: another card was touched, or no line fits. The line and his chat vanish. */
export function stanleyStrayed() {
  if (running) end()
}

function whereIs(route: RouteLocationNormalizedLoaded, user: string, displayName: (name: string) => string): Where {
  const routeName = String(route.name ?? '')
  const own = displayName(user)
  if (routeName === 'players-playerId') {
    const player = String(route.params.playerId ?? '')
    const tab = typeof route.query.tab === 'string' ? route.query.tab : ''
    const mine = normalizeDeckIdentityKey(player) === normalizeDeckIdentityKey(formatPlayerName(user))
    const place: StanleyPlace | null = !mine ? null : tab === 'cardpool' ? 'cardpool' : tab === 'shop' ? null : 'profile'
    return { key: `${route.path}?tab=${place ?? tab}`, place, here: wrongPage(routeName, own, { own: mine, player: displayName(player), tab }) }
  }
  return { key: route.path, place: routeName === 'statistics' ? 'statistics' : null, here: wrongPage(routeName, own) }
}

export function useStanley() {
  if (import.meta.server) return
  const route = useRoute()
  const { user } = useAuth()
  const { displayName } = usePlayerNames()
  const { locked } = useStarterStatus()
  // Where the chat window shows (app.vue, components/UI/SignedInLayer), and the pages of the story can be reached.
  const chatShown = () => route.meta.standalone !== true && !route.path.startsWith('/play/table/') && !route.path.startsWith('/admin') && route.path !== '/login'

  where = () => whereIs(route, user.value ?? '', displayName)
  let rolled = false
  let last = ''

  // Left over from before a reload: his chat is not kept.
  onMounted(() => setTimeout(() => {
    if (!running) endNarrator()
  }))

  watch(user, (who) => {
    if (running) end()
    if (!who || rolled) return
    rolled = true
    if (Math.random() >= STANLEY_CHANCE) return
    setTimeout(async () => {
      if (user.value !== who || running || !chatShown() || locked.value || isUnlockFound('stanley') || document.visibilityState !== 'visible') return
      const free = await $fetch<{ free: boolean }>('/api/unlocks/stanley').then(answer => answer.free, () => false)
      if (!free || user.value !== who || !chatShown()) return
      name = displayName(who)
      last = where().key
      begin()
    }, START_MS)
  }, { immediate: true })

  watch(() => where().key, (key) => {
    if (key === last) return
    last = key
    moved(where())
  })
}
