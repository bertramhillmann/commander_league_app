import { noStore, parsePlayerLogins, requireAdminSession } from '../../utils/playerAuth'
import { Player } from '../../models/Player'
import { PlayerCredential } from '../../models/PlayerCredential'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'

/** Every player with login name, display name and password state. Admins only. */
export default defineEventHandler(async (event) => {
  noStore(event)
  requireAdminSession(event)
  const [players, credentials] = await Promise.all([
    Player.find({}).select('name nameKey displayName dormant dormantSince').sort({ name: 1 }).lean(),
    PlayerCredential.find({}).select('nameKey mustChangePassword passwordChangedAt').lean(),
  ])
  const byKey = new Map(credentials.map(credential => [credential.nameKey, credential]))
  const envKeys = new Set(Object.values(parsePlayerLogins(useRuntimeConfig(event).playerLogins))
    .map(entry => normalizeDeckIdentityKey(entry.username)))
  return players.map((player) => {
    const credential = byKey.get(player.nameKey)
    return {
      name: player.name,
      displayName: player.displayName ?? '',
      dormant: Boolean(player.dormant),
      dormantSince: player.dormantSince?.toISOString() ?? null,
      hasDatabasePassword: Boolean(credential),
      hasSharedPassword: envKeys.has(player.nameKey),
      mustChangePassword: Boolean(credential?.mustChangePassword),
      passwordChangedAt: credential?.passwordChangedAt?.toISOString() ?? null,
    }
  })
})
