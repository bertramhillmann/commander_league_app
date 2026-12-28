import { noStore, requireAdminSession, revokePlayerSessions } from '../../../../utils/playerAuth'
import { generateTemporaryPassword, hashPassword } from '../../../../utils/passwords'
import { Player } from '../../../../models/Player'
import { PlayerCredential } from '../../../../models/PlayerCredential'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'

/**
 * Gives a player a temporary password they must change at their next sign-in,
 * and ends all their sessions. The password is returned once and stored only
 * as a hash. Admins only.
 */
export default defineEventHandler(async (event) => {
  noStore(event)
  const admin = requireAdminSession(event)
  const nameKey = normalizeDeckIdentityKey(getRouterParam(event, 'playerName', { decode: true }) ?? '')
  const player = nameKey ? await Player.findOne({ nameKey }).select('name').lean() : null
  if (!player) throw createError({ statusCode: 404, statusMessage: 'Player not found' })

  const temporaryPassword = generateTemporaryPassword()
  await PlayerCredential.updateOne(
    { nameKey },
    { $set: { passwordHash: await hashPassword(temporaryPassword), mustChangePassword: true, passwordChangedAt: new Date() } },
    { upsert: true },
  )
  await revokePlayerSessions(nameKey)
  console.info(`[Auth] ${admin.user} reset the password of ${player.name}`)
  return { ok: true, name: player.name, temporaryPassword }
})
