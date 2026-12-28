import { createHash, randomBytes } from 'node:crypto'
import type { H3Event } from 'h3'
import { createError, getCookie, getRequestIP, setCookie, setResponseHeader } from 'h3'
import { Session } from '../models/Session'
import { connectToDatabase } from './mongoose'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'

export type PlayerLoginEntry = {
  username: string
  password: string
}

/** The signed-in player of a request or socket. */
export type PlayerSession = {
  /** Internal player name: the key for URLs, API params and admin checks. */
  user: string
  userKey: string
  tokenHash: string
  expiresAt: number
}

type CachedSession = PlayerSession & { lastUsedAt: number, verifiedAt: number }

const SESSION_COOKIE = 'cmd_auth_session'
const SESSION_TTL_MS = 60 * 24 * 60 * 60 * 1000
// Using a session extends it, but writes to MongoDB at most once a day.
const SESSION_TOUCH_MS = 24 * 60 * 60 * 1000
// How long a session read from MongoDB is trusted before it is read again.
const SESSION_RECHECK_MS = 60 * 1000
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{32,128}$/

// Sessions this process has seen, by token hash. Logout, password changes and
// resets remove entries here too, so open sockets notice right away.
const sessionCache = new Map<string, CachedSession>()

// ── Env accounts ─────────────────────────────────────────────────────────────

export function parsePlayerLogins(raw: string | undefined) {
  const logins: Record<string, PlayerLoginEntry> = {}
  if (!raw) return logins

  const bodyMatch = raw.match(/\[(.*)\]/s)
  const body = bodyMatch?.[1] ?? raw

  for (const line of body.split(/\r?\n/)) {
    const trimmed = line.trim().replace(/,$/, '')
    if (!trimmed || trimmed === '[' || trimmed === ']') continue

    const separatorIndex = trimmed.indexOf(':')
    if (separatorIndex === -1) continue

    const username = trimmed.slice(0, separatorIndex).trim()
    const password = trimmed.slice(separatorIndex + 1).trim()
    if (!username || !password) continue

    logins[username.toLowerCase()] = {
      username,
      password,
    }
  }

  return logins
}

/** The env (`playerLogins`) entry whose name matches, case-insensitively. */
export function findPlayerLogin(raw: string | undefined, username: string) {
  const key = normalizeDeckIdentityKey(username)
  if (!key) return null
  return Object.values(parsePlayerLogins(raw)).find(entry => normalizeDeckIdentityKey(entry.username) === key) ?? null
}

// ── Tokens ───────────────────────────────────────────────────────────────────

export function hashSessionToken(token: string) {
  return createHash('sha256').update(token, 'utf8').digest('base64url')
}

function cookieValue(cookieHeader: string | null | undefined, name: string) {
  const entry = (cookieHeader ?? '').split(';').map(value => value.trim())
    .find(value => value.startsWith(name + '='))
  if (!entry) return undefined
  try {
    return decodeURIComponent(entry.slice(name.length + 1))
  } catch {
    return undefined
  }
}

export function bearerTokenFromHeaders(headers: Headers) {
  const match = (headers.get('authorization') ?? '').match(/^Bearer\s+(\S+)\s*$/i)
  return match?.[1]
}

export function cookieTokenFromHeaders(headers: Headers) {
  return cookieValue(headers.get('cookie'), SESSION_COOKIE) || undefined
}

/**
 * The session token a request carries: `Authorization: Bearer <token>` (app)
 * or the session cookie (website). Used by every endpoint and both sockets.
 */
export function sessionTokenFromHeaders(headers: Headers) {
  return bearerTokenFromHeaders(headers) ?? cookieTokenFromHeaders(headers)
}

// ── Sessions ─────────────────────────────────────────────────────────────────

function pruneSessionCache(now = Date.now()) {
  for (const [hash, session] of sessionCache) {
    if (session.expiresAt <= now) sessionCache.delete(hash)
  }
}

