/**
 * Paper Trade Cards: the player scans cards of their own and hands them to another
 * player. Runs in components/trades/PaperTradeHost.vue (in app.vue).
 */
export function usePaperTrade() {
  const active = useState('paper-trade:active', () => false)
  const { access, requestAccess } = useCameraAccess()

  /** Opens the scanner, asking for the camera first when needed. */
  async function openPaperTrade() {
    if (access.value === 'granted' || (await requestAccess()) === 'granted') active.value = true
  }

  function closePaperTrade() {
    active.value = false
  }

  return { active, openPaperTrade, closePaperTrade }
}
