import type { AppNotification } from '~/utils/realtime'

type MissiveType = AppNotification['type']

/** Missives that lead to a page (trade missives open their trade instead). */
export const MISSIVE_PAGES: Partial<Record<MissiveType, { path: string, label: string }>> = {
  'admin.log': { path: '/admin/log', label: 'Open cardpool log' },
  'shop.return-requested': { path: '/admin/returns', label: 'Open returns' },
  'shop.return-reviewed': { path: '/shop?view=history', label: 'Open shop history' },
  'date.reminder': { path: '/dates', label: 'Open dates' },
  'season.started': { path: '/dates', label: 'Open dates' },
  'game-night.reminder': { path: '/dates', label: 'Open events' },
  'game-night.registered': { path: '/dates', label: 'Open events' },
  'prize-pool.reminder': { path: '/statistics', label: 'Open prize pool' },
  'looster.witness-requested': { path: '/shop', label: 'Open the shop to confirm' },
  'looster.witness-reviewed': { path: '/shop?view=history', label: 'Open shop history' },
  'foil.proof-requested': { path: '/cardpool', label: 'Open your cardpool' },
  'placement.changed': { path: '/statistics', label: 'Open standings' },
  'game.submitted': { path: '/gameList', label: 'Review the game' },
  'game.reviewed': { path: '/gameList', label: 'Open games' },
  // The wantlist is a view inside the cardpool page (no URL of its own).
  'wantlist.gained': { path: '/cardpool', label: 'Open your cardpool' },
  'play.open-lobby': { path: '/play', label: 'Open Play' },
  'unlock.gained': { path: '/account', label: 'Choose your player icon' },
}

/** Where a notification about a pod invitation leads. */
export const PLAY_PATH = '/play'

/** What a player can allow or forbid as a push notification on their phone (account page). */
export const PUSH_CATEGORIES = [
  // Pods are not a missive: sent by server/utils/push pushInvitation, the only thing browsers get as well.
  { id: 'invitations', label: 'Invitations', hint: 'Someone invites you to a pod while you are away', byDefault: true },
  // Unlike invitations, a missive, and only for players who turn it on: it goes to everyone.
  { id: 'openLobbies', label: 'Open lobbies', hint: 'Someone opens a lobby that anyone can join', byDefault: false },
  { id: 'trades', label: 'Trades', hint: 'Requests, offers, comments and confirmations', byDefault: true },
  { id: 'events', label: 'Events', hint: 'Drafts, sealed events, season starts and ends, game nights you proposed or registered for', byDefault: true },
  { id: 'placement', label: 'Placement changes', hint: 'You move up or down in the standings', byDefault: true },
  { id: 'admin', label: 'Admin notes', hint: 'Announcements and decisions about your cards, returns and paper games', byDefault: true },
  { id: 'loosters', label: 'Looster witnesses', hint: 'You are asked as a witness, or yours has answered', byDefault: true },
  { id: 'prizePool', label: 'Prize pool', hint: 'Reminders while you owe the prize pool', byDefault: true },
  { id: 'unlocks', label: 'Unlocks', hint: 'You found something hidden in the league', byDefault: true },
  { id: 'adminWork', label: 'Admin log', hint: 'Cardpool changes, return requests and paper games that wait for an admin', byDefault: false, adminOnly: true },
] as const satisfies ReadonlyArray<{ id: string, label: string, hint: string, byDefault: boolean, adminOnly?: boolean }>

export type PushCategory = typeof PUSH_CATEGORIES[number]['id']
export type PushPreferences = Record<PushCategory, boolean>

// Every type is listed, so a new one cannot be added without choosing its category.
export const PUSH_CATEGORY_OF: Record<MissiveType, PushCategory> = {
  'trade.created': 'trades',
  'trade.updated': 'trades',
  'date.reminder': 'events',
  'season.started': 'events',
  'game-night.reminder': 'events',
  'game-night.registered': 'events',
  'placement.changed': 'placement',
  'discord.invited': 'invitations',
  announcement: 'admin',
  'cardpool.reviewed': 'admin',
  'shop.return-reviewed': 'admin',
  'looster.witness-requested': 'loosters',
  'looster.witness-reviewed': 'loosters',
  'foil.proof-requested': 'admin',
  'prize-pool.reminder': 'prizePool',
  'admin.log': 'adminWork',
  'shop.return-requested': 'adminWork',
  'game.submitted': 'adminWork',
  'game.reviewed': 'admin',
  'wantlist.gained': 'trades',
  'cross-trade.created': 'trades',
  'cross-trade.updated': 'trades',
  'play.open-lobby': 'openLobbies',
  'unlock.gained': 'unlocks',
  'unlock.riddle': 'unlocks',
}

/** The stored choices, with the default for every category the player has not touched. */
export function resolvePushPreferences(stored: Partial<Record<string, unknown>> | null | undefined): PushPreferences {
  return Object.fromEntries(PUSH_CATEGORIES.map(({ id, byDefault }) => {
    const value = stored?.[id]
    return [id, typeof value === 'boolean' ? value : byDefault]
  })) as PushPreferences
}

/**
 * Android notification channels, created by the app (composables/usePushNotifications).
 * Reminders are written soon after midnight, so theirs makes no sound; the game night
 * reminder comes at 11:00 and sounds like any missive.
 */
export const PUSH_CHANNELS = { default: 'missives', quiet: 'reminders' } as const

export function pushChannelOf(type: MissiveType) {
  if (type === 'game-night.reminder' || type === 'game-night.registered') return PUSH_CHANNELS.default
  const category = PUSH_CATEGORY_OF[type]
  return category === 'events' || category === 'prizePool' ? PUSH_CHANNELS.quiet : PUSH_CHANNELS.default
}
