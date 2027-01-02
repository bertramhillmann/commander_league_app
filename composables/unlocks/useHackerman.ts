/**
 * HACKERMAN (unlock 'hackerman', utils/unlocks): a signed-in player opens the browser's developer
 * tools with the keyboard while the app is open, and the server is asked for the icon
 * (server/api/unlocks/hackerman.post.ts). Browsers tell a page nothing about their developer
 * tools, but the keys that open them reach the page first: F12, Ctrl+Shift+I/J/C/K (Windows,
 * Linux), Cmd+Option+I/J/C/K (macOS). Opened from the browser's menu, they go unseen.
 * Asked once per page load. Started in app.vue.
 */

const DEVTOOLS_KEYS = new Set(['KeyI', 'KeyJ', 'KeyC', 'KeyK'])

export function isDevtoolsShortcut(event: Pick<KeyboardEvent, 'key' | 'code' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>) {
  if (event.key === 'F12' || event.code === 'F12') return true
  if (!DEVTOOLS_KEYS.has(event.code)) return false
  // Windows and Linux: Ctrl+Shift; macOS: Cmd+Option.
  return (event.ctrlKey && event.shiftKey && !event.metaKey && !event.altKey)
    || (event.metaKey && event.altKey && !event.ctrlKey)
}

export function useHackerman() {
  const { user } = useAuth()
  let asked = false

  function onKey(event: KeyboardEvent) {
    if (asked || isUnlockFound('hackerman') || !user.value || !isDevtoolsShortcut(event)) return
    asked = true
    void $fetch('/api/unlocks/hackerman', { method: 'POST' }).catch(() => {
      asked = false
    })
  }

  onMounted(() => window.addEventListener('keydown', onKey, { capture: true, passive: true }))
  onBeforeUnmount(() => window.removeEventListener('keydown', onKey, { capture: true }))
}
