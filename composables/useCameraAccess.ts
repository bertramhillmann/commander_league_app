/**
 * Camera permission for the card scanner, shared by the user menu and the
 * cardpool import.
 *
 * - unsupported: no camera API here. Usually the page is served over plain
 *   http (a phone opening the dev server by its LAN address): browsers allow
 *   the camera on https and localhost only.
 * - prompt: not decided yet; requestAccess() shows the browser's question.
 * - granted / denied: once denied, only the browser or app settings can undo it.
 */
export type CameraAccess = 'unknown' | 'unsupported' | 'prompt' | 'granted' | 'denied'

let watching = false

function cameraApiAvailable() {
  return import.meta.client && window.isSecureContext && Boolean(navigator.mediaDevices?.getUserMedia)
}

export function useCameraAccess() {
  const access = useState<CameraAccess>('camera:access', () => 'unknown')
  const requesting = useState('camera:requesting', () => false)

  /** Reads the current state without asking the player. */
  async function refresh() {
    if (!import.meta.client) return access.value
    if (!cameraApiAvailable()) return (access.value = 'unsupported')
    try {
      // Not every browser knows the camera permission (Firefox): then it stays 'prompt'.
      const status = await navigator.permissions.query({ name: 'camera' as PermissionName })
      access.value = status.state === 'granted' ? 'granted' : status.state === 'denied' ? 'denied' : 'prompt'
      if (!watching) {
        watching = true
        status.addEventListener('change', () => {
          access.value = status.state === 'granted' ? 'granted' : status.state === 'denied' ? 'denied' : 'prompt'
        })
      }
    } catch {
      if (access.value === 'unknown') access.value = 'prompt'
    }
    return access.value
  }

  /** Asks the browser for the camera, then releases it again. Resolves to the outcome. */
  async function requestAccess(): Promise<CameraAccess> {
    if (!cameraApiAvailable()) return (access.value = 'unsupported')
    requesting.value = true
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false })
      stream.getTracks().forEach((track) => track.stop())
      access.value = 'granted'
    } catch (error: any) {
      // NotAllowedError: the player (or a policy) said no. NotFoundError: no camera at all.
      access.value = error?.name === 'NotFoundError' || error?.name === 'OverconstrainedError' ? 'unsupported' : 'denied'
    } finally {
      requesting.value = false
    }
    return access.value
  }

  /**
   * Opens the back camera for scanning. The caller stops the stream's tracks when done.
   * The highest resolution the camera gives is asked for: in sweep mode several cards
   * share one frame, and every pixel on a title helps the text recognition.
   * With a deviceId that camera is opened instead (it fails if the camera is gone).
   */
  async function openCamera(deviceId?: string): Promise<MediaStream> {
    if (!cameraApiAvailable()) {
      access.value = 'unsupported'
      throw new Error('The camera is not available here')
    }
    const size = { width: { ideal: 3840 }, height: { ideal: 2160 } }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: deviceId
          ? { deviceId: { exact: deviceId }, ...size }
          : { facingMode: { ideal: 'environment' }, ...size },
        audio: false,
      })
      access.value = 'granted'
      return stream
    } catch (error: any) {
      if (error?.name === 'NotAllowedError') access.value = 'denied'
      throw error
    }
  }

  const label = computed(() => ({
    unknown: 'Allow camera',
    prompt: 'Allow camera',
    granted: 'Camera allowed',
    denied: 'Camera blocked',
    unsupported: 'No camera available',
  })[access.value])

  const hint = computed(() => ({
    unknown: 'For scanning cards into your cardpool',
    prompt: 'For scanning cards into your cardpool',
    granted: 'You can scan cards into your cardpool',
    denied: 'Allow it again in your browser or app settings',
    unsupported: import.meta.client && !window.isSecureContext
      ? 'Open the site over https to use the camera'
      : 'This device or browser has no camera to use',
  })[access.value])

  return { access, requesting, label, hint, refresh, requestAccess, openCamera }
}
