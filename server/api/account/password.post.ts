import {
  assertLoginAllowed, clearLoginFailures, noStore, recordLoginFailure, requirePlayerSession, revokePlayerSessions,
} from '../../utils/playerAuth'
import { hashPassword, passwordProblem } from '../../utils/passwords'
import { checkPlayerPassword } from '../../utils/playerAccounts'
import { PlayerCredential } from '../../models/PlayerCredential'

/**
 * Changes the signed-in player's own password. Needs the current one (database
 * or env); ends every other session of the player, keeping this one.
 */
export default defineEventHandler(async (event) => {
  noStore(event)
  const session = requirePlayerSession(event)
  const body = await readBody<{ currentPassword?: unknown, newPassword?: unknown, repeatPassword?: unknown }>(event).catch(() => null)
  const { currentPassword, newPassword, repeatPassword } = body ?? {}

  const problem = passwordProblem(newPassword)
  if (problem) throw createError({ statusCode: 400, statusMessage: problem })
  if (newPassword !== repeatPassword) throw createError({ statusCode: 400, statusMessage: 'The new passwords do not match.' })

  // Guessing the current password from a stolen session counts like failed logins.
  assertLoginAllowed(event, session.user)
  if (!await checkPlayerPassword(session.user, currentPassword, useRuntimeConfig(event).playerLogins)) {
    recordLoginFailure(event, session.user)
    throw createError({ statusCode: 403, statusMessage: 'Your current password is not correct.' })
  }
  clearLoginFailures(event, session.user)

  await PlayerCredential.updateOne(
    { nameKey: session.userKey },
    { $set: { passwordHash: await hashPassword(newPassword as string), mustChangePassword: false, passwordChangedAt: new Date() } },
    { upsert: true },
  )
  await revokePlayerSessions(session.userKey, session.tokenHash)
  return { ok: true }
})
