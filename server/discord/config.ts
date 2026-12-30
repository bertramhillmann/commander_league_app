import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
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
// Nitro evaluates server chunks before the entry module sets the real URL.
// PM2's script path is available even when Nitro supplies file:///_entry.js.
function projectEnv(env: NodeJS.ProcessEnv, moduleUrl: string) {
  const marker = '/.output/server/'
  for (const url of [moduleUrl, env.pm_exec_path && pathToFileURL(env.pm_exec_path).href,
    process.argv[1] && pathToFileURL(process.argv[1]).href]) {
    if (!url?.startsWith('file:')) continue
    const index = url.lastIndexOf(marker)
    if (index >= 0) return new URL(url.slice(0, index) + '/.env')
  }
  if (moduleUrl === 'file:///_entry.js') return pathToFileURL(resolve('.env'))
}

export function runtimeConfiguration(env: NodeJS.ProcessEnv, moduleUrl: string,
  read = (file: URL) => readFileSync(file, 'utf8'), report?: (message: string) => void) {
  const file = projectEnv(env,moduleUrl)
  if (!file) return configuration(env)
  try {
    const values = parseEnv(read(file))
    const result = configuration({ ...values, ...env })
    const fromFile = configuration(values)
    const matches = (Object.keys(result) as (keyof Config)[]).every(key => result[key] === fromFile[key])
    report?.(`file=${file.pathname} loaded=true matchesFile=${matches}`)
    return result
  } catch (error) {
    report?.(`file=${file.pathname} loaded=false`)
    return configuration(env)
  }
}
let source = 'process variables only'
export const config = runtimeConfiguration(process.env, import.meta.url, undefined, result => { source = result })
export const enabled = Boolean(config.app && config.guild && config.token)
export const startupDiagnostic = `[Discord] startup ${source} enabled=${enabled} oauthConfigured=${Boolean(config.callback && config.secret)}`
