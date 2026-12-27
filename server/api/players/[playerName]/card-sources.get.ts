import { connectToDatabase } from '../../../utils/mongoose'
import { getPlayerSession } from '../../../utils/playerAuth'
import { assertOwnCardpool } from '../../../utils/cardpoolImport'
import { ensurePlayerExists } from '../../../utils/playerData'
import { eventSetBoosters, initialSetOpen } from '../../../utils/cardSources'
import { loadDraftLockedSets, standardSetsOnly } from '../../../utils/standardSetRestriction'
import { chosenDisplay, loadStarterSettings } from '../../../utils/starterDisplay'
import { Settings } from '../../../models/Settings'
import type { CardSourceOptions, EventSetOption } from '~/utils/cardSourceOptions'
import { EVENT_SET_BOOSTERS, normalizeLeagueEvents, openEventSetEvents } from '~/utils/leagueEvents'
import { formatPurchaseDate } from '~/utils/loosterPurchases'
import { isLoosterPending } from '~/utils/loosterWitness'

/**
 * What the player can name as the source of cards they add: their Loosters, the league
 * events they can add an Event-Set for, and their starting set while it is open.
 */
export default defineEventHandler(async (event): Promise<CardSourceOptions> => {
  const session = getPlayerSession(event)
  const playerName = decodeURIComponent(getRouterParam(event, 'playerName') ?? '').trim()
  assertOwnCardpool(session?.user, playerName)

  await connectToDatabase()
  const player = await ensurePlayerExists(playerName)
  const loosters = player.purchases
    // A Looster waiting for its return, or for its witness, takes no cards.
    .filter((purchase) => purchase.type === 'looster' && purchase.returnRequest?.status !== 'pending' && !isLoosterPending(purchase))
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
  const settings = await Settings.findOne({ key: 'league' }).select('dates').lean()
  const boosters = eventSetBoosters(player)
  const events: EventSetOption[] = openEventSetEvents(normalizeLeagueEvents(settings?.dates)).map((entry) => ({
    id: entry.id,
    kind: entry.kind,
    date: entry.date,
    set: entry.set,
    setName: entry.setName,
    boostersAdded: boosters.get(entry.id) ?? 0,
    boosters: EVENT_SET_BOOSTERS,
  }))
  return {
    loosters,
    events,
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
