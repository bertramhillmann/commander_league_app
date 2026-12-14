import { Decklist } from '../models/Decklist'
import { mutateCardpool } from './cardpoolCards'
import { cardNameKey, type CardpoolCardRecord } from '~/utils/cardpool'

/**
 * Takes copies of one card out of a player's cardpool: `pick` chooses which of
 * the player's copies go (it may throw to refuse). When the last copy goes, the
 * card leaves every deck and Maybeboard, and stops being a deck's commander, as
 * it does when traded away. Shared by a player removing cards by hand and an
 * admin declining irregular cards.
 */
export async function removeCardCopies(
  player: { name: string, nameKey: string },
  cardName: string,
  pick: (copies: CardpoolCardRecord[]) => CardpoolCardRecord[],
) {
  const key = cardNameKey(cardName)
  let removed: CardpoolCardRecord[] = []
  let remaining = 0
  await mutateCardpool(player, (cards) => {
    const copies = cards.filter((card) => cardNameKey(card.name) === key)
    removed = pick(copies)
    remaining = copies.length - removed.length
    if (!removed.length) return null
    const gone = new Set(removed)
    return cards.filter((card) => !gone.has(card))
  })

  const decks: string[] = []
  if (removed.length && remaining === 0) {
    const stored = await Decklist.find({ playerNameKey: player.nameKey }).select('cards commander commanderName name').lean()
    for (const deck of stored) {
      const cards = (deck.cards ?? []).filter((entry: { name: string }) => cardNameKey(entry.name) !== key)
      const clearsCommander = cardNameKey(deck.commander ?? '') === key
      if (cards.length === (deck.cards ?? []).length && !clearsCommander) continue
      await Decklist.updateOne({ _id: deck._id }, { $set: { cards, ...(clearsCommander ? { commander: '' } : {}) } })
      decks.push(deck.name?.trim() || deck.commanderName)
    }
  }

  return { name: removed[0]?.name ?? cardName, removed: removed.length, remaining, decks }
}
