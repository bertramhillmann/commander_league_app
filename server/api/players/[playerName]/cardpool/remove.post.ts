import { connectToDatabase } from '../../../../utils/mongoose'
import { getPlayerSession } from '../../../../utils/playerAuth'
import { assertOwnCardpool } from '../../../../utils/cardpoolImport'
import { removeCardCopies } from '../../../../utils/cardpoolRemoval'
import { ensurePlayerExists } from '../../../../utils/playerData'
import { recordAdminLog } from '../../../../utils/adminLog'
import { cardNameKey, isFreeBasicLand, type CardpoolCardRecord } from '~/utils/cardpool'

const MAX_COPIES = 250

/**
 * Which copies go first: irregular ones (most likely added by mistake), then
 * copies not tied to a looster, then looster copies (editing that looster
 * later would bring its copy back, as with traded looster cards).
 */
function removalOrder(card: CardpoolCardRecord) {
  const kind = card.irregular ? 0 : card.purchaseId ? 2 : 1
  // Lowest priority: non-foil copies before foil ones.
  return kind * 2 + (card.foil ? 1 : 0)
}

/**
 * The signed-in player takes copies of a card out of their own cardpool by
 * hand. When the last copy goes, the card leaves their decks (see
 * removeCardCopies). Admins see every removal in the admin log and are notified.
 */
export default defineEventHandler(async (event) => {
  const session = getPlayerSession(event)
  const playerName = decodeURIComponent(getRouterParam(event, 'playerName') ?? '').trim()
  assertOwnCardpool(session?.user, playerName)

  const body = await readBody<{ cardName?: unknown, quantity?: unknown }>(event)
  const cardName = typeof body?.cardName === 'string' ? body.cardName.trim() : ''
  const quantity = typeof body?.quantity === 'number' && Number.isInteger(body.quantity) ? body.quantity : 1
  if (!cardName || cardName.length > 200) {
    throw createError({ statusCode: 400, statusMessage: 'Which card should be removed?' })
  }
  if (quantity < 1 || quantity > MAX_COPIES) {
    throw createError({ statusCode: 400, statusMessage: 'Remove at least one copy' })
  }
  if (isFreeBasicLand(cardName)) {
    throw createError({ statusCode: 400, statusMessage: 'Basic lands are in every cardpool and can\'t be removed' })
  }

  await connectToDatabase()
  const player = await ensurePlayerExists(playerName)

  const result = await removeCardCopies(player, cardName, (copies) => {
    if (!copies.length) {
      throw createError({ statusCode: 404, statusMessage: 'This card is not in your cardpool' })
    }
    if (quantity > copies.length) {
      throw createError({ statusCode: 400, statusMessage: `You have only ${copies.length} cop${copies.length === 1 ? 'y' : 'ies'} of ${copies[0]!.name}` })
    }
    // Newest first, then a stable sort by kind: within each kind the latest added copy goes first.
    return [...copies].reverse().sort((left, right) => removalOrder(left) - removalOrder(right)).slice(0, quantity)
  })

  await recordAdminLog({
    kind: 'cards.removed',
    player: player.name,
    cards: [{ name: result.name, key: cardNameKey(result.name), quantity: result.removed }],
    ...(result.decks.length ? { decks: result.decks } : {}),
  })

  return { ok: true, ...result }
})
