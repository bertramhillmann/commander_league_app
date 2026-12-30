import { readFileSync } from 'node:fs'
import { parseEnv } from 'node:util'

export function snowflake(value: unknown): value is string {
  return typeof value === 'string' && /^[1-9]\d{0,19}$/.test(value) && BigInt(value) <= BigInt('18446744073709551615')
}

export function configuration(env: NodeJS.ProcessEnv) {
  const ids = {
    guild: env.discordGuildId || '', app: env.discordApplicationId || '',
    arena: env.discordArenaCategoryId || '', member: env.discordMemberRoleId || '',
    judge: env.discordJudgeRoleId || '', log: env.discordLogChannelId || '',
    reader: env.discordTechnicalAdminRoleId || null,
  }
  const values = Object.values(ids)
  for (const key of Object.keys(ids) as (keyof typeof ids)[]) {
    const value = ids[key]
    if (value !== null && (!snowflake(value) || values.filter(v => v === value).length !== 1)) ids[key] = ''
  }
  const redirect = env.discordRedirectUri || ''
  const url = URL.canParse(redirect) ? new URL(redirect) : null
  const callback = url && (url.protocol === 'https:' || (url.protocol === 'http:' && ['localhost','127.0.0.1'].includes(url.hostname)))
    && redirect === url.origin + '/api/discord/callback' ? redirect : ''
  return Object.freeze({ ...ids, callback, token: env.discordBotToken || '', secret: env.discordClientSecret || '' })
}
export type Config = ReturnType<typeof configuration>
// PM2 may start Nitro from a different working directory. Resolve the file
// from the deployed module, regardless of Nitro's chunk layout. Source imports
// (tests and the operator CLI) never implicitly load the project's credentials.
export function runtimeConfiguration(env: NodeJS.ProcessEnv, moduleUrl: string,
  read = (file: URL) => readFileSync(file, 'utf8')) {
  const marker = '/.output/server/'
  const index = moduleUrl.lastIndexOf(marker)
  if (index < 0 || !moduleUrl.startsWith('file:')) return configuration(env)
  try {
    const file = new URL(moduleUrl.slice(0, index) + '/.env')
    const values = parseEnv(read(file))
    // Only configuration() consumes these values. Never mutate process.env.
    return configuration({ ...values, ...env })
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      console.warn('[Discord] Could not read the project .env file. Using process variables only.')
    }
    return configuration(env)
  }
}
export const config = runtimeConfiguration(process.env, import.meta.url)
export const enabled = Boolean(config.app && config.guild && config.token)
