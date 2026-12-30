import { scheduleRole } from '../../discord/roles'
import { findPlayerLogin, noStore, parsePlayerLogins, requireAdminSession } from '../../utils/playerAuth'
import { generateTemporaryPassword, hashPassword } from '../../utils/passwords'
import { Player } from '../../models/Player'
import { PlayerCredential } from '../../models/PlayerCredential'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import { displayNameProblem, impersonationKey, normalizeDisplayName } from '~/utils/displayNames'
import { formatPlayerName } from '~/utils/playerNames'

const TAKEN = 'Another player already uses this name or one too close to it.'

/**
 * Adds a player with a temporary password they must change at their first
 * sign-in. The password is returned once and stored only as a hash. Admins only.
 */
export default defineEventHandler(async (event) => {
  noStore(event)
  const admin = requireAdminSession(event)
  const body = await readBody<{ name?: unknown }>(event).catch(() => null)
  const raw = typeof body?.name === 'string' ? normalizeDisplayName(body.name) : ''
  if (!raw) throw createError({ statusCode: 400, statusMessage: 'Enter a login name.' })
  const problem = displayNameProblem(raw)
  if (problem) throw createError({ statusCode: 400, statusMessage: problem })

  const playerLogins = useRuntimeConfig(event).playerLogins
  // A player from playerLogins keeps the spelling given there.
  const name = findPlayerLogin(playerLogins, raw)?.username ?? formatPlayerName(raw)
  const nameKey = normalizeDeckIdentityKey(name)
  const key = impersonationKey(name)

  const others = await Player.find({}).select('name nameKey displayName').lean()
  if (others.some(other => other.nameKey === nameKey)) {
    throw createError({ statusCode: 409, statusMessage: `${name} already exists.` })
  }
  const envNames = Object.values(parsePlayerLogins(playerLogins))
    .map(entry => entry.username)
    .filter(username => normalizeDeckIdentityKey(username) !== nameKey)
  const taken = others.some(other => impersonationKey(other.name) === key || (other.displayName && impersonationKey(other.displayName) === key))
    || envNames.some(username => impersonationKey(username) === key)
  if (taken) throw createError({ statusCode: 409, statusMessage: TAKEN })

  try {
    await Player.create({ name, nameKey, purchases: [] })
  } catch (error) {
    if ((error as { code?: number })?.code === 11000) throw createError({ statusCode: 409, statusMessage: `${name} already exists.` })
    throw error
  }

  const temporaryPassword = generateTemporaryPassword()
  await PlayerCredential.updateOne(
    { nameKey },
    { $set: { passwordHash: await hashPassword(temporaryPassword), mustChangePassword: true, passwordChangedAt: new Date() } },
    { upsert: true },
  )
  scheduleRole(nameKey)
  console.info(`[Auth] ${admin.user} added the player ${name}`)
  return { ok: true, name, temporaryPassword }
})
