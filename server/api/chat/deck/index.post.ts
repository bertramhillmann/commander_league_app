import { DeckShare } from '../../../models/DeckShare'
import { chatObstacle, publishChat } from '../../../utils/chat'
import { requireChatPartner } from '../../../utils/chatPartner'
import { findNamedDeck } from '../../../utils/deckShares'
import { loadCardpoolWithDecks } from '../../../utils/decklists'
import { deckDisplayName } from '~/utils/cardpool'

/** "@deck: [Commander]" in a chat: lets the other player look at this deck once. { to, deck } */
export default defineEventHandler(async (event) => {
  const body = await readBody<{ to?: unknown, deck?: unknown }>(event).catch(() => null)
  const { me, other } = await requireChatPartner(event, body?.to)
  const name = typeof body?.deck === 'string' ? body.deck.trim() : ''

  const { decks } = await loadCardpoolWithDecks(me.nameKey)
  const deck = findNamedDeck(decks, name)
  if (!deck) throw createError({ statusCode: 404, statusMessage: `You have no deck called ${name || 'that'}` })
  if (!deck.cards.length) throw createError({ statusCode: 400, statusMessage: 'This deck has no cards in your cardpool yet' })

  const obstacle = chatObstacle(me.nameKey, other.nameKey)
  if (obstacle) {
    throw createError({ statusCode: 409, statusMessage: obstacle === 'offline' ? `${other.name} is offline` : 'Too many messages at once' })
  }
  const share = await DeckShare.create({ from: me.name, fromKey: me.nameKey, toKey: other.nameKey, commanderNameKey: deck.commanderNameKey })
  const label = deckDisplayName(deck)
  // The message goes by the share's id, which opens it.
  const message = publishChat({
    id: share._id.toString(), from: me.nameKey, to: other.nameKey, fromName: me.name, text: `Shared deck: ${label}`, deck: { label },
  })
  return { message }
})
