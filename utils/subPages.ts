/**
 * SUB PAGE RAIDER (unlock 'laura', utils/unlocks): the app's pages a player can visit, by route
 * name (Nuxt names them after their file: pages/players/[playerId].vue is 'players-playerId').
 * A dynamic page counts once, whichever player, commander or table; an alias is its page
 * (/play is 'mmr-pod-finder'). Left out: the admin pages, the admin-only prize pool, the login
 * and the pages that only redirect ('index', 'games', 'commanders').
 *
 * A new page for players belongs in this list; scripts in the unlock tests compare it with pages/.
 */
export const SUB_PAGES = [
  'dashboard', 'account', 'cardpool', 'dates', 'gameList', 'introduction', 'mmr-pod-finder',
  'play-table-id', 'players', 'players-playerId', 'commanders-commanders', 'commanders-commanderName',
  'commanders-pairings', 'rules', 'rules-banlist', 'rules-sets', 'shop', 'starting-display',
  'statistics', 'tickets', 'trades', 'unlocks',
] as const

export const SUB_PAGES_LEFT_OUT = [
  'index', 'games', 'commanders', 'login', 'prize-pool',
  // THE BACKROOMS: nobody goes there on purpose.
  'level-0',
  'admin-createPlayer', 'admin-dates', 'admin-log', 'admin-login', 'admin-players', 'admin-returns', 'admin-settings', 'admin-shop',
  'admin-unlocks',
] as const

export type SubPage = typeof SUB_PAGES[number]
const known: ReadonlySet<string> = new Set(SUB_PAGES)
export const isSubPage = (value: unknown): value is SubPage => typeof value === 'string' && known.has(value)
