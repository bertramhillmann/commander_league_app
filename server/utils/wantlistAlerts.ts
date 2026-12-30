import { Wantlist } from '../models/Wantlist'
import { Player } from '../models/Player'
import { Notification } from '../models/Notification'
import { cardNameKey } from '~/utils/cardpool'

const MAX_LISTED_CARDS = 5

/** Wording of the missive: what the gaining player did with the card. */
export type WantlistGainHow = 'opened' | 'bought' | 'added'

function describe(gainer: string, names: string[], how: WantlistGainHow) {
  if (names.length === 1) {
    const [card] = names
    return {
      title: `${card} turned up`,
      message: how === 'bought'
        ? `${gainer} just bought your ${card} in the shop.`
        : how === 'added'
          ? `${gainer} just added your ${card} to their cardpool.`
          : `${gainer} just opened your ${card}.`,
    }
  }
  const list = names.slice(0, MAX_LISTED_CARDS).join(', ') + (names.length > MAX_LISTED_CARDS ? ', …' : '')
  return {
    title: `${names.length} wanted cards turned up`,
    message: `${gainer} just ${how} ${names.length} cards on your wantlist: ${list}`,
  }
}

/**
 * Tells every other player who has one of these cards on their wantlist that
 * `gainer` got it. One missive per player; `eventId` makes a retry a no-op.
 * Never throws.
 */
export async function notifyWantedCardsGained(
  gainer: { name: string, nameKey: string },
  cardNames: string[],
  how: WantlistGainHow,
  eventId: string,
): Promise<void> {
  try {
    const byKey = new Map(cardNames.map((name) => [cardNameKey(name), name]))
    if (!byKey.size) return

    const lists = await Wantlist.find({
      playerNameKey: { $ne: gainer.nameKey },
      'cards.nameKey': { $in: [...byKey.keys()] },
    }).select('playerNameKey cards.nameKey').lean()
    if (!lists.length) return

    const dormant = new Set((await Player.find({ nameKey: { $in: lists.map((list) => list.playerNameKey) }, dormant: true })
      .select('nameKey').lean()).map((player) => player.nameKey))

    await Promise.all(lists
      .filter((list) => !dormant.has(list.playerNameKey))
      .map((list) => {
        const wanted = new Set(list.cards.map((card) => card.nameKey))
        const names = [...byKey].filter(([key]) => wanted.has(key)).map(([, name]) => name)
        if (!names.length) return Promise.resolve()
        return Notification.create({
          recipientKey: list.playerNameKey,
          sourceEventId: `wantlist-gained:${eventId}`,
          type: 'wantlist.gained',
          ...describe(gainer.name, names, how),
          players: [gainer.name],
          createdAt: new Date(),
        }).catch((error) => {
          if (error?.code !== 11000) console.warn('[Wantlist] Could not notify a player', error?.message)
        })
      }))
  } catch (error: any) {
    console.warn('[Wantlist] Could not send wantlist alerts', error?.message)
  }
}
