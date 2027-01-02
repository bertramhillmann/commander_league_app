/**
 * THE KONAMI CODE (unlock 'konami', utils/unlocks): ↑ ↑ ↓ ↓ ← → ← → B A typed on the page that calls
 * this (pages/dashboard), signed in: the last ten keys are the code, the first of them at most
 * `KONAMI_MS` before the last. So any other key in between breaks it (modifier keys alone don't
 * count); keys typed into a field don't count. Posted once to server/api/unlocks/konami.post.ts,
 * which can only grant.
 */
export const KONAMI = ['arrowup', 'arrowup', 'arrowdown', 'arrowdown', 'arrowleft', 'arrowright', 'arrowleft', 'arrowright', 'b', 'a']
export const KONAMI_MS = 60_000
const MODIFIERS = new Set(['shift', 'control', 'alt', 'meta', 'capslock', 'altgraph'])

/** The keys so far (key and time), with this one added; true when they end in the code, typed in time. */
export function pushKonamiKey(keys: Array<{ key: string, at: number }>, key: string, at: number) {
  keys.push({ key: key.toLowerCase(), at })
  if (keys.length > KONAMI.length) keys.splice(0, keys.length - KONAMI.length)
  return keys.length === KONAMI.length && keys.every((entry, index) => entry.key === KONAMI[index]) && at - keys[0]!.at <= KONAMI_MS
}

export function useKonami() {
  const keys: Array<{ key: string, at: number }> = []
  let sent = false

  function onKey(event: KeyboardEvent) {
    if (sent || isUnlockFound('konami') || !useAuth().user.value || !event.key) return
    if (MODIFIERS.has(event.key.toLowerCase())) return
    const target = event.target as HTMLElement | null
    if (target?.closest('input, textarea, select, [contenteditable="true"]')) return
    if (!pushKonamiKey(keys, event.key, Date.now())) return
    sent = true
    void $fetch('/api/unlocks/konami', { method: 'POST' }).catch(() => { sent = false })
  }

  onMounted(() => window.addEventListener('keydown', onKey))
  onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
}