export async function createPlayerSession(username: string) {
  await connectToDatabase()
  pruneSessionCache()

  const user = username.trim()
  const token = randomBytes(32).toString('base64url')
  const tokenHash = hashSessionToken(token)
  const now = Date.now()
  const expiresAt = now + SESSION_TTL_MS
  const userKey = normalizeDeckIdentityKey(user)

  await Session.create({
    tokenHash, user, userKey,
    createdAt: new Date(now), lastUsedAt: new Date(now), expiresAt: new Date(expiresAt),
  })
  sessionCache.set(tokenHash, { user, userKey, tokenHash, expiresAt, lastUsedAt: now, verifiedAt: now })

  return {
    token,
    tokenHash,
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
  }
}

/** The session a raw token belongs to, read from MongoDB (briefly cached). */
export async function resolvePlayerSession(token: string | undefined | null): Promise<PlayerSession | null> {
  if (!token || !TOKEN_PATTERN.test(token)) return null
  const tokenHash = hashSessionToken(token)
  const now = Date.now()

  let session = sessionCache.get(tokenHash)
  if (!session || session.expiresAt <= now || now - session.verifiedAt > SESSION_RECHECK_MS) {
    await connectToDatabase()
    const stored = await Session.findOne({ tokenHash, expiresAt: { $gt: new Date(now) } })
      .select('user userKey lastUsedAt expiresAt')
      .lean()
    if (!stored) {
      sessionCache.delete(tokenHash)
      return null
    }
    session = {
      user: stored.user,
      userKey: stored.userKey,
      tokenHash,
      expiresAt: stored.expiresAt.getTime(),
      lastUsedAt: stored.lastUsedAt.getTime(),
      verifiedAt: now,
    }
    sessionCache.set(tokenHash, session)
  }

  if (now - session.lastUsedAt > SESSION_TOUCH_MS) {
    const expiresAt = now + SESSION_TTL_MS
    session.lastUsedAt = now
    session.expiresAt = expiresAt
    await Session.updateOne({ tokenHash }, { $set: { lastUsedAt: new Date(now), expiresAt: new Date(expiresAt) } })
  }

  return { user: session.user, userKey: session.userKey, tokenHash, expiresAt: session.expiresAt }
}

/** Synchronous check for open sockets: the session has not ended in this process. */
export function isSessionHashLive(tokenHash: unknown) {
  if (typeof tokenHash !== 'string') return false
  const session = sessionCache.get(tokenHash)
  return Boolean(session && session.expiresAt > Date.now())
}

export async function deletePlayerSessionByHash(tokenHash: string) {
  sessionCache.delete(tokenHash)
  await connectToDatabase()
  await Session.deleteOne({ tokenHash })
}

/** Ends every session of a player, except the one given (the player's current device). */
export async function revokePlayerSessions(userKey: string, exceptTokenHash?: string) {
  for (const [hash, session] of sessionCache) {
    if (session.userKey === userKey && hash !== exceptTokenHash) sessionCache.delete(hash)
  }
  await connectToDatabase()
  await Session.deleteMany({
    userKey,
    ...(exceptTokenHash ? { tokenHash: { $ne: exceptTokenHash } } : {}),
  })
}

/** Which of these sessions of a player have not ended. */
export async function liveSessionHashes(userKey: string, tokenHashes: string[]) {
  return new Set<string>(await Session.distinct('tokenHash', {
    tokenHash: { $in: tokenHashes }, userKey, expiresAt: { $gt: new Date() },
  }))
}

// ── Requests ─────────────────────────────────────────────────────────────────

/** Resolves the request's session once; server/middleware/session.ts calls this for /api. */
export async function loadRequestSession(event: H3Event) {
  if (event.context.playerSessionLoaded) return event.context.playerSession as PlayerSession | null
  const token = sessionTokenFromHeaders(event.headers)
  // Handlers behind a session query MongoDB right away: connect once here.
  if (token) await connectToDatabase()
  const session = token ? await resolvePlayerSession(token) : null
  event.context.playerSession = session
  event.context.playerSessionLoaded = true
  return session
}

/** The signed-in player of an /api request, or null. */
export function getPlayerSession(event: H3Event): PlayerSession | null {
  return (event.context.playerSession as PlayerSession | null | undefined) ?? null
}

