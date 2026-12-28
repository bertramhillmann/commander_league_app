// Demo tickets for trying out the Tickets page.
//
//   node --env-file=.env scripts/seedDemoTickets.mjs <database>            dry run: print what would be added
//   node --env-file=.env scripts/seedDemoTickets.mjs <database> --apply    add them
//   node --env-file=.env scripts/seedDemoTickets.mjs <database> --remove   delete every demo ticket
//
// Demo tickets carry `demo: true` and show a "Demo" tag on the Tickets page.
import assert from 'node:assert/strict'
import mongoose from 'mongoose'

const uri = process.env.MONGODB_URI
const expectedDatabase = process.argv[2]
const apply = process.argv.includes('--apply')
const remove = process.argv.includes('--remove')
assert(uri && expectedDatabase, 'Usage: node --env-file=.env scripts/seedDemoTickets.mjs <database> [--apply|--remove]')

const key = (name) => String(name ?? '').trim().toLowerCase().replace(/[\s,]+/g, '')
const DAY = 86_400_000

// `daysAgo`: when it was filed; `doneAfter`: days later an admin marked it done.
const TICKETS = [
  {
    category: 'feature',
    title: 'Filter the shop by colour identity',
    description: 'When browsing the shop I would love to filter cards by my commander\'s colour identity, so I only see what fits my deck.',
    daysAgo: 21,
    doneAfter: 6,
    resolution: 'Added a colour-identity filter to the shop page (pages/shop.vue, next to the set filter). It remembers your last choice per device.',
  },
  {
    category: 'bug',
    title: 'Trade dialog does not close on mobile',
    description: 'On my phone the × in the trade dialog does nothing. I have to reload the page.\n\nSteps: open any trade on Android Chrome, tap ×.',
    daysAgo: 14,
    doneAfter: 2,
    resolution: 'The close button sat under the scroll area on small screens. Fixed its stacking in components/trades/TradeDialog.vue.',
  },
  {
    category: 'rule',
    title: 'Can a retired commander be brought back?',
    description: 'If I retire a commander mid-season, can I pick it again in a later draft, or is it gone for the rest of the league?',
    daysAgo: 10,
    doneAfter: 1,
    resolution: 'Clarified in the rules (section "Commanders"): a retired commander stays retired for the current season and can be chosen again next season.',
  },
  {
    category: 'balance',
    title: 'Looster prices feel too high late in the season',
    description: 'By the last month nobody can afford a looster any more. Maybe the price should drop after a certain date?',
    daysAgo: 7,
  },
  {
    category: 'feature',
    title: 'Notify me when someone adds a card from my wantlist',
    description: 'A notification when another player gets a card I have on my wantlist would make trading much easier.',
    daysAgo: 4,
  },
  {
    category: 'bug',
    title: 'Scanner picks the wrong printing for basic lands',
    description: 'Scanning basics always chooses the newest set, even when the card is clearly an older printing.',
    daysAgo: 2,
  },
  {
    category: 'other',
    title: 'Can we get a league Discord channel for trades?',
    description: '',
    daysAgo: 1,
  },
]

const client = new mongoose.mongo.MongoClient(uri)
const db = client.db()
assert.equal(db.databaseName, expectedDatabase, 'The URI points to a different database')
const tickets = db.collection('tickets')

try {
  if (remove) {
    const result = await tickets.deleteMany({ demo: true })
    console.log(`Removed ${result.deletedCount} demo tickets.`)
  } else {
    const players = (await db.collection('players').find({ dormant: { $ne: true } }, { projection: { name: 1 } }).toArray())
      .filter((player) => player.name)
    assert(players.length > 0, 'No players to file tickets')
    const admins = String(process.env.admins ?? '').replace(/[[\]]/g, '').split(/[,\s]+/).filter(Boolean)
    const resolver = admins[0] ?? players[0].name

    const now = Date.now()
    const docs = TICKETS.map((ticket, index) => {
      const author = players[index % players.length].name
      const createdAt = new Date(now - ticket.daysAgo * DAY)
      const done = ticket.doneAfter !== undefined
      const resolvedAt = done ? new Date(createdAt.getTime() + ticket.doneAfter * DAY) : undefined
      return {
        category: ticket.category,
        title: ticket.title,
        description: ticket.description,
        author,
        authorKey: key(author),
        status: done ? 'done' : 'open',
        ...(ticket.resolution ? { resolution: ticket.resolution } : {}),
        ...(done ? { resolvedBy: resolver, resolvedAt } : {}),
        demo: true,
        createdAt,
        updatedAt: resolvedAt ?? createdAt,
      }
    })

    for (const doc of docs) {
      console.log(`${doc.status.padEnd(4)} ${doc.category.padEnd(7)} ${doc.author.padEnd(10)} ${doc.title}`)
    }

    if (apply) {
      const result = await tickets.insertMany(docs)
      console.log(`Added ${result.insertedCount} demo tickets.`)
    } else {
      console.log('\nDry run: nothing written. Add --apply to insert these tickets.')
    }
  }
} finally {
  await client.close()
}
