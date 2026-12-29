// A demonstration game "played on the online table", to show what such a game records: its length
// on the Games page, plus the play statistics (turn order, cards drawn, commander zone times, …).
//
//   node --env-file=.env scripts/seedDemoPlayedGame.mjs <database>            dry run: print the game
//   node --env-file=.env scripts/seedDemoPlayedGame.mjs <database> --apply    add it (once)
//   node --env-file=.env scripts/seedDemoPlayedGame.mjs <database> --remove   delete it again
//
// The game carries `demo: true` and a `sourceTableId` starting with "demo-". It counts like any
// other game of its league year (2026, the demonstration league), so it moves the demo standings.
import assert from 'node:assert/strict'
import mongoose from 'mongoose'

const uri = process.env.MONGODB_URI
const expectedDatabase = process.argv[2]
const apply = process.argv.includes('--apply')
const remove = process.argv.includes('--remove')
assert(uri && expectedDatabase, 'Usage: node --env-file=.env scripts/seedDemoPlayedGame.mjs <database> [--apply|--remove]')

const SOURCE_TABLE_ID = 'demo-online-table-2026-12-28'
const MINUTE = 60_000
// Monday 28.12.2026, 19:40 German time (CET, UTC+1).
const startedAt = new Date('2026-12-28T18:40:00.000Z')
// 1 h 52 min from the first to the last action; 1 h 34 min of that was play, the rest pauses.
const endedAt = new Date(startedAt.getTime() + 112 * MINUTE)
const durationMs = 94 * MINUTE

const zones = (battlefield, command, graveyard = 0, exile = 0, hand = 0) => {
  const stack = 40_000
  return { battlefield, hand, library: 0, graveyard, exile, command: command - stack, stack, look: 0 }
}

// In seating order; Pierre took the first turn.
const players = [
  {
    name: 'Pierre', commander: 'Gishath, Sun\'s Avatar', placement: 2,
    eliminations: 1, eliminatedBy: 'Franz', commanderCasts: 2,
    playStats: {
      cardsDrawn: 14, graveyardSize: 17, turnOrder: 1,
      commanders: [{
        name: 'Gishath, Sun\'s Avatar', zoneMs: zones(52 * MINUTE, 34 * MINUTE, 8 * MINUTE),
        damageTo: [{ player: 'Thrym', amount: 21 }], damageDealt: 21,
      }],
    },
  },
  {
    name: 'Franz', commander: 'Vraska, Soul of stone', placement: 1,
    eliminations: 2, eliminatedBy: null, commanderCasts: 3,
    playStats: {
      cardsDrawn: 19, graveyardSize: 22, turnOrder: 2,
      commanders: [{
        name: 'Vraska, Soul of stone', zoneMs: zones(61 * MINUTE, 27 * MINUTE, 0, 6 * MINUTE),
        damageTo: [{ player: 'Robert', amount: 14 }, { player: 'Pierre', amount: 9 }], damageDealt: 23,
      }],
    },
  },
  {
    name: 'Thrym', commander: 'Doran, Besieged by Time', placement: 3,
    eliminations: 0, eliminatedBy: 'Pierre', commanderCasts: 2,
    playStats: {
      cardsDrawn: 11, graveyardSize: 13, turnOrder: 3,
      commanders: [{
        name: 'Doran, Besieged by Time', zoneMs: zones(30 * MINUTE, 33 * MINUTE, 12 * MINUTE),
        damageTo: [], damageDealt: 0,
      }],
    },
  },
  {
    name: 'Robert', commander: 'Rona, Herald of Invasion', placement: 4,
    eliminations: 0, eliminatedBy: 'Franz', commanderCasts: 1,
    playStats: {
      cardsDrawn: 9, graveyardSize: 10, turnOrder: 4,
      commanders: [{
        name: 'Rona, Herald of Invasion', zoneMs: zones(20 * MINUTE, 35 * MINUTE),
        damageTo: [{ player: 'Franz', amount: 6 }], damageDealt: 6,
      }],
    },
  },
].map(player => ({ ...player, points: null, decklist: null }))

const client = new mongoose.mongo.MongoClient(uri, { serverSelectionTimeoutMS: 20000 })
const db = client.db()
assert.equal(db.databaseName, expectedDatabase, 'The URI points to a different database')
const games = db.collection('games')

try {
  const existing = await games.findOne({ sourceTableId: SOURCE_TABLE_ID }, { projection: { gameId: 1 } })
  if (remove) {
    const result = await games.deleteOne({ sourceTableId: SOURCE_TABLE_ID, demo: true })
    console.log(result.deletedCount ? `Removed demo game ${existing.gameId}.` : 'No demo game to remove.')
  } else if (existing) {
    console.log(`The demo game is already there: ${existing.gameId}.`)
  } else {
    // Same rule as server/utils/gameIds.ts: the next number after the highest G-ID.
    const last = await games.find({ gameId: /^G\d+$/ }).sort({ gameId: -1 }).limit(1).next()
    const gameId = `G${String(Number(last?.gameId.slice(1) ?? 0) + 1).padStart(4, '0')}`
    const now = new Date()
    const game = {
      gameId, sourceTableId: SOURCE_TABLE_ID, demo: true,
      date: startedAt, league: 2026, hidden: false, players,
      playStats: { startedAt, endedAt, durationMs, turns: 9 },
      createdAt: now, updatedAt: now, __v: 0,
    }
    if (apply) {
      await games.insertOne(game)
      console.log(`Added demo game ${gameId}.`)
    } else {
      console.log(JSON.stringify(game, null, 2))
      console.log(`Dry run: would add ${gameId}. Pass --apply to add it.`)
    }
  }
} finally {
  await client.close()
}