export function requirePlayerSession(event: H3Event): PlayerSession {
  const session = getPlayerSession(event)
  if (!session) throw createError({ statusCode: 401, statusMessage: 'Authentication required' })
  return session
}

export function requireAdminSession(event: H3Event): PlayerSession {
  const session = requirePlayerSession(event)
  if (!isAdminUser(useRuntimeConfig(event).admins, session.user)) {
    throw createError({ statusCode: 403, statusMessage: 'Admin access required' })
  }
  return session
}

/** Auth answers must never be cached by a browser, proxy or app web view. */
export function noStore(event: H3Event) {
  setResponseHeader(event, 'Cache-Control', 'no-store')
  setResponseHeader(event, 'Pragma', 'no-cache')
}

export function setPlayerSessionCookie(event: H3Event, token: string, maxAge: number) {
  setCookie(event, SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge,
  })
}

export function clearPlayerSessionCookie(event: H3Event) {
  if (!getCookie(event, SESSION_COOKIE)) return
  setCookie(event, SESSION_COOKIE, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  })
}

// ── Login throttle ───────────────────────────────────────────────────────────

const THROTTLE_WINDOW_MS = 15 * 60 * 1000
const MAX_FAILURES_PER_NAME = 5
const MAX_FAILURES_PER_IP = 20
const failures = new Map<string, number[]>()

function recentFailures(key: string, now: number) {
  const list = (failures.get(key) ?? []).filter(at => now - at < THROTTLE_WINDOW_MS)
  if (list.length) failures.set(key, list)
  else failures.delete(key)
  return list
}

function throttleKeys(event: H3Event, username: string) {
  const ip = getRequestIP(event, { xForwardedFor: true }) ?? 'unknown'
  return { name: 'name:' + normalizeDeckIdentityKey(username), ip: 'ip:' + ip }
}

/** Throws 429 while a name or an address has too many recent failed logins. */
export function assertLoginAllowed(event: H3Event, username: string) {
  const now = Date.now()
  const keys = throttleKeys(event, username)
  const byName = recentFailures(keys.name, now)
  const byIp = recentFailures(keys.ip, now)
  const blockedUntil = Math.max(
    byName.length >= MAX_FAILURES_PER_NAME ? byName[byName.length - MAX_FAILURES_PER_NAME]! + THROTTLE_WINDOW_MS : 0,
    byIp.length >= MAX_FAILURES_PER_IP ? byIp[byIp.length - MAX_FAILURES_PER_IP]! + THROTTLE_WINDOW_MS : 0,
  )
  if (blockedUntil <= now) return
  const minutes = Math.max(1, Math.ceil((blockedUntil - now) / 60_000))
  setResponseHeader(event, 'Retry-After', Math.ceil((blockedUntil - now) / 1000))
  throw createError({
    statusCode: 429,
    statusMessage: `Too many failed sign-ins. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`,
  })
}

export function recordLoginFailure(event: H3Event, username: string) {
  const now = Date.now()
  // Keep the map small: forget everything older than the window now and then.
  if (failures.size > 5000) {
    for (const key of [...failures.keys()]) recentFailures(key, now)
  }
  const keys = throttleKeys(event, username)
  for (const key of [keys.name, keys.ip]) failures.set(key, [...recentFailures(key, now), now])
}

export function clearLoginFailures(event: H3Event, username: string) {
  failures.delete(throttleKeys(event, username).name)
}

// ── Admins ───────────────────────────────────────────────────────────────────

export function resolvePlayerUsername(raw: string | undefined, username: string) {
  return findPlayerLogin(raw, username)?.username ?? capitalizePlayerName(username)
}

export function parseAdmins(raw: string | undefined): string[] {
  if (!raw) return []
  const bodyMatch = raw.match(/\[(.*)\]/s)
  const body = bodyMatch?.[1] ?? raw
  return body
    .split(/[,\s\r\n]+/)
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
}

export function isAdminUser(raw: string | undefined, username: string): boolean {
  const admins = parseAdmins(raw)
  return admins.includes(username.trim().toLowerCase())
}

function capitalizePlayerName(name: string) {
  const trimmed = name.trim()
  if (!trimmed) return trimmed
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1)
}
