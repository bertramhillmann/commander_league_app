/**
 * Win rate: a draw (several players sharing 1st place) is neither a win nor a
 * loss. Such games are left out of the win rate altogether: wins ÷ (games − draws).
 */

export interface WinRateRecord {
  placement: number
  /** Players who finished on this placement, this one included (1 = alone). */
  placementShare?: number
}

/** A shared 1st place. */
export function isDrawnWin(record: WinRateRecord) {
  return record.placement === 1 && (record.placementShare ?? 1) > 1
}

/** A 1st place nobody else shares. */
export function isOutrightWin(record: WinRateRecord) {
  return record.placement === 1 && (record.placementShare ?? 1) <= 1
}

/** How many players share each placement of one game, by placement. */
export function placementShares(players: Array<{ placement: number }>) {
  const shares = new Map<number, number>()
  for (const player of players) shares.set(player.placement, (shares.get(player.placement) ?? 0) + 1)
  return shares
}

export function countWinsAndDraws(records: WinRateRecord[]) {
  let wins = 0
  let draws = 0
  for (const record of records) {
    if (isDrawnWin(record)) draws++
    else if (record.placement === 1) wins++
  }
  return { wins, draws }
}

/** 0..1. Draws count as neither games nor wins. */
export function winRateOf(player: { gamesPlayed: number, baseWins: number, draws?: number }) {
  const decisiveGames = player.gamesPlayed - (player.draws ?? 0)
  return decisiveGames > 0 ? player.baseWins / decisiveGames : 0
}

/** Whole percent, 0..100. */
export function winRatePercent(player: { gamesPlayed: number, baseWins: number, draws?: number }) {
  return Math.round(winRateOf(player) * 100)
}
