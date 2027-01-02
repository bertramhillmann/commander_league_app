import { connectToDatabase } from '../../../utils/mongoose'
import { Cardpool } from '../../../models/Cardpool'
import { Decklist } from '../../../models/Decklist'
import { ensurePlayerExists } from '../../../utils/playerData'
import { getPlayerSession } from '../../../utils/playerAuth'
import { noteDeckSaved } from '../../../utils/hans'
import { noteDecksCounted } from '../../../utils/davinci'
import { unlockPlayerOf } from '../../../utils/unlocks'
import {
  countCardpoolCopies,
  decklistIdentity,
  formatCardpoolDeck,
  normalizeDeckSortKey,
  sanitizeDeckCards,
  sanitizeDeckCommander,
  sanitizeDeckName,
  withoutNewIrregularCards,
} from '../../../utils/decklists'
import { isValidDeckColor, normalizeDeckGroups } from '~/utils/cardpool'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'

type DecklistBody = {
  commanderName?: string
  cards?: unknown
  groups?: unknown
  sortKey?: unknown
  color?: unknown
  commander?: unknown
  name?: unknown
}

const MAX_GROUPS = 40

// Saves the cards, groups and sort order of one of the signed-in player's decks.
export default defineEventHandler(async (event) => {
  const session = getPlayerSession(event)
  if (!session) {
    throw createError({ statusCode: 401, statusMessage: 'Authentication required' })
  }

  const playerName = decodeURIComponent(getRouterParam(event, 'playerName') ?? '').trim()
  const body = await readBody<DecklistBody>(event)
  const commanderName = String(body?.commanderName ?? '').trim()

  if (!playerName || !commanderName) {
    throw createError({ statusCode: 400, statusMessage: 'playerName and commanderName are required' })
  }

  if (normalizeDeckIdentityKey(session.user) !== normalizeDeckIdentityKey(playerName)) {
    throw createError({ statusCode: 403, statusMessage: 'You can only edit your own decks' })
  }

  const groups = normalizeDeckGroups(Array.isArray(body.groups) ? body.groups.map(String) : [])
  if (groups.length > MAX_GROUPS) {
    throw createError({ statusCode: 400, statusMessage: `A deck can have at most ${MAX_GROUPS} groups` })
  }

  await connectToDatabase()
  const player = await ensurePlayerExists(playerName)
  const identity = decklistIdentity(player, commanderName)
  const [pool, existing] = await Promise.all([
    Cardpool.findOne({ playerNameKey: player.nameKey }).select('cards').lean(),
    Decklist.findOne(identity).select('cards').lean(),
  ])
  const poolCopies = countCardpoolCopies(pool?.cards ?? [])
  // Irregular cards wait for an admin: only those the deck held already may stay.
  const cards = withoutNewIrregularCards(sanitizeDeckCards(body.cards, poolCopies, groups), poolCopies, existing?.cards ?? [])
  const commander = sanitizeDeckCommander(body.commander, poolCopies)

  const deck = await Decklist.findOneAndUpdate(
    identity,
    {
      $set: {
        cards,
        groups,
        sortKey: normalizeDeckSortKey(body.sortKey),
        color: isValidDeckColor(body.color) ? body.color.toLowerCase() : '',
        commander,
        name: sanitizeDeckName(body.name),
      },
      $setOnInsert: { playerName: player.name, commanderName },
    },
    { upsert: true, new: true },
  ).lean()
  // A game changer new in the deck: ARE WE THE BADDIES? (server/utils/hans).
  noteDeckSaved(() => unlockPlayerOf(session), existing?.cards ?? [], cards)
  // Decks of 1, 2, 3, 4, 5, 8, 13, 21 and 34 cards: THE DAVINCI CODE (server/utils/davinci).
  noteDecksCounted(() => unlockPlayerOf(session), player.nameKey)

  return { ok: true, deck: formatCardpoolDeck(deck) }
})
