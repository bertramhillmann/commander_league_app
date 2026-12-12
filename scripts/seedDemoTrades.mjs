// Demo trades for trying out the Trades page.
//
//   node --env-file=.env scripts/seedDemoTrades.mjs <database>            dry run: print what would be added
//   node --env-file=.env scripts/seedDemoTrades.mjs <database> --apply    add them
//   node --env-file=.env scripts/seedDemoTrades.mjs <database> --remove   delete every demo trade
//
// Demo trades carry `demo: true` and show a "Demo" tag on the Trades page.
// Note: while the app runs, its notifications plugin reports new trades to the players involved.
import assert from 'node:assert/strict'
import mongoose from 'mongoose'

const uri = process.env.MONGODB_URI
const expectedDatabase = process.argv[2]
const apply = process.argv.includes('--apply')
const remove = process.argv.includes('--remove')
assert(uri && expectedDatabase, 'Usage: node --env-file=.env scripts/seedDemoTrades.mjs <database> [--apply|--remove]')

const MAIN_PLAYER = 'birt'
const FALLBACK_CARDS = [
  'Sol Ring', 'Arcane Signet', 'Swords to Plowshares', 'Counterspell', 'Cultivate', 'Rhystic Study',
  'Smothering Tithe', 'Lightning Greaves', 'Beast Within', 'Chaos Warp', 'Demonic Tutor', 'Path to Exile',
  'Cyclonic Rift', 'Dockside Extortionist', 'Eternal Witness', 'Command Tower', 'Kodama\'s Reach', 'Anguished Unmaking',
]

const key = (name) => String(name ?? '').trim().toLowerCase().replace(/[\s,]+/g, '')
const DAY = 86_400_000

// Small seeded random, so a dry run and the following --apply produce the same trades.
let seed = 2027
function random() {
  seed = (seed * 1103515245 + 12345) % 2 ** 31
  return seed / 2 ** 31
}
const pick = (list) => list[Math.floor(random() * list.length)]
function pickSome(list, min, max) {
  const pool = [...new Set(list)]
  const count = Math.min(pool.length, min + Math.floor(random() * (max - min + 1)))
  const chosen = []
  while (chosen.length < count) {
    const card = pool.splice(Math.floor(random() * pool.length), 1)[0]
    chosen.push(card)
  }
  return chosen
}

const client = new mongoose.mongo.MongoClient(uri)
const db = client.db()
assert.equal(db.databaseName, expectedDatabase, 'The URI points to a different database')
const trades = db.collection('trades')

try {
  if (remove) {
    const result = await trades.deleteMany({ demo: true })
    console.log(`Removed ${result.deletedCount} demo trades.`)
  } else {
    const players = await db.collection('players').find({}, { projection: { name: 1, nameKey: 1 } }).toArray()
    const main = players.find((player) => key(player.nameKey ?? player.name) === MAIN_PLAYER)
    assert(main, `Player "${MAIN_PLAYER}" not found`)
    const others = players.filter((player) => player !== main && player.name)
    assert(others.length > 0, 'No other players to trade with')

    // Cards each player owns (names only), so requests look plausible.
    const pools = new Map()
    for (const pool of await db.collection('cardpools').find({}, { projection: { playerNameKey: 1, cards: 1 } }).toArray()) {
      const names = (pool.cards ?? []).map((card) => (typeof card === 'string' ? card : card?.name)).filter(Boolean)
      pools.set(pool.playerNameKey, names)
    }
    const cardsOf = (player) => {
      const owned = pools.get(key(player.nameKey ?? player.name)) ?? []
      return owned.length >= 3 ? owned : FALLBACK_CARDS
    }
    const toCards = (names) => names.map((name) => ({ name }))

    const now = Date.now()
    const plan = [
      { birtAsks: true, status: 'open' },
      { birtAsks: true, status: 'open' },
      { birtAsks: true, status: 'closed' },
      { birtAsks: false, status: 'open' },
      { birtAsks: false, status: 'open' },
      { birtAsks: false, status: 'closed' },
      { birtAsks: true, status: 'closed' },
      { birtAsks: false, status: 'closed' },
    ]

    // One open trade per requester → owner pair, like the app itself keeps it.
    const openPairs = new Set()
    const docs = plan.map(({ birtAsks, status }, index) => {
      let other = others[index % others.length]
      for (let tries = 0; status === 'open' && tries < others.length; tries++) {
        const pair = birtAsks ? `${main.nameKey}>${other.nameKey}` : `${other.nameKey}>${main.nameKey}`
        if (!openPairs.has(pair)) {
          openPairs.add(pair)
          break
        }
        other = others[(others.indexOf(other) + 1) % others.length]
      }
      const requester = birtAsks ? main : other
      const owner = birtAsks ? other : main
      const createdAt = new Date(now - (4 + Math.floor(random() * 50)) * DAY)
      const updatedAt = status === 'closed'
        ? new Date(createdAt.getTime() + (1 + Math.floor(random() * 6)) * DAY)
        : new Date(createdAt.getTime() + Math.floor(random() * 3) * DAY)
      return {
        requester: requester.name,
        requesterKey: requester.nameKey ?? key(requester.name),
        owner: owner.name,
        ownerKey: owner.nameKey ?? key(owner.name),
        requestedCards: toCards(pickSome(cardsOf(owner), 1, 3)),
        offeredCards: toCards(random() < 0.65 ? pickSome(cardsOf(requester), 1, 2) : []),
        status,
        demo: true,
        createdAt,
        updatedAt,
      }
    })

    for (const doc of docs) {
      const cards = (list) => list.map((card) => card.name).join(', ') || '—'
      console.log(`${doc.status.padEnd(6)} ${doc.requester} asks ${doc.owner}: ${cards(doc.requestedCards)} | offers: ${cards(doc.offeredCards)}`)
    }

    if (apply) {
      const result = await trades.insertMany(docs)
      console.log(`Added ${result.insertedCount} demo trades.`)
    } else {
      console.log('\nDry run: nothing written. Add --apply to insert these trades.')
    }
  }
} catch (error) {
  console.error('Seeding failed:', error.message)
  process.exitCode = 1
} finally {
  await client.close()
}
