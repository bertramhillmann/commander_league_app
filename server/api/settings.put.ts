import { connectToDatabase } from '../utils/mongoose'
import { Settings } from '../models/Settings'
import { getPlayerSession, isAdminUser } from '../utils/playerAuth'
import { toPublicSettings } from '../utils/leagueSettingsDocument'
import { withPlayerLoosterCost } from '../utils/loosterCost'
import { resolveStarterSets } from '../utils/starterDisplay'
import type { LeagueSettingsDocument } from '~/utils/leagueSettings'

export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig()
  const session = getPlayerSession(event)

  if (!session || !isAdminUser(config.admins, session.user)) {
    throw createError({ statusCode: 403, statusMessage: 'Forbidden' })
  }

  const body = await readBody<{ settings?: LeagueSettingsDocument | null }>(event)
  const nextSettings = body?.settings ? toPublicSettings(body.settings) : null

  const weights = nextSettings?.playerRating?.weights
  if (weights && Object.keys(weights).length > 0) {
    const totalWeight = Object.values(weights).reduce((sum, value) => sum + (Number(value) || 0), 0)
    if (Math.abs(totalWeight - 1) > 0.0001) {
      throw createError({
        statusCode: 400,
        statusMessage: 'Player Rating weights must total 100%.',
      })
    }
  }

  await connectToDatabase()

  // Starter sets are named by code or name (before normalizing, which keeps codes only):
  // stored by their Scryfall code and name.
  const typedStarterSets = body?.settings?.starter?.sets
  if (nextSettings && Array.isArray(typedStarterSets)) {
    nextSettings.starter = {
      ...nextSettings.starter,
      sets: typedStarterSets.length ? await resolveStarterSets(typedStarterSets) : [],
    }
  }

  // The shop, the dates and Discord have admin pages of their own (admin/*.put.ts):
  // nothing here touches them. Neither do rating exceptions (admin/players/[playerName]/exceptions.put.ts).
  // Banned sets are saved with the rest, but "clear" keeps them.
  if (!nextSettings || isEmptySettings(nextSettings)) {
    const cleared = await Settings.findOneAndUpdate(
      { key: 'league' },
      { $unset: { points: 1, playerRating: 1, starter: 1, demo: 1, joining: 1, achievements: 1, level: 1, playerRankingSystem: 1 } },
      { new: true, strict: false },
    ).lean()
    return { ok: true, settings: await withPlayerLoosterCost(cleared ? toPublicSettings(cleared) : null) }
  }

  // $set replaces each top-level field as a whole, which also clears fields of retired systems.
  const updated = await Settings.findOneAndUpdate(
    { key: 'league' },
    {
      $set: {
        key: 'league',
        points: nextSettings.points ?? undefined,
        playerRating: nextSettings.playerRating ?? undefined,
        starter: nextSettings.starter ?? undefined,
        demo: nextSettings.demo ?? undefined,
        joining: nextSettings.joining ?? undefined,
        ...(nextSettings.bannedSets ? { bannedSets: nextSettings.bannedSets } : {}),
      },
      $unset: { achievements: 1, level: 1, playerRankingSystem: 1 },
    },
    { new: true, upsert: true, setDefaultsOnInsert: true, strict: false },
  ).lean()

  return {
    ok: true,
    settings: await withPlayerLoosterCost(updated ? toPublicSettings(updated) : null),
  }
})

function isEmptySettings(settings: LeagueSettingsDocument) {
  return Object.keys(settings.points ?? {}).length === 0
    && !settings.bannedSets?.length
    && !hasDefinedValue(settings.playerRating)
    && !hasDefinedValue(settings.starter)
    && !settings.demo?.enabled
    && settings.joining?.firstGameUntil === undefined
}

function hasDefinedValue(value: unknown): boolean {
  if (value === undefined || value === null) return false
  if (Array.isArray(value)) return value.length > 0
  if (typeof value === 'object') return Object.values(value as Record<string, unknown>).some(hasDefinedValue)
  return true
}
