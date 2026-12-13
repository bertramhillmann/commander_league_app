import { connectToDatabase } from '../../../utils/mongoose'
import { Decklist } from '../../../models/Decklist'
import { ensurePlayerExists } from '../../../utils/playerData'
import { getPlayerSession } from '../../../utils/playerAuth'
import { decklistIdentity } from '../../../utils/decklists'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'

/**
 * Deletes one of the signed-in player's cardpool decks (?commanderName=…).
 * The same record can also hold the deck's Archidekt link, title, game changer
 * slots or retirement; such a record stays and only loses its cards.
 */
export default defineEventHandler(async (event) => {
  const session = getPlayerSession(event)
  if (!session) {
    throw createError({ statusCode: 401, statusMessage: 'Authentication required' })
  }

  const playerName = decodeURIComponent(getRouterParam(event, 'playerName') ?? '').trim()
  const commanderName = String(getQuery(event).commanderName ?? '').trim()
  if (!playerName || !commanderName) {
    throw createError({ statusCode: 400, statusMessage: 'playerName and commanderName are required' })
  }

  if (normalizeDeckIdentityKey(session.user) !== normalizeDeckIdentityKey(playerName)) {
    throw createError({ statusCode: 403, statusMessage: 'You can only delete your own decks' })
  }

  await connectToDatabase()
  const player = await ensurePlayerExists(playerName)
  const identity = decklistIdentity(player, commanderName)
  const deck = await Decklist.findOne(identity)
    .select('archidektUrl archidektDeckId selectedTitle gameChangerSlots retired')
    .lean()
  if (!deck) return { ok: true, removed: true }

  const keepsLinkData = Boolean(
    deck.archidektUrl || deck.archidektDeckId || deck.selectedTitle || deck.gameChangerSlots?.length || deck.retired,
  )
  if (keepsLinkData) {
    await Decklist.updateOne(identity, { $set: { cards: [], groups: [], sortKey: 'name', color: '', commander: '', name: '' } })
  } else {
    await Decklist.deleteOne(identity)
  }
  return { ok: true, removed: !keepsLinkData }
})
