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
// Read at server startup only. Never serialize credentials into build artifacts.
export const config = configuration(process.env)
export const enabled = process.env.NODE_ENV === 'production' && !process.env.CI &&
  (!process.env.environment || process.env.environment === 'production') && !!(config.app && config.guild && config.token)
