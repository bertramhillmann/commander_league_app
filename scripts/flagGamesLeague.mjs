import assert from 'node:assert/strict'
import mongoose from 'mongoose'

// Flags every game with `league: <year>`; with --missing-only, only games that have no league yet.
// Usage: node --env-file=.env scripts/flagGamesLeague.mjs <database> <year> [--missing-only]
const uri = process.env.MONGODB_URI
const [expectedDatabase, yearArg, flag] = process.argv.slice(2)
const year = Number(yearArg)
assert(uri && expectedDatabase && Number.isInteger(year), 'Usage: node --env-file=.env scripts/flagGamesLeague.mjs <database> <year> [--missing-only]')

const client = new mongoose.mongo.MongoClient(uri, { serverSelectionTimeoutMS: 20000 })
const db = client.db()
assert.equal(db.databaseName, expectedDatabase, 'The URI points to a different database')

try {
  const games = db.collection('games')
  const filter = flag === '--missing-only' ? { league: { $exists: false } } : {}
  const result = await games.updateMany(filter, { $set: { league: year } })
  await games.createIndex({ league: 1 })
  console.log(`${db.databaseName}: ${result.matchedCount} games matched, ${result.modifiedCount} flagged with league ${year}.`)
  console.log(await games.aggregate([{ $group: { _id: '$league', games: { $sum: 1 } } }, { $sort: { _id: 1 } }]).toArray())
} finally {
  await client.close()
}
