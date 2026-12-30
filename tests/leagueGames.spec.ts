import { mock } from 'node:test'
import { expect, test } from '@playwright/test'
import { Decklist } from '../server/models/Decklist'
import { Game } from '../server/models/Game'
import { Player } from '../server/models/Player'
import { Settings } from '../server/models/Settings'
import { filterGamesToScope, loadLeagueInput } from '../server/utils/leagueGames'

test('server replay uses one settings read for both game selection and scoring', async () => {
  function query(rows: unknown[]) {
    return {
      select() { return this },
      sort() { return this },
      lean() { return Promise.resolve(rows) },
    }
  }

  const demo = { enabled: true, year: 2026 }
  try {
    const settings = mock.method(Settings, 'findOne', () => ({ lean: async () => ({ demo }) }))
    mock.method(Player, 'find', () => query([{ name: 'Ada' }]))
    mock.method(Decklist, 'find', () => query([]))
    const games = mock.method(Game, 'find', () => query([]))

    const { input } = await loadLeagueInput()
    expect(settings.mock.callCount()).toBe(1)
    expect(input.rawSettings?.demo).toEqual(demo)
    expect(input.roster).toEqual(['Ada'])
    expect(games.mock.calls[0].arguments).toEqual([
      { hidden: { $ne: true }, league: demo.year }, { 'players.decklist': 0 },
    ])
  } finally {
    mock.restoreAll()
  }
})

test('league windows include both endpoints and support legacy string dates', () => {
  const start = new Date('2026-01-01')
  const end = new Date('2026-12-31')
  const games = [{ date: start.toISOString() }, { date: end }, { date: 'invalid' }, { date: '2027-01-01' }]
  expect(filterGamesToScope(games, {
    kind: 'window', startMs: start.getTime(), endMs: end.getTime(),
  })).toEqual(games.slice(0, 2))
})
