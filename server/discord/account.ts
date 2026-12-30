import { randomBytes, createHash, randomUUID } from 'node:crypto'
import { createError, getHeader, type H3Event } from 'h3'
import { Player } from '../models/Player'
import { Session } from '../models/Session'
import { noStore, requirePlayerSession } from '../utils/playerAuth'
import { config as c, enabled, snowflake } from './config'
import { check } from './api'
import { policy } from './permissions'
import { consent, joinIfAbsent } from './consent'
import { statusDiagnostic, type StatusStep } from './diagnostics'
import { api, assertTarget, db, event, free, identity, lease, now, prepare, release } from './store'

export async function account(e: H3Event, mutation = false, trace?: (step: StatusStep) => void) {
  noStore(e)
  trace?.('session')
  const s = requirePlayerSession(e)
  if (mutation && (getHeader(e,'x-discord-action') !== 'account' || !c.callback || getHeader(e,'origin') !== new URL(c.callback).origin)) throw createError({ statusCode: 403 })
  trace?.('configuration')
  if (!enabled) throw createError({ statusCode: 503 })
  trace?.('player')
  const player = await Player.findOne({ nameKey: s.userKey }).select('name displayName dormant').lean()
  if (!player) throw createError({ statusCode: 403 })
  trace?.('session-store')
  if (!await Session.exists({ tokenHash: s.tokenHash, userKey: s.userKey, expiresAt: { $gt: new Date() } })) throw createError({ statusCode: 403 })
  trace?.('indexes')
  await prepare()
  trace?.('link')
  const link = await db().links.findOne({ key: s.userKey })
  if (link) assertTarget(link)
  return { s, player, link }
}

export async function status(e: H3Event) {
  let step: StatusStep = 'session'
  const trace = (value: StatusStep) => { step = value }
  const report = (error: unknown) => console.warn(statusDiagnostic(step,error,c))
  const { player, link } = await account(e,false,trace).catch(error => {
    if (step !== 'session' || e.headers.has('cookie') || e.headers.has('authorization')) report(error)
    throw error
  })
  trace('application')
  await api.application().catch(error => { report(error); throw error })
  const base = { username: link?.username, inactive: !!player.dormant, sync: link?.error ? 'Retrying role check' : link?.status }
  const oauth = !!(c.callback && c.secret)
  if (!oauth) console.warn('[Discord] OAuth missing or invalid', !c.callback ? 'discordRedirectUri' : '', !c.secret ? 'discordClientSecret' : '')
  try {
    trace('guild')
    const server = await api.server()
    trace('permissions')
    const join = oauth && policy(c,server).join
    trace('membership')
    const m = link && await api.member(link._id)
    const state = !link ? 'unlinked' : !m ? 'absent' : m.pending ? 'screening' : 'connected'
    trace('sync')
    if (link && (now() - (link.checked || 0) > 60000) && !link.error) await db().links.updateOne({ _id: link._id }, { $min: { due: now() } })
    return { ...base, state, guild: server.g.name, action: !link ? join ? 'both' : oauth ? 'link' : null : !m && join ? 'join' : null }
  } catch (error) {
    report(error)
    return { ...base, state: 'unknown', action: !link && oauth ? 'link' : null }
  }
}

export async function start(e: H3Event, action: unknown) {
  const { s, link } = await account(e,true)
  const { attempts, links } = db()
  if (action === 'disconnect' && link) {
    const result = await links.updateOne({ _id: link._id, version: link.version, key: s.userKey, 'rooms.0': { $exists: false }, ...free() }, {
      $unset: { key: '' }, $set: { due: now(), version: randomUUID() },
      $push: { events: event('Discord Account Unlinked',link.name + ' · Link removed',0xdca448) },
    })
    check(result.modifiedCount, 'Account busy')
    return {}
  }
  check(action === 'both' || action === 'join' || action === 'link','Invalid action')
  check((await status(e)).action === action && !!link === (action === 'join'), 'Unavailable')
  const state = randomBytes(32).toString('base64url')
  const verifier = randomBytes(48).toString('base64url')
  await attempts.insertOne({ _id: state, key: s.userKey, session: s.tokenHash, action, version: link?.version,
    target: identity(c), callback: c.callback, verifier, expires: new Date(now()+300000) })
  return { url: 'https://discord.com/oauth2/authorize?' + new URLSearchParams({
    client_id: c.app, redirect_uri: c.callback, response_type: 'code', state, prompt: 'consent',
    scope: action === 'link' ? 'identify' : 'identify guilds.join',
    code_challenge_method: 'S256', code_challenge: createHash('sha256').update(verifier).digest('base64url'),
  }) }
}

export async function complete(e: H3Event, state: unknown, code: unknown) {
  const { s } = await account(e)
  check(typeof state === 'string', 'Missing state')
  const { attempts, links } = db()
  const a = await attempts.findOneAndDelete({ _id: state, session: s.tokenHash, key: s.userKey,
    callback: c.callback, target: identity(c), expires: { $gt: new Date() } })
  check(a && typeof code === 'string' && code && c.secret && c.callback,'Expired')
  await api.application()
  const token = await api.request('/oauth2/token','POST',new URLSearchParams({
    grant_type: 'authorization_code', client_id: c.app, client_secret: c.secret, redirect_uri: c.callback, code, code_verifier: a.verifier,
  }))
  check(token.access_token && typeof token.scope === 'string', 'Missing scope')
  const user = await api.request('/users/@me','GET',undefined,token.access_token)
  check(snowflake(user.id) && user.username && !user.bot,'Invalid identity')
  const { player, link } = await account(e)
  const join = consent(a.action,token.scope,link?._id,user.id)
  const lock = lease()
  if (a.action === 'join') {
    check(link && link.version === a.version && link._id === user.id,'Wrong account')
    check((await links.updateOne({ _id: user.id, version: a.version, ...free() }, { $set: lock })).matchedCount,'Busy')
  } else {
    check(!link,'Already linked')
    const name = player.displayName || player.name
    await links.updateOne({ _id: user.id, key: { $exists: false }, target: a.target, ...free() }, {
      $set: { ...lock, key: s.userKey, name, username: user.username, version: randomUUID(), due: now(), status: 'Checking role' },
      $unset: { checked: '', error: '' },
      $push: { events: event('Discord Account Linked',name + ' · Discord account verified') },
    }, { upsert: true })
  }
  try {
    if (join) await joinIfAbsent(api,user.id,token.access_token,
      async () => (await account(e)).link?.lease === lock.lease && now() < lock.until)
  } finally {
    await links.updateOne({ _id: user.id, lease: lock.lease }, { $unset: release, $set: { due: now() } })
  }
}
