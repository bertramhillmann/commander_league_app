/**
 * THE QUIET PLACE (unlock 'quiet', composables/unlocks/useQuiet): what "the other player" writes, seemingly,
 * in this browser only. Each line waits `after` ms before the next; `yellow` stands out.
 */

/** Of the app loads and page changes (where the chat shows), how many bring it. */
export const QUIET_CHANCE = 1 / 100
/** After the last line without an answer, the icon. */
export const QUIET_LAST_MS = 3000
/** What the player is told at the end, once they answered. */
export const QUIET_NAME = 'DEATH ANGEL'

export type QuietLine = { text: string, after: number, yellow?: true, page?: true }

/** `page: true`: the text ends with where the player is now (`quietPage`). */
export const QUIET_SCRIPT: QuietLine[] = [
  { text: 'hey', after: 1000 },
  { text: 'bist du da?', after: 1000 },
  { text: 'warte', after: 1000 },
  { text: 'ich teste was', after: 1000 },
  { text: 'DU DARFST MIR AUF KEINEN FALL ANTWORTEN!', after: 2000, yellow: true },
  { text: 'egal was ich gleich schreibe', after: 60_000 },
  { text: 'ok alles gut wieder', after: 1000 },
  { text: 'kannst antworten', after: 5000 },
  { text: 'hallo?', after: 5000 },
  { text: 'ich weiß dass du da bist', after: 10_000 },
  { text: 'du checkst doch gerade', after: 20_000, page: true },
  { text: 'come on', after: 10_000 },
  { text: 'pls ich brauch nur eine einzige antwort', after: 10_000 },
  { text: 'nur einen punkt', after: 5000 },
  { text: '.', after: 20_000 },
  { text: 'gut.', after: 10_000 },
  { text: 'das', after: 1000 },
  { text: 'war', after: 1000 },
  { text: 'nicht', after: 1000 },
  { text: 'ich', after: QUIET_LAST_MS },
]

/** The whole script: the server refuses a claim sooner than about this after the offer. */
export const QUIET_SCRIPT_MS = QUIET_SCRIPT.reduce((sum, line) => sum + line.after, 0)

/** Once the player answered, one second apart. */
export const QUIET_REPLIES = [':)', 'thx', 'thx for letting it in']

const PAGES: Record<string, string> = {
  'dashboard': 'das dashboard',
  'cardpool': 'den cardpool',
  'statistics': 'die statistik',
  'players': 'die spielerliste',
  'gameList': 'die spiele',
  'dates': 'die termine',
  'rules': 'die regeln',
  'rules-banlist': 'die banlist',
  'rules-sets': 'die sets',
  'shop': 'den shop',
  'trades': 'die trades',
  'mmr-pod-finder': 'die lobby',
  'unlocks': 'die unlocks',
  'account': 'deinen account',
  'tickets': 'die tickets',
  'commanders-commanders': 'die commander',
  'commanders-commanderName': 'die commander',
  'commanders-pairings': 'die pairings',
  'starting-display': 'das startdisplay',
  'introduction': 'die einführung',
}

/**
 * Where the player is, as "the other player" says it. `profile`: on a player's page, whose (shown
 * name), and whether it is the player's own, or the other player's.
 */
export function quietPage(routeName: string, tab: string, profile?: { own: boolean, theirs: boolean, name: string }) {
  if (routeName === 'players-playerId' && profile) {
    const cardpool = tab === 'cardpool'
    if (profile.own) return cardpool ? 'deinen cardpool' : 'dein profil'
    if (profile.theirs) return cardpool ? 'meinen cardpool' : 'mein profil'
    return cardpool ? `den cardpool von ${profile.name}` : `das profil von ${profile.name}`
  }
  return PAGES[routeName] ?? 'die app'
}
