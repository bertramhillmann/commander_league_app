import { sendDateReminders } from '../utils/dateReminders'
import { sendGameNightReminders } from '../utils/gameNights'
import { sendPrizePoolReminders } from '../utils/prizePoolDebt'

// Looks for missives due about draft events, season ends, game nights and prize-pool debts: on start, and often
// enough that a new day's go out soon after it begins. Running again sends nothing twice.
const CHECK_INTERVAL_MS = 10 * 60 * 1000

export default defineNitroPlugin((nitro) => {
  let active: Promise<void> | undefined
  const check = () => {
    active ??= Promise.all([
      sendDateReminders()
        .catch((error) => console.warn('[Dates] Could not send reminders', (error as Error)?.message)),
      sendGameNightReminders()
        .catch((error) => console.warn('[Game nights] Could not send reminders', (error as Error)?.message)),
      sendPrizePoolReminders()
        .catch((error) => console.warn('[Prize pool] Could not send reminders', (error as Error)?.message)),
    ])
      .then(() => undefined)
      .finally(() => { active = undefined })
  }

  const timer = setInterval(check, CHECK_INTERVAL_MS)
  timer.unref()
  check()
  nitro.hooks.hook('close', async () => {
    clearInterval(timer)
    await active
  })
})
