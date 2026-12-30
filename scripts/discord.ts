import mongoose from 'mongoose'
import { createHash } from 'node:crypto'
import { config as c, snowflake } from '../server/discord/config'
import { check, Failure } from '../server/discord/api'
import { policy } from '../server/discord/permissions'
import { api, audience, clean, db, event, identity, now, type Room } from '../server/discord/store'
import { message, verifyLog } from '../server/discord/log'
import { planRole } from '../server/discord/roles'
import { provision, owned, remove } from '../server/discord/rooms'
import { Player } from '../server/models/Player'

const [command = 'check', confirmation] = process.argv.slice(2)
const safe = (e: unknown) => e instanceof Failure ? e.message : 'Unavailable'
const fingerprint = () => createHash('sha256').update(audience(c) + '/' + Math.floor(now()/300000)).digest('hex').slice(0,12)

async function report(label: string, fn: () => Promise<unknown>) {
  try { console.log(label,await fn()) }
  catch (e) { console.log(label,safe(e)); process.exitCode = 1 }
}

async function diagnostics() {
  console.log(new Date().toISOString(), 'OAuth', c.secret && c.callback ? 'Configured, callback unverified' : 'Not configured')
  await report('Application',async () => clean((await api.application()).name))
  await report('Guild',async () => {
    const server = await api.server()
    const p = policy(c,server)
    console.log(clean(server.g.name),c.guild,'Bot',clean(server.bot.user.username),'Join',p.join && !!c.callback && !!c.secret)
    await report('League Member',async () => clean(p.badge(await api.request(api.guild + '/channels')).name))
    await report('Judge',async () => clean(p.role(c.judge).name))
    await report('Arena',async () => {
      const arena = await api.request('/channels/' + c.arena)
      check(arena.type === 4,'Not a category')
      p.voice(arena)
      return clean(arena.name)
    })
    await report('Private log',async () => [clean((await verifyLog(api)).name),c.log,'Test confirmation',fingerprint()])
    return 'Checked'
  })
  await report('Database',async () => {
    await connect()
    const { links, rooms, attempts } = db()
    const active = await Player.distinct('nameKey',{ dormant: { $ne: true } })
    const last = async (field: 'checked' | 'delivered') => {
      const times = await Promise.all([links,rooms].map(async col => (await col.find().sort({ [field]: -1 }).limit(1).next() as any)?.[field] || 0))
      return Math.max(...times) ? new Date(Math.max(...times)) : 'Unavailable'
    }
    return {
      active: active.length, linkedActive: await links.countDocuments({ key: { $in: active }, target: identity(c) }),
      pendingOAuth: await attempts.countDocuments({ expires: { $gt: new Date() } }),
      managed: await links.countDocuments({ managed: true }),
      rooms: await rooms.countDocuments({ ready: true, rehearsal: { $ne: true } }),
      pendingCleanup: await rooms.countDocuments({ closed: { $exists: true }, done: { $ne: true } }),
      lastSync: await last('checked'), lastDelivery: await last('delivered'),
      issues: await Promise.all([links,rooms].map(col => col.find({ $or: [{ error: { $exists: true } },{ delivery: { $exists: true, $ne: 'Delivered' } }] },
        { projection: { _id: 0, error: 1, delivery: 1 } }).sort({ due: -1 }).limit(5).toArray())),
    }
  })
}
async function connect() {
  check(process.env.MONGODB_URI,'Database not configured')
  await mongoose.connect(process.env.MONGODB_URI,{ autoCreate: false, autoIndex: false, serverSelectionTimeoutMS: 5000 })
}
async function main() {
  check(process.env.discordOperator === 'live' && !process.env.CI,'Explicit live operator opt-in required')
  if (command === 'check') return diagnostics()
  await connect()
  const { rooms, links } = db()
  if (command === 'preview') {
    for await (const link of links.find({ target: identity(c) })) console.log(clean(link.name),await planRole(link))
    return
  }
  if (command === 'test') {
    await verifyLog(api)
    check(confirmation === fingerprint(),'Confirm the current destination using a fresh check')
    await mongoose.connection.db!.collection<{ _id: string }>('discordTests').insertOne({ _id: confirmation })
    await api.request('/channels/' + c.log + '/messages','POST',message(event('LCL Bot Log Test','Test message · Delivery to this private channel works')))
    console.log('Delivered')
    return
  }
  check(confirmation === 'confirm' && ['prepare','inspect','cleanup'].includes(command),'Explicit rehearsal confirmation required')
  const id = 'rehearsal-' + c.guild
  const previous = await rooms.findOne({ _id: id, rehearsal: true })
  if (command === 'prepare') {
    check(!previous,'Review the existing rehearsal')
    const ids = (process.env.discordRehearsalMembers || '').split(',')
    check(ids.length === 5 && ids.every(snowflake) && new Set(ids).size === 5,'Expected four players and one spectator')
    const server = await api.server()
    const p = policy(c,server)
    const spectator = await api.member(ids[4]!)
    check(spectator && !spectator.pending && !spectator.user.bot && !spectator.roles.includes(c.judge) && p.effective(spectator.roles) !== -1n && spectator.user.id !== server.g.owner_id,'Expected an ordinary spectator')
    const room: Room = { _id: id, rehearsal: true, target: identity(c), arena: c.arena, judge: c.judge, keys: [], names: [], started: now(), due: now(), seats: ids.slice(0,4) }
    await rooms.insertOne(room)
    await provision(api,room,room.seats!,async creating => {
      if (creating) await rooms.updateOne({ _id: id },{ $set: { creating: true } })
    },async channel => { await rooms.updateOne({ _id: id },{ $set: { channel, creating: false } }) })
    console.log('Prepared',room.channel)
    return
  }
  check(previous && previous.target === identity(c) && previous.arena === c.arena && previous.judge === c.judge,'No matching rehearsal')
  const p = policy(c,await api.server())
  if (command === 'cleanup') {
    console.log(await remove(api,previous))
    await rooms.deleteOne({ _id: id, rehearsal: true, started: previous.started })
  } else {
    const channel = await api.request('/channels/' + previous.channel)
    owned(previous,channel)
    p.voice(channel,previous.seats)
    check(previous.seats?.every(id => channel.permission_overwrites.some((o: any) => o.type === 1 && o.id === id)), 'Incomplete seats')
    console.log('Checked',channel.id)
  }
}
main().catch(e => { console.error(safe(e)); process.exitCode = 1 }).finally(() => mongoose.disconnect())
