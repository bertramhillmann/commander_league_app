import { connectToDatabase } from '../utils/mongoose'
import { enabled, startupDiagnostic } from '../discord/config'
import { prepare } from '../discord/store'
import { drain, workRoom } from '../discord/rooms'
import { sync } from '../discord/roles'
import { deliver } from '../discord/log'

export default defineNitroPlugin(nitro => {
  if (import.meta.prerender) return
  console.info(startupDiagnostic)
  if (!enabled) return
  const tasks = [drain, () => workRoom(true), sync, () => deliver('discordLinks'), () => deliver('discordRooms')]
  if (process.env.discordCleanupOnly !== 'true') tasks.push(() => workRoom(false))
  const stops = tasks.map(task => {
    let running: Promise<void> | undefined
    function tick() {
      running ??= connectToDatabase().then(prepare).then(task)
        .catch(() => console.warn('[Discord] Worker unavailable')).finally(() => { running = undefined })
    }
    const timer = setInterval(tick,4000)
    timer.unref()
    tick()
    return () => { clearInterval(timer); return running }
  })
  nitro.hooks.hook('close',async () => { await Promise.all(stops.map(stop => stop())) })
})
