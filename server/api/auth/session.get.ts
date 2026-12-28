import { getPlayerSession, isAdminUser, noStore } from '~/server/utils/playerAuth'
import { Player } from '~/server/models/Player'
import { PlayerCredential } from '~/server/models/PlayerCredential'

export default defineEventHandler(async (event) => {
  noStore(event)
  const config = useRuntimeConfig()
  const session = getPlayerSession(event)
  if (!session) {
    return { authenticated: false, user: null, displayName: null, isAdmin: false, mustChangePassword: false }
  }

  // The middleware already connected to MongoDB to read the session.
  const [player, credential] = await Promise.all([
    Player.findOne({ nameKey: session.userKey }).select('displayName').lean(),
    PlayerCredential.findOne({ nameKey: session.userKey }).select('mustChangePassword').lean(),
  ])

  return {
    authenticated: true,
    user: session.user,
    displayName: player?.displayName || session.user,
    isAdmin: isAdminUser(config.admins, session.user),
    mustChangePassword: Boolean(credential?.mustChangePassword),
  }
})
