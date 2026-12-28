import type { ClientSession } from 'mongoose'
import { Wantlist } from '../models/Wantlist'
import { cardNameKey } from '~/utils/cardpool'

/** The cards on a player's wantlist, oldest first. */
export async function loadWantlistCards(playerNameKey: string) {
  const wantlist = await Wantlist.findOne({ playerNameKey }).select('cards').lean()
  return wantlist?.cards ?? []
}

/** Cards a player received (a trade, a paper trade) leave their wantlist. */
export async function removeReceivedFromWantlist(playerNameKey: string, cardNames: string[], session?: ClientSession) {
  if (!cardNames.length) return
  await Wantlist.updateOne(
    { playerNameKey },
    { $pull: { cards: { nameKey: { $in: cardNames.map(cardNameKey) } } } },
    { session },
  )
}
