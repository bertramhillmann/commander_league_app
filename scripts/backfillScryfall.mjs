import mongoose from 'mongoose'
import { initializeCatalog, runCatalogCycle } from '../server/utils/scryfallCatalog.mjs'

const uri = process.env.NUXT_MONGODB_URI || process.env.MONGODB_URI
if (!uri || !process.argv[2]) throw new Error('Usage: node --env-file=.env scripts/backfillScryfall.mjs <database>')
const client = new mongoose.mongo.MongoClient(uri)
try {
  const db = client.db()
  if (db.databaseName !== process.argv[2]) throw new Error('MongoDB URI points to a different database')
  await initializeCatalog(db)
  const stats = await runCatalogCycle(db, { forceBulk: true })
  if (!stats) throw new Error('Catalog worker is busy or Scryfall cooldown is active')
  console.log(stats)
} finally {
  await client.close()
}
