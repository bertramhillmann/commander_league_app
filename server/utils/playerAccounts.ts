import { Player } from '../models/Player'
import { PlayerCredential } from '../models/PlayerCredential'
import { findPlayerLogin, parsePlayerLogins } from './playerAuth'
import { safeStringEqual, verifyPassword } from './passwords'
import { publishToAll } from './realtime'
import { displayNameProblem, impersonationKey, normalizeDisplayName } from '~/utils/displayNames'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'

/** Internal name → display name, for every player that has one. */
export async function listDisplayNames() {
  const players = await Player.find({ displayName: { $type: 'string', $ne: '' } })
    .select('name displayName')
    .lean()
  return players.map(player => ({ name: player.name, displayName: player.displayName as string }))
}

/**
 * Sets (or with an empty value clears) a player's display name. It must not
 * look like any other player's display name or internal name.
 */
export async function setPlayerDisplayName(nameKey: string, raw: unknown, playerLogins: string | undefined) {
  if (typeof raw !== 'string') throw createError({ statusCode: 400, statusMessage: 'Enter a display name.' })
  const displayName = normalizeDisplayName(raw)
  const problem = displayNameProblem(displayName)
  if (problem) throw createError({ statusCode: 400, statusMessage: problem })

  const player = await Player.findOne({ nameKey }).select('name').lean()
  if (!player) throw createError({ statusCode: 404, statusMessage: 'Player not found' })

  if (!displayName) {
    await Player.updateOne({ nameKey }, { $unset: { displayName: 1, displayNameKey: 1 } })
  } else {
    const key = impersonationKey(displayName)
    const others = await Player.find({ nameKey: { $ne: nameKey } }).select('name displayName').lean()
    const envNames = Object.values(parsePlayerLogins(playerLogins))
      .map(entry => entry.username)
      .filter(name => normalizeDeckIdentityKey(name) !== nameKey)
    const taken = others.some(other => impersonationKey(other.name) === key || (other.displayName && impersonationKey(other.displayName) === key))
      || envNames.some(name => impersonationKey(name) === key)
    if (taken) throw createError({ statusCode: 409, statusMessage: 'Another player already uses this name or one too close to it.' })

    try {
      await Player.updateOne({ nameKey }, { $set: { displayName, displayNameKey: key } })
    } catch (error) {
      if ((error as { code?: number })?.code === 11000) {
        throw createError({ statusCode: 409, statusMessage: 'Another player already uses this name or one too close to it.' })
      }
      throw error
    }
  }

  publishToAll({ version: 1, type: 'player.renamed', data: { name: player.name, displayName: displayName || null } })
  return { name: player.name, displayName: displayName || null }
}

/** The player's database password or the league organiser's env one. */
export async function checkPlayerPassword(user: string, password: unknown, playerLogins: string | undefined) {
  if (typeof password !== 'string' || !password) return false
  const credential = await PlayerCredential.findOne({ nameKey: normalizeDeckIdentityKey(user) }).select('passwordHash').lean()
  let valid = credential ? await verifyPassword(password, credential.passwordHash) : false
  const envLogin = findPlayerLogin(playerLogins, user)
  if (envLogin && safeStringEqual(password, envLogin.password)) valid = true
  return valid
}
