import type { ShopItem } from '~/utils/shopOptions'

/**
 * YOU SHOULD'VE CHECKED FOR TRAPS (unlock 'mimic'): unannounced, from Season 2 on the shop has
 * Mimic for 0 L-Points while the icon is free (server/utils/mimic). It is never sold: "buying" it
 * springs the trap (pages/shop, components/UI/MimicTrap) and then asks for the unlock
 * (server/api/unlocks/mimic.post.ts). Nothing goes into the cardpool.
 */
export const MIMIC_SEASON = 2
export const MIMIC_TYPE = 'card:mimic' as const
/** The printing the shop shows: Adventures in the Forgotten Realms #349. */
export const MIMIC_IMAGE = 'https://cards.scryfall.io/normal/front/b/0/b059c316-2be1-4f66-9888-d31714280a5e.jpg'
export const MIMIC_QUESTION = 'Are you sure you want to open this chest?'
export const TRAP_TEXT = 'You should have checked for traps...'
/** How long the app stays frozen and black. */
export const TRAP_MS = 7000

/** Looks like any other single card in the shop. */
export const MIMIC_ITEM: ShopItem = {
  id: MIMIC_TYPE,
  name: 'Mimic',
  description: 'One copy for your cardpool. Every player can buy it once.',
  cost: 0,
  category: 'card',
  purchaseType: MIMIC_TYPE,
  release: { season: MIMIC_SEASON, date: '' },
}
