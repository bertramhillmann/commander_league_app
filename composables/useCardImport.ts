import type { CardSourceChoice } from '~/utils/cardSourceOptions'

/** Opening the card scanner from anywhere (user menu, dashboard, cardpool). */
export interface CardImportRequest {
  /** Opened for one source (e.g. the starting set): Done adds the cards without asking. */
  source?: CardSourceChoice
  /** Shown above the scanner's review, e.g. "Starting set". */
  context?: string
  /** The deck being built: the cards go into it as well. */
  deck?: { commanderName: string, label: string }
}

/**
 * The scanner runs in components/scanner/ScannerImportHost.vue (in app.vue).
 * `completed` goes up after every import, so open cardpools reload.
 */
export function useCardImport() {
  const request = useState<CardImportRequest | null>('card-import:request', () => null)
  const completed = useState('card-import:completed', () => 0)
  const { access, requestAccess } = useCameraAccess()

  /** Opens the scanner, asking for the camera first when needed. Resolves to false when the camera is not available. */
  async function openCardImport(next: CardImportRequest = {}) {
    const granted = access.value === 'granted' || (await requestAccess()) === 'granted'
    if (granted) request.value = next
    return granted
  }

  function closeCardImport() {
    request.value = null
  }

  return { request, completed, openCardImport, closeCardImport }
}
