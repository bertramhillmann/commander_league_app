import { UNLOCKS, type UnlockId } from '~/utils/unlocks'

/**
 * The unlocks' titles and subtitles as the editor changed them on /admin/unlocks (GET /api/unlock-texts,
 * server/utils/unlockTexts: only the changed ones), else the registry's (utils/unlocks). Loaded once
 * per page load, when something first shows a title (the picker, the Alt hover card, /unlocks);
 * reactive, so what is on screen updates once it has arrived.
 */
const edited = shallowRef<Partial<Record<UnlockId, { label?: string, how?: string }>>>({})
let loading: Promise<void> | null = null

export function loadUnlockTexts() {
  if (import.meta.server) return Promise.resolve()
  loading ??= $fetch<typeof edited.value>('/api/unlock-texts')
    .then((value) => { edited.value = value })
    // Signed out or offline: the registry's texts.
    .catch(() => { loading = null })
  return loading
}

export const unlockLabel = (id: UnlockId) => edited.value[id]?.label ?? UNLOCKS[id].label
export const unlockHow = (id: UnlockId) => edited.value[id]?.how ?? UNLOCKS[id].how
