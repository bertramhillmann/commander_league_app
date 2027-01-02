/**
 * LOOKS LIKE YOU NEED HELP (unlock 'clippy', utils/unlocks): while the deck builder is open
 * (components/players/CardpoolDeckBuilder) with 66 to 93 cards in the deck, and the player does
 * nothing for 15 seconds, the server is asked for Clippy (server/api/unlocks/clippy.post.ts).
 * Hovering and moving the pointer are allowed; clicks, keys, wheel, touch and typing start the
 * wait over. Time away (the app not visible, as the AWAY presence counts it) does not count:
 * leaving starts the wait over too. Asked once per open builder.
 */

export const CLIPPY_IDLE_MS = 15_000
export const CLIPPY_CARDS = { min: 66, max: 93 }

const INTERACTIONS = ['pointerdown', 'keydown', 'wheel', 'touchstart', 'input'] as const

export function useClippy(cardCount: () => number) {
  let timer: ReturnType<typeof setTimeout> | undefined
  let asked = false

  const inRange = () => {
    const count = cardCount()
    return count >= CLIPPY_CARDS.min && count <= CLIPPY_CARDS.max
  }
  const present = () => document.visibilityState === 'visible'

  function arm() {
    clearTimeout(timer)
    timer = undefined
    if (asked || isUnlockFound('clippy') || !inRange() || !present()) return
    timer = setTimeout(ask, CLIPPY_IDLE_MS)
  }

  function ask() {
    if (asked || isUnlockFound('clippy') || !inRange() || !present()) return
    asked = true
    void $fetch('/api/unlocks/clippy', { method: 'POST', body: { count: cardCount() } }).catch(() => {
      asked = false
    })
  }

  onMounted(() => {
    for (const type of INTERACTIONS) window.addEventListener(type, arm, { capture: true, passive: true })
    document.addEventListener('visibilitychange', arm)
    arm()
  })
  onBeforeUnmount(() => {
    clearTimeout(timer)
    for (const type of INTERACTIONS) window.removeEventListener(type, arm, { capture: true })
    document.removeEventListener('visibilitychange', arm)
  })
  // Cards added or removed by a click restart it anyway; this covers changes from elsewhere.
  watch(cardCount, arm)
}
