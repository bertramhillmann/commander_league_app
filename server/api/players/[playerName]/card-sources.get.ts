import { connectToDatabase } from '../../../utils/mongoose'
import { getPlayerSession } from '../../../utils/playerAuth'
import { assertOwnCardpool } from '../../../utils/cardpoolImport'
import { ensurePlayerExists } from '../../../utils/playerData'
import { initialSetOpen } from '../../../utils/cardSources'
import { loadDraftLockedSets, standardSetsOnly } from '../../../utils/standardSetRestriction'
import { chosenDisplay, loadStarterSettings } from '../../../utils/starterDisplay'
import type { CardSourceOptions } from '~/utils/cardSourceOptions'
import { formatPurchaseDate } from '~/utils/loosterPurchases'

/** What the player can name as the source of cards they add: their Loosters, and their starting set while it is open. */
export default defineEventHandler(async (event): Promise<CardSourceOptions> => {
  const session = getPlayerSession(event)
  const playerName = decodeURIComponent(getRouterParam(event, 'playerName') ?? '').trim()
  assertOwnCardpool(session?.user, playerName)

  await connectToDatabase()
  const player = await ensurePlayerExists(playerName)
  const loosters = player.purchases
    // A Looster waiting for its return takes no cards.
    .filter((purchase) => purchase.type === 'looster' && purchase.returnRequest?.status !== 'pending')
    .map((purchase: any) => ({
      id: String(purchase._id),
      set: purchase.set ?? '',
      setName: purchase.set_name ?? '',
      date: formatPurchaseDate(purchase.date ?? purchase.createdAt ?? null),
      cards: Array.isArray(purchase.cards) ? purchase.cards.length : 0,
    }))
    .sort((left, right) => right.date.localeCompare(left.date))

  const display = chosenDisplay(player)
  const starter = await loadStarterSettings()
  return {
    loosters,
    initialSet: {
      open: initialSetOpen(player),
      set: player.initialSet?.set ?? '',
      setName: player.initialSet?.setName ?? '',
      ...(display ? { display: { boosters: display.boosters, boostersAdded: display.boostersAdded, playBoosters: display.playBoosters } } : {}),
      ...(!display && starter.sets.length ? { needsDisplay: true } : {}),
    },
    standardSetsOnly: await standardSetsOnly(),
    draftLockedSets: await loadDraftLockedSets(),
  }
})
