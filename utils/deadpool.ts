import type { LeagueStanding } from '~/utils/league/engine'
import { winRatePercent } from '~/utils/winRate'

/**
 * THE FOURTH WALL (unlock 'deadpool'): 1 time in 100 a chat opened with another player is one with
 * Deadpool instead (composables/useChat `openChat`). He talks, the player answers three times, he
 * unlocks himself in a fake terminal (components/UI/DeadpoolTerminal), the chat goes away and the
 * server hands out the icon (server/utils/deadpool). A fake partner like Samara: browser only.
 */
export const DEADPOOL = { key: 'deadpool', name: 'Deadpool' }
export const DEADPOOL_CHANCE = 1 / 100

export const DEADPOOL_HELLO = 'Moment, du kannst mich sehen?!'
export const DEADPOOL_APP = 'Du weißt schon, dass das ne App ist? Das ist alles nicht echt! Nur programmiert...'
export const DEADPOOL_DONE = 'Du bist nutzlos! Ich mach das kurz selbst'
export const TERMINAL_LINES = ['> unlock deadpool', 'ACCESS DENIED', '> sudo unlock deadpool', 'ACCESS GRANTED']

/**
 * His third message: the league as it stands, read out to prove that none of it is real.
 * `name` turns an internal name into the shown one; `you` is the viewer's internal name.
 */
export function deadpoolCommentary(standings: readonly LeagueStanding[], games: number, you: string, name: (internal: string) => string) {
  const ranked = [...standings].sort((left, right) => left.rank - right.rank)
  const leader = ranked[0]
  if (!leader || !games) {
    return `${ranked.length || 'Ein paar'} Leute in einer Liga, und noch kein einziges Spiel eingetragen. Sogar die Datenbank langweilt sich. Ich schwöre, irgendwo sitzt ein Entwickler und guckt uns gerade zu.`
  }
  const lines = [`Guck mal: ${name(leader.name)} ist auf Platz 1 mit ${Math.round(leader.totalScore)} Punkten. Wow. Eine Zahl in einer Tabelle.`]
  const grinder = [...ranked].sort((left, right) => right.gamesPlayed - left.gamesPlayed)[0]
  if (grinder && grinder.gamesPlayed > 0) {
    lines.push(`${name(grinder.name)} hat ${grinder.gamesPlayed} Spiele hinter sich. Jemand hat jedes davon in eine Datenbank geschrieben, und jetzt glaubt ${name(grinder.name)}, das bedeutet was.`)
  }
  const unlucky = ranked.filter(player => player.gamesPlayed >= 5 && player.name !== leader.name)
    .sort((left, right) => winRatePercent(left) - winRatePercent(right))[0]
  if (unlucky) {
    const subject = unlucky.name.toLowerCase() === you.toLowerCase() ? 'Du gewinnst' : `${name(unlucky.name)} gewinnt`
    lines.push(`${subject} ${winRatePercent(unlucky)} % der Spiele. Selbst das hat sich ein Programmierer ausgedacht.`)
  }
  lines.push(`${games} Spiele in dieser Liga, alles Einsen und Nullen.`)
  const own = ranked.find(player => player.name.toLowerCase() === you.toLowerCase())
  lines.push(own ? `Und du? Platz ${own.rank}. Auch nur ein Eintrag. Ich übrigens auch, aber ich weiß es wenigstens.` : 'Und du stehst nicht mal in der Tabelle. Respekt.')
  return lines.join(' ')
}
