import { cardCatalogDatabase } from '../utils/cardCatalog'
import { gameChangerNames, initializeCatalog, runCatalogCycle } from '../utils/scryfallCatalog.mjs'

export default defineNitroPlugin(nitro => {
  let active: Promise<void> | undefined
  let initialized = false
  let closed = false

  const tick = () => {
    if (active || closed) return
    active = (async () => {
      const db = await cardCatalogDatabase()
      if (!initialized) {
        await initializeCatalog(db)
        initialized = true
        // Deck building needs the game changers: have them before the first cardpool opens.
        await gameChangerNames(db)
      }
      await runCatalogCycle(db)
    })().catch(error => {
      console.warn('[Card catalog]', error.name)
    }).finally(() => {
      active = undefined
    })
  }

  const timer = setInterval(tick, 3000)
  timer.unref()
  tick()
  nitro.hooks.hook('close', () => {
    closed = true
    clearInterval(timer)
  })
})
