import { buildArchEnemyMap } from './archEnemy'
import type { NoteGroup } from './chatNotes'
import { normalizeDeckIdentityKey } from './deckLinks'
import type { LeagueStanding, PlayerGameRecord, ProcessedGame } from './league/engine'
import { formatDay } from './leagueTimeline'
import { formatLoosterPoints } from './loosterPoints'
import { leagueDayOf } from './timeZone'

const sameName = (left: string, right: string) => normalizeDeckIdentityKey(left) === normalizeDeckIdentityKey(right)
const times = (amount: number) => `${amount}×`
const games = (amount: number) => `${amount} game${amount === 1 ? '' : 's'}`

/** The answer to @vs: how two players did in the games they both played. Empty when there are none. */
export function versusGroups(
  me: string,
  other: string,
  otherShown: string,
  allGames: ProcessedGame[],
  gameRecords: Record<string, Record<string, PlayerGameRecord>>,
): NoteGroup[] {
  const nameOf = (name: string) => Object.keys(gameRecords).find((entry) => sameName(entry, name)) ?? name
  const [mine, theirs] = [nameOf(me), nameOf(other)]
  const shared = allGames.filter((game) => gameRecords[mine]?.[game.gameId] && gameRecords[theirs]?.[game.gameId])
  if (!shared.length) return []

  const tally = { ahead: 0, behind: 0, level: 0, myWins: 0, theirWins: 0 }
  const won = (record: PlayerGameRecord) => record.placement === 1 && record.placementShare === 1
  for (const { gameId } of shared) {
    const [my, their] = [gameRecords[mine]![gameId]!, gameRecords[theirs]![gameId]!]
    if (my.placement < their.placement) tally.ahead++
    else if (my.placement > their.placement) tally.behind++
    else tally.level++
    if (won(my)) tally.myWins++
    if (won(their)) tally.theirWins++
  }
  const last = Math.max(...shared.map((game) => new Date(game.date).getTime()))
  const enemies = buildArchEnemyMap(shared, gameRecords)
  const lost = (loser: string, winner: string) => Math.round(enemies.get(loser)?.get(winner)?.mmrLost ?? 0)

  return [{
    title: `${games(shared.length)} together`,
    full: true,
    entries: [
      { text: `Finished ahead: you ${times(tally.ahead)}, ${otherShown} ${times(tally.behind)}${tally.level ? `, level ${times(tally.level)}` : ''}` },
      { text: `Games won: you ${tally.myWins}, ${otherShown} ${tally.theirWins}` },
      { text: `MMR taken from each other: you ${lost(theirs, mine)}, ${otherShown} ${lost(mine, theirs)}` },
      { text: `Last game: ${formatDay(leagueDayOf(new Date(last)))}` },
    ],
  }]
}

/** The answer to @rank: both players in the standings, the better one first. */
export function rankGroups(names: string[], standings: LeagueStanding[]): NoteGroup[] {
  const entries = standings
    .filter((entry) => names.some((name) => sameName(name, entry.name)))
    .sort((left, right) => left.rank - right.rank)
    .map((entry) => ({
      player: entry.name,
      text: `#${entry.rank} of ${standings.length} · rating ${entry.totalScore.toFixed(2)}${entry.provisional ? ' (provisional)' : ''} · ${games(entry.gamesPlayed)} · ${formatLoosterPoints(entry.totalLPoints)} L-Points earned`,
      path: `/players/${encodeURIComponent(entry.name)}`,
    }))
  return entries.length ? [{ title: 'Standings', full: true, entries }] : []
}
