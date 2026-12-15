import { sendDateReminders } from '../utils/dateReminders'

// Looks for missives due about draft events and season ends: on start, and often
// enough that a new day's go out soon after it begins. Running again sends nothing twice.
const CHECK_INTERVAL_MS = 10 * 60 * 1000

export default defineNitroPlugin((nitro) => {
  let active: Promise<void> | undefined
  const check = () => {
    active ??= sendDateReminders()
      .catch((error) => console.warn('[Dates] Could not send reminders', (error as Error)?.message))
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
