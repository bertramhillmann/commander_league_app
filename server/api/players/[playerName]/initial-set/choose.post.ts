import { connectToDatabase } from '../../../../utils/mongoose'
import { Player } from '../../../../models/Player'
import { getPlayerSession } from '../../../../utils/playerAuth'
import { ensurePlayerExists } from '../../../../utils/playerData'
import { chosenDisplay, countInitialCopies, loadStarterSettings, starterStatus } from '../../../../utils/starterDisplay'
import { assertNotDraftLocked, assertStandardSet, loadDraftLockedSets, standardSetsOnly } from '../../../../utils/standardSetRestriction'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import { noteDisplayChosen } from '../../../../utils/soItBegins'

/**
 * A player chooses the booster display they start the league with: one of the
 * allowed starter sets. Its size (boosters, Draft or Play) is kept with the
 * player, so later changes to the settings do not change a display already
 * chosen. Once chosen it stays: only before any card was added as the starting
 * set can it be chosen again.
 */
export default defineEventHandler(async (event) => {
  const session = getPlayerSession(event)
  if (!session) throw createError({ statusCode: 401, statusMessage: 'Authentication required' })
  const playerName = decodeURIComponent(getRouterParam(event, 'playerName') ?? '').trim()
  if (normalizeDeckIdentityKey(session.user) !== normalizeDeckIdentityKey(playerName)) {
    throw createError({ statusCode: 403, statusMessage: 'You can only choose your own starting display' })
  }
  const body = await readBody<{ set?: unknown }>(event).catch(() => null)
  const code = typeof body?.set === 'string' ? body.set.trim().toLowerCase() : ''

  await connectToDatabase()
  const settings = await loadStarterSettings()
  const starter = settings.sets.find((set) => set.set === code)
  if (!starter) throw createError({ statusCode: 400, statusMessage: 'That set is not one of the allowed starting displays' })
  if (await standardSetsOnly()) assertStandardSet(starter.set, 'starting set')
  assertNotDraftLocked(starter.set, await loadDraftLockedSets())

  const player = await ensurePlayerExists(playerName)
  const cards = await countInitialCopies(player.nameKey)
  if (player.initialSet?.finalizedAt) throw createError({ statusCode: 400, statusMessage: 'Your starting set is finalized already' })
  if (chosenDisplay(player) && (cards > 0 || (player.initialSet?.boostersAdded ?? 0) > 0)) {
    throw createError({ statusCode: 400, statusMessage: 'You opened boosters of your starting display already: it cannot be changed' })
  }
  if (cards > 0 && player.initialSet?.set && player.initialSet.set !== starter.set) {
    throw createError({ statusCode: 400, statusMessage: `Your starting set has ${player.initialSet.setName || player.initialSet.set.toUpperCase()} cards already` })
  }

  const updated = await Player.findOneAndUpdate(
    { _id: player._id },
    {
      $set: {
        'initialSet.set': starter.set,
        'initialSet.setName': starter.name,
        'initialSet.boosters': starter.boosters,
        'initialSet.playBoosters': starter.playBoosters,
        'initialSet.boostersAdded': player.initialSet?.boostersAdded ?? 0,
        'initialSet.chosenAt': new Date(),
        'initialSet.finalizedAt': null,
      },
    },
    { new: true, projection: { initialSet: 1 } },
  ).lean()
  // The first display chosen from the opening day on: SO IT BEGINS (server/utils/soItBegins).
  if (updated) noteDisplayChosen({ name: player.name, nameKey: player.nameKey })
  return { ok: true, status: starterStatus(updated ?? {}, settings, cards) }
})
