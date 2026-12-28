import { loadRequestSession } from '../utils/playerAuth'

/**
 * Resolves the session of every /api request once (cookie or Bearer token), so
 * handlers read it synchronously with getPlayerSession(event).
 */
export default defineEventHandler(async (event) => {
  if (!event.path.startsWith('/api/')) return
  try {
    await loadRequestSession(event)
  } catch (error) {
    console.error('[Auth] Could not read the session store:', (error as Error)?.name ?? 'Error')
    throw createError({ statusCode: 503, statusMessage: 'Sign-in is unavailable right now. Try again shortly.' })
  }
})
