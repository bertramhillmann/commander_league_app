import { Unlock } from '../models/Unlock'
import { MIMIC_ITEM, MIMIC_SEASON } from '~/utils/mimic'
import type { ShopCards } from '~/utils/shopOptions'

/**
 * YOU SHOULD'VE CHECKED FOR TRAPS (utils/mimic): the shop's single cards get Mimic among Season 2's
 * once that season has started, as long as nobody owns the icon. Never before, so nothing announces it.
 */
export async function withMimic(cards: ShopCards, startedSeasons: number): Promise<ShopCards> {
  if (startedSeasons < MIMIC_SEASON || await Unlock.exists({ key: 'mimic', ownerKey: { $ne: null } })) return cards
  const released = cards.released.map(group => ({ ...group, items: [...group.items] }))
  const group = released.find(entry => entry.season === MIMIC_SEASON)
  if (group) group.items.push(MIMIC_ITEM)
  else released.push({ season: MIMIC_SEASON, items: [MIMIC_ITEM] })
  return { ...cards, released: released.sort((left, right) => left.season - right.season) }
}
