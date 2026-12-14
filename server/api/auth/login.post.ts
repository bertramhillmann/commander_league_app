import {
  assertLoginAllowed,
  clearLoginFailures,
  clearPlayerSessionCookie,
  createPlayerSession,
  findPlayerLogin,
  noStore,
  recordLoginFailure,
  setPlayerSessionCookie,
} from '~/server/utils/playerAuth'
import { safeStringEqual, verifyAgainstNothing, verifyPassword, PASSWORD_MAX_LENGTH } from '~/server/utils/passwords'
import { connectToDatabase } from '~/server/utils/mongoose'
import { ensurePlayerExists } from '~/server/utils/playerData'
import { Player } from '~/server/models/Player'
import { PlayerCredential } from '~/server/models/PlayerCredential'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'

export default defineEventHandler(async (event) => {
  noStore(event)
  const body = await readBody<{ username?: unknown; password?: unknown }>(event).catch(() => null)
  const username = typeof body?.username === 'string' ? body.username.trim() : ''
  const password = typeof body?.password === 'string' ? body.password : ''

  if (!username || !password || username.length > 100 || password.length > PASSWORD_MAX_LENGTH) {
    throw createError({ statusCode: 400, statusMessage: 'Username and password are required' })
  }

  assertLoginAllowed(event, username)

  const config = useRuntimeConfig(event)
  const nameKey = normalizeDeckIdentityKey(username)
  await connectToDatabase()

  const envLogin = findPlayerLogin(config.playerLogins, username)
  const [player, credential] = await Promise.all([
    Player.findOne({ nameKey }).select('name displayName').lean(),
    PlayerCredential.findOne({ nameKey }).select('passwordHash mustChangePassword').lean(),
  ])

  // Either password works: the database one, or the league organiser's env one.
  let valid = false
  if (credential && player) valid = await verifyPassword(password, credential.passwordHash)
  else await verifyAgainstNothing(password)
  if (envLogin && safeStringEqual(password, envLogin.password)) valid = true

  if (!valid) {
    recordLoginFailure(event, username)
    clearPlayerSessionCookie(event)
    throw createError({ statusCode: 401, statusMessage: 'Invalid username or password' })
  }

  clearLoginFailures(event, username)
  // The env entry fixes the spelling of the internal name; database-only players keep theirs.
  const canonicalUsername = envLogin?.username ?? player!.name
  const stored = envLogin ? await ensurePlayerExists(canonicalUsername) : player
  const session = await createPlayerSession(canonicalUsername)
  setPlayerSessionCookie(event, session.token, session.maxAge)

  return {
    ok: true,
    user: canonicalUsername,
    displayName: stored?.displayName || canonicalUsername,
    mustChangePassword: Boolean(credential?.mustChangePassword),
    token: session.token,
  }
})
