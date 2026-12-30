import { expect, test } from '@playwright/test'
import { buildCommanderPlacementTimeline, buildPlayerCommanderTimelines } from '../utils/commanderTimeline'
import { groupCommanderRecords, summarizeCommanderRecords, type PlayerGameRecord, type ProcessedGame } from '../utils/league/engine'

function record(commander: string, placement: number, mmr: number) {
  return {
    commander, placement, playerCount: 4, commanderMMRAfter: mmr, commanderMMRDelta: 12,
    basePoints: placement === 1 ? 1.23456 : 0, finalPoints: 1.1112, lPoints: 1.375,
  } as PlayerGameRecord
}

test('interleaved commanders keep separate streaks in chronological game order', () => {
  const games = ['a', 'b', 'missing', 'c', 'd'].map(gameId => ({
    gameId, date: '2026-03-10T12:00:00Z',
  })) as ProcessedGame[]
  const records = {
    d: record('A', 4, 0), b: record('B', 1, 3000),
    a: record('A', 2, 0), c: record('A', 1, 3000),
  }
  const charts = buildPlayerCommanderTimelines(games, records)
  const a = charts.get('A')!
  expect(a.timeline).toEqual(buildCommanderPlacementTimeline(games, { P: records }, 'P', 'A'))
  expect(a.timeline.map(p => p.gamesWithCommander)).toEqual([1, 2, 3])
  expect(a.mmrTimeline.map(p => [p.gameId, p.tierChange])).toEqual([
    ['a', null], ['c', 'rise'], ['d', 'drop'],
  ])
  expect(charts.get('B')!.timeline[0].tierChange).toBeNull()
})

test('pairing metrics preserve record order and retain full scoring precision', () => {
  const groups = groupCommanderRecords([record('A', 1, 900), record('B', 2, 700), record('A', 4, 800)])
  const records = groups.get('A')!
  expect(records.at(-1)?.commanderMMRAfter).toBe(800)
  expect(summarizeCommanderRecords(records)).toEqual({
    plays: 2, first: 1, second: 0, last: 1, winRate: 50, avgBasePoints: 0.61728,
    avgPlacement: 2.5, bestGame: 1.23456, totalBasePoints: 1.23456,
    totalFinalPoints: 2.2224, totalLPoints: 2.75, totalLosses: 1,
  })
  expect(summarizeCommanderRecords([])).toBeNull()
})
