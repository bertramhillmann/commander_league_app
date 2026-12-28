import { clearPlayerSessionCookie, deletePlayerSessionByHash, getPlayerSession, noStore } from '~/server/utils/playerAuth'

export default defineEventHandler(async (event) => {
  noStore(event)
  const session = getPlayerSession(event)
  if (session) await deletePlayerSessionByHash(session.tokenHash)
  clearPlayerSessionCookie(event)
  return { ok: true }
})
