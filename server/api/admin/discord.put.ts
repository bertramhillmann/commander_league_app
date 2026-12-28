import { Settings } from '../../models/Settings'
import { connectToDatabase } from '../../utils/mongoose'
import { noStore, requireAdminSession } from '../../utils/playerAuth'
import { normalizeDiscordUrl, type DiscordSettings } from '~/utils/discord'

/** Saves the admin page "Discord": the link to the league's server. An empty link removes it. */
export default defineEventHandler(async (event): Promise<DiscordSettings> => {
  noStore(event)
  requireAdminSession(event)
  const body = await readBody<Partial<DiscordSettings>>(event).catch(() => null)
  if (typeof body?.url !== 'string') throw createError({ statusCode: 400, statusMessage: 'The Discord link is missing.' })

  const url = body.url.trim() ? normalizeDiscordUrl(body.url) : ''
  if (url === null) {
    throw createError({ statusCode: 400, statusMessage: 'This is no link to a Discord server. Use an invite like https://discord.gg/abc123.' })
  }

  await connectToDatabase()
  await Settings.updateOne(
    { key: 'league' },
    url ? { $set: { key: 'league', discord: { url } } } : { $unset: { discord: 1 } },
    { upsert: Boolean(url) },
  )
  return { url }
})
