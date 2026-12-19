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
  const { cards, decks } = await removeCardsCopies(player, [cardName], pick)
  const result = cards[0]!
  return { name: result.name, removed: result.removed, remaining: result.remaining, decks }
}

/**
 * removeCardCopies for several cards in one cardpool write: `pick` runs once per
 * card, on that card's copies. `decks` names every deck that lost a card.
 */
export async function removeCardsCopies(
  player: { name: string, nameKey: string },
  cardNames: string[],
  pick: (copies: CardpoolCardRecord[]) => CardpoolCardRecord[],
) {
  const wanted = [...new Map(cardNames.map((name) => [cardNameKey(name), name])).entries()]
  let results: Array<{ key: string, name: string, removed: number, remaining: number }> = []
  await mutateCardpool(player, (cards) => {
    const gone = new Set<CardpoolCardRecord>()
    results = wanted.map(([key, name]) => {
      const copies = cards.filter((card) => cardNameKey(card.name) === key)
      const removed = pick(copies)
      for (const card of removed) gone.add(card)
      return { key, name: removed[0]?.name ?? name, removed: removed.length, remaining: copies.length - removed.length }
    })
    return gone.size ? cards.filter((card) => !gone.has(card)) : null
  })

  const lastCopyGone = new Set(results.filter((result) => result.removed && result.remaining === 0).map((result) => result.key))
  const decks: string[] = []
  if (lastCopyGone.size) {
    const stored = await Decklist.find({ playerNameKey: player.nameKey }).select('cards commander commanderName name').lean()
    for (const deck of stored) {
      const cards = (deck.cards ?? []).filter((entry: { name: string }) => !lastCopyGone.has(cardNameKey(entry.name)))
      const clearsCommander = lastCopyGone.has(cardNameKey(deck.commander ?? ''))
      if (cards.length === (deck.cards ?? []).length && !clearsCommander) continue
      await Decklist.updateOne({ _id: deck._id }, { $set: { cards, ...(clearsCommander ? { commander: '' } : {}) } })
      decks.push(deck.name?.trim() || deck.commanderName)
    }
  }

  return { cards: results.map(({ name, removed, remaining }) => ({ name, removed, remaining })), decks }
}
