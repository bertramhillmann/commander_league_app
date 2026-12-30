import { snowflake, type Config } from './config'

export class Failure extends Error {
  constructor(message: string, public status = 0, public code = 0, public delay = 0) { super(message) }
}
export function check(value: unknown, message: string): asserts value {
  if (!value) throw new Failure(message)
}

export function adapter(c: Config, transport = fetch) {
  let resume = 0
  async function request(path: string, method = 'GET', data?: unknown, bearer?: string) {
    check(/^\/[a-z0-9@_/-]+$/.test(path) && !path.includes('//'), 'Invalid API route')
    if (resume > Date.now()) throw new Failure('Rate limited', 429, 0, resume - Date.now())
    const form = data instanceof URLSearchParams
    try {
      const response = await transport('https://discord.com/api/v10' + path, {
        method, redirect: 'error', signal: AbortSignal.timeout(6000),
        headers: form ? {} : { Authorization: bearer ? 'Bearer ' + bearer : 'Bot ' + c.token, 'Content-Type': 'application/json' },
        body: form ? data : JSON.stringify(data),
      })
      const body = response.status === 204 ? null : await response.json().catch(() => null)
      if (!response.ok) {
        const delay = response.status === 429 ? Math.ceil(1000 * (Number(body?.retry_after || response.headers.get('retry-after')) || 5)) : 0
        if (delay) resume = Date.now() + delay
        throw new Failure(method + ' ' + path.replace(/\d+/g, ':id') + ' HTTP ' + response.status, response.status, body?.code, delay)
      }
      check(response.status === 204 || body, 'Unknown response')
      return body
    } catch (e) {
      if (e instanceof Failure) throw e
      throw new Failure('Discord unreachable')
    }
  }
  const guild = '/guilds/' + c.guild
  async function member(id: string) {
    check(snowflake(id), 'Invalid member')
    try {
      const m = await request(guild + '/members/' + id)
      check(m?.user?.id === id && Array.isArray(m.roles), 'Unexpected member')
      return m
    } catch (e) {
      if (e instanceof Failure && e.status === 404 && e.code === 10007) return null
      throw e
    }
  }
  async function application() {
    check(c.app && c.token, 'Bot not configured')
    const app = await request('/applications/@me')
    check(app.id === c.app && (!app.bot || app.bot.id === c.app), 'Wrong application')
    return app
  }
  async function server() {
    await application()
    check(c.guild, 'Guild not configured')
    const g = await request(guild)
    check(g.id === c.guild && Array.isArray(g.roles), 'Wrong guild')
    const bot = await member(c.app)
    check(bot?.user.bot, 'Bot missing')
    return { g, bot }
  }
  return { request, member, application, server, guild, c }
}
export type Api = ReturnType<typeof adapter>
