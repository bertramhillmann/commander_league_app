/** The league's Discord server, as set by an admin (/admin/discord). */
export interface DiscordSettings {
  /** Link to the server; empty while none is set. */
  url: string
}

export const MAX_DISCORD_URL_LENGTH = 200

const INVITE_CODE = /^[\w-]+$/
const DISCORD_HOSTS = ['discord.com', 'discordapp.com']

/**
 * A link to a Discord server as it is stored: https, without tracking parameters.
 * Takes invites (discord.gg/…, discord.com/invite/…) and links into a server
 * (discord.com/channels/…), with or without https://. Null for anything else.
 */
export function normalizeDiscordUrl(value: unknown): string | null {
  const typed = typeof value === 'string' ? value.trim() : ''
  if (!typed || typed.length > MAX_DISCORD_URL_LENGTH) return null

  let url: URL
  try {
    url = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(typed) ? typed : `https://${typed}`)
  } catch {
    return null
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.port) return null

  const host = url.hostname.replace(/^(www|ptb|canary)\./, '')
  const [section = '', ...rest] = url.pathname.split('/').filter(Boolean)
  if (host === 'discord.gg') {
    return rest.length === 0 && INVITE_CODE.test(section) ? `https://discord.gg/${section}` : null
  }
  if (!DISCORD_HOSTS.includes(host)) return null
  if (section === 'invite') {
    return rest.length === 1 && INVITE_CODE.test(rest[0]!) ? `https://discord.gg/${rest[0]}` : null
  }
  if (section === 'channels') {
    return rest.length >= 1 && rest.length <= 2 && rest.every((id) => /^\d+$/.test(id))
      ? `https://discord.com/channels/${rest.join('/')}`
      : null
  }
  return null
}
