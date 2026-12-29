import { connectToDatabase } from '../utils/mongoose'
import { assertFirstGameDeadline } from '../utils/firstGameDeadline'
import { readGameEntry, saveGameEntry } from '../utils/gameEntry'
import { submitPendingGame } from '../utils/pendingGames'
import { isAdminUser, requirePlayerSession } from '../utils/playerAuth'

/**
 * Enters a paper game. An admin's game counts at once; any other player's game
 * waits for an admin's approval (see server/utils/pendingGames).
 */
export default defineEventHandler(async (event) => {
  const session = requirePlayerSession(event)
  const entry = readGameEntry(await readBody(event), session.user)

  await connectToDatabase()
  // After "First Game Until", only players who joined by then can play.
  await assertFirstGameDeadline(entry.players.map((player) => player.name), entry.date.getTime())

  if (!isAdminUser(useRuntimeConfig().admins, session.user)) {
    return { ok: true, pending: true as const, id: await submitPendingGame(entry, session.user) }
  }
  return { ok: true, pending: false as const, gameId: await saveGameEntry(entry) }
})
