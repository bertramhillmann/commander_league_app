import assert from 'node:assert/strict'
import mongoose from 'mongoose'

const uri = process.env.MONGODB_URI
const expectedDatabase = process.argv[2]
assert(uri && expectedDatabase, 'Usage: node --env-file=.env scripts/migratePlayerCollections.mjs <database>')
const client = new mongoose.mongo.MongoClient(uri)
const db = client.db()
assert.equal(db.databaseName, expectedDatabase, 'The URI points to a different database')

const players = db.collection('players')
const cardpools = db.collection('cardpools')
const decklists = db.collection('decklists')
const embedded = { $or: [{ cardpool: { $exists: true } }, { commanderDecks: { $exists: true } }] }

try {
  await cardpools.createIndex({ playerNameKey: 1 }, { unique: true })
  await decklists.createIndex({ playerNameKey: 1, commanderNameKey: 1 }, { unique: true })
  await decklists.createIndex({ playerName: 1 })

  const result = await client.withSession((session) => session.withTransaction(async () => {
    const source = await players.find(embedded, { session }).toArray()
    let deckCount = 0
    let cardCount = 0

    for (const player of source) {
      const identity = { playerName: player.name, playerNameKey: player.nameKey }
      assert(identity.playerName && identity.playerNameKey, 'Player name or key is missing')
      const pool = { ...identity, cards: player.cardpool ?? [] }
      const poolKey = { playerNameKey: pool.playerNameKey }
      await cardpools.updateOne(poolKey, { $setOnInsert: pool }, { upsert: true, session })
      assert.deepEqual(await cardpools.findOne(poolKey, { session, projection: { _id: 0 } }), pool)
      cardCount += pool.cards.length

      for (const embeddedDeck of player.commanderDecks ?? []) {
        const { _id, ...fields } = embeddedDeck
        const deck = { ...fields, ...identity }
        assert(deck.commanderName && deck.commanderNameKey, 'Commander name or key is missing')
        const deckKey = { ...poolKey, commanderNameKey: deck.commanderNameKey }
        await decklists.updateOne(deckKey, { $setOnInsert: deck }, { upsert: true, session })
        assert.deepEqual(await decklists.findOne(deckKey, { session, projection: { _id: 0 } }), deck)
        deckCount++
      }
    }

    const cleanup = await players.updateMany(embedded, {
      $unset: { cardpool: '', commanderDecks: '' },
    }, { session })
    assert.equal(cleanup.modifiedCount, source.length)
    return { playerCount: source.length, cardCount, deckCount }
  }))

  console.log('Migrated and verified', result)
  console.log('Database totals', {
    embeddedPlayers: await players.countDocuments(embedded),
    cardpools: await cardpools.countDocuments(),
    decklists: await decklists.countDocuments(),
  })
} catch (error) {
  console.error('Migration failed:', error.name, error.code ?? '')
  process.exitCode = 1
} finally {
  await client.close()
}
