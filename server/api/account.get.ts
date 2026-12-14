import { findPlayerLogin, noStore, requirePlayerSession } from '../utils/playerAuth'
import { Player } from '../models/Player'
import { PlayerCredential } from '../models/PlayerCredential'

/** The signed-in player's own account. Never includes a password or hash. */
export default defineEventHandler(async (event) => {
  noStore(event)
  const session = requirePlayerSession(event)
  const [player, credential] = await Promise.all([
    Player.findOne({ nameKey: session.userKey }).select('name displayName').lean(),
    PlayerCredential.findOne({ nameKey: session.userKey }).select('mustChangePassword passwordChangedAt').lean(),
  ])
  return {
    user: session.user,
    displayName: player?.displayName ?? '',
    hasDatabasePassword: Boolean(credential),
    hasSharedPassword: Boolean(findPlayerLogin(useRuntimeConfig(event).playerLogins, session.user)),
    mustChangePassword: Boolean(credential?.mustChangePassword),
    passwordChangedAt: credential?.passwordChangedAt?.toISOString() ?? null,
  }
})
