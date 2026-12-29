import { Game } from '../models/Game'
import { Settings } from '../models/Settings'
import { toPublicSettings } from './leagueSettingsDocument'
import { getLeagueWindow, getResolvedLeagueSettings } from '~/utils/leagueSettings'
import { formatDay } from '~/utils/leagueTimeline'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import { leagueDayEnd } from '~/utils/timeZone'

/**
 * "First Game Until" (admin settings, utils/leagueSettings: DEFAULT_FIRST_GAME_UNTIL): a game
 * that starts after that day can only have players who played a counting game by then, that is
 * a game that is not hidden, starts in the league window and starts by the end of that day
 * (German time). Games on or before the day itself are never refused: they are first games.
 */
export interface FirstGameDeadlineCheck {
  /** The players of the game, as named in it, who have no counting game by the deadline. */
  locked: string[]
  /** The deadline, YYYY-MM-DD; '' when there is none. */
  until: string
}

export async function checkFirstGameDeadline(
  playerNames: string[],
  gameStartMs: number,
  options: { excludeGameId?: string } = {},
): Promise<FirstGameDeadlineCheck> {
  const doc = await Settings.findOne({ key: 'league' }).lean()
  const settings = getResolvedLeagueSettings(doc ? toPublicSettings(doc) : null)
  const until = settings.joining.firstGameUntil
  if (!until || !playerNames.length) return { locked: [], until }

  const deadlineMs = leagueDayEnd(until)
  if (!Number.isFinite(gameStartMs) || gameStartMs <= deadlineMs) return { locked: [], until }

  const keys = new Map(playerNames.map((name) => [normalizeDeckIdentityKey(name), name]))
  const { startMs } = getLeagueWindow(settings.seasons)
  // Names are matched by key; some old games store their date as a string, so the dates are compared here.
  const games = await Game.find({
    hidden: { $ne: true },
    ...(options.excludeGameId ? { gameId: { $ne: options.excludeGameId } } : {}),
  }).select('date players.name -_id').lean<Array<{ date?: unknown, players?: Array<{ name?: string }> }>>()

  const joined = new Set<string>()
  for (const game of games) {
    const time = new Date(game.date as string | number | Date).getTime()
    if (!Number.isFinite(time) || time > deadlineMs || (startMs !== null && time < startMs)) continue
    for (const player of game.players ?? []) {
      if (player.name) joined.add(normalizeDeckIdentityKey(player.name))
    }
  }
  return { locked: [...keys].filter(([key]) => !joined.has(key)).map(([, name]) => name), until }
}

/** Why the game is refused, or '' when it is not. */
export function firstGameDeadlineMessage({ locked, until }: FirstGameDeadlineCheck) {
  if (!locked.length) return ''
  const names = locked.length === 1
    ? locked[0]
    : `${locked.slice(0, -1).join(', ')} and ${locked.at(-1)}`
  return `${names} ${locked.length === 1 ? 'has' : 'have'} no counting game by ${formatDay(until)}, the last day for new players to join: `
    + 'no game with them can be entered after that day.'
}

/** Throws a 400 when a game starting at `gameStartMs` must not have these players. */
export async function assertFirstGameDeadline(
  playerNames: string[],
  gameStartMs: number,
  options: { excludeGameId?: string } = {},
) {
  const message = firstGameDeadlineMessage(await checkFirstGameDeadline(playerNames, gameStartMs, options))
  if (message) throw createError({ statusCode: 400, statusMessage: message })
}
