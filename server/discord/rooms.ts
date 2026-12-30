import { config, snowflake } from './config'
import { adapter, check, Failure, type Api } from './api'
import { policy, transmit, type Channel } from './permissions'
import { db, now, event, free, lease, release, failure, type Room } from './store'

const gold = 0xcda449
const label = (id: string) => 'Table ' + id.slice(0,6)
// After the game, how often the channel is checked for seated players still in it.
export const recheck = 15000

// Only launch inserts have an intent. No scan of historical results or channel names.
export async function drain() {
  const { states, rooms } = db()
  const cursor = states.find({ $or: [{ discord: { $exists: true } },{ terminal: { $exists: true } }] }, { projection: { discord: 1, terminal: 1 } })
  for await (const { _id, discord, terminal } of cursor) {
    if (discord) {
      await rooms.updateOne({ _id },{ $setOnInsert: { ...discord, due: now() } },{ upsert: true })
      await states.updateOne({ _id }, { $unset: { discord: '' } })
    }
    if (!terminal) continue
    const room = await rooms.findOne({ _id })
    if (room && !room.closed) {
      const { at, discard, result } = terminal
      const description = [label(_id),result,room.channel ? 'Voice closes when the last player leaves' : ''].filter(Boolean).join(' · ')
      // The channel outlives the game: cleanup deletes it once no seated player is in it.
      await rooms.updateOne({ _id, closed: { $exists: false } }, {
        $set: { closed: at, ready: false, due: now() },
        $push: { events: event(discard ? 'Match Discarded' : 'Match Finished',description,gold,at) },
      })
    }
    await states.deleteOne({ _id, 'terminal.at': terminal.at })
  }
}

export function owned(room: Room, ch: Channel) {
  check(snowflake(room.channel) && ch.id === room.channel && ch.guild_id === room.target.split('/')[1] &&
    ch.parent_id === room.arena && ch.type === 2, 'Room ownership mismatch')
}
export async function remove(api: Api, room: Room) {
  if (!room.channel) {
    check(!room.creating, 'Review ambiguous create')
    return ''
  }
  const path = '/channels/' + room.channel
  try {
    owned(room,await api.request(path))
    await api.request(path,'DELETE')
    return 'Voice Channel Deleted'
  } catch (e) {
    if (e instanceof Failure && e.status === 404 && e.code === 10003) return 'Voice Channel Already Absent'
    throw e
  }
}

// Whether a seated player is still connected to the room's channel. Being elsewhere in voice
// (a channel the bot cannot open answers 403), not in voice at all, or off the server does not
// count. Discord documents both 10065 and 40032 for "not in voice". Anything else is thrown,
// so the channel stays.
export async function occupied(api: Api, room: Room) {
  if (!room.channel) return false
  for (const id of room.seats || []) {
    check(snowflake(id),'Invalid seat')
    try {
      const state = await api.request(api.guild + '/voice-states/' + id)
      if (state?.channel_id === room.channel) return true
    } catch (e) {
      if (e instanceof Failure && (e.status === 403 || [10007,10065,40032].includes(e.code))) continue
      throw e
    }
  }
  return false
}

export async function provision(api: Api, room: Room, seats: string[], guard: (creating?: boolean) => Promise<void>, save: (channel: string) => Promise<void>) {
  const { c, request } = api
  check(seats.length >= 2 && seats.length <= 5 && new Set(seats).size === seats.length,'Incomplete roster')
  const p = policy(c,await api.server())
  const arena = await request('/channels/' + room.arena)
  check(arena.type === 4,'Arena must be a category')
  p.voice(arena)
  for (const id of seats) {
    const m = await api.member(id)
    check(m && !m.pending && !m.user.bot, 'Waiting for membership')
  }
  if (!room.channel) {
    check(!room.creating,'Review ambiguous create')
    await guard(true)
    const created = await request(api.guild + '/channels','POST',{ name: 'LCL ' + room._id, type: 2, parent_id: room.arena, user_limit: 0 })
    check(snowflake(created.id),'Unknown creation outcome')
    await save(created.id)
    room.channel = created.id
  }
  const path = '/channels/' + room.channel
  const before: Channel = await request(path)
  owned(room,before)
  p.voice(before,seats)
  for (const id of seats) {
    if (before.permission_overwrites.some(o => o.type === 1 && o.id === id)) continue
    await guard()
    await request(path + '/permissions/' + id,'PUT',{ type: 1, allow: transmit.toString(), deny: '0' })
  }
  const after: Channel = await request(path)
  owned(room,after)
  p.voice(after,seats)
  check(seats.every(id => after.permission_overwrites.some(o => o.type === 1 && o.id === id)), 'Seat permissions incomplete')
  await guard()
}

export async function workRoom(cleanup: boolean) {
  const { rooms, states, links } = db()
  const room = await rooms.findOneAndUpdate({ ...free(), rehearsal: { $ne: true }, done: { $ne: true }, closed: { $exists: cleanup }, due: { $lte: now() } },
    { $set: lease() }, { sort: { due: 1 }, returnDocument: 'after' })
  if (!room) return
  const claim = { _id: room._id, lease: room.lease }
  const live = { ...claim, closed: { $exists: false } }
  let posting = false
  try {
    const [app,guild] = room.target.split('/')
    check(config.app === app && config.guild === guild,'Installation changed')
    const api = adapter({ ...config, arena: room.arena, judge: room.judge })
    if (cleanup) {
      await api.application()
      // Kept while any seated player talks on; empty, it goes. One nobody joined goes at once.
      if (await occupied(api,room)) {
        await rooms.updateOne(claim,{ $set: { due: now() + recheck, attempts: 0 }, $unset: { ...release, error: '' } })
        return
      }
      const title = await remove(api,room)
      await links.updateMany({ rooms: room._id },{ $pull: { rooms: room._id } })
      await rooms.updateOne(claim,{ $set: { done: true }, $unset: { ...release, error: '' },
        ...(title ? { $push: { events: event(title,label(room._id),0x808690) } } : {}) })
      return
    }
    const roster = await links.find({ key: { $in: room.keys }, target: room.target }).toArray()
    check(roster.length === room.keys.length && roster.length >= 2 && roster.length <= 5,'Waiting for linked seats')
    const seats = roster.map(l => l._id)
    for (const l of roster) {
      check((await links.updateOne({ _id: l._id, key: l.key, version: l.version }, { $addToSet: { rooms: room._id } })).matchedCount,'Link changed')
    }
    async function guard(creating = false) {
      check(await states.findOne({ _id: room!._id, terminal: { $exists: false } },{ projection: { _id: 1 } }), 'Table ended')
      check((await rooms.updateOne({ ...live, until: { $gt: now() } }, { $set: { until: now()+120000, seats, ...(creating ? { creating: true } : {}) } })).matchedCount,'Expired claim')
      posting = creating
    }
    await provision(api,room,seats,guard,async channel => {
      posting = false
      check((await rooms.updateOne(claim,{ $set: { channel, creating: false } })).matchedCount,'Expired claim')
    })
    await rooms.updateOne(live,{ $set: { ready: true, published: true, due: now()+300000, attempts: 0 }, $unset: { ...release, error: '' },
      ...(!room.published ? { $push: { events: event('Match Voice Ready',label(room._id) + ' · ' + room.names.join(', '),gold,room.started) } } : {}) })
  } catch (e) {
    const issue = failure(e,room.attempts || 0)
    const rejected = posting && e instanceof Failure && [400,401,403,404,429].includes(e.status)
    await rooms.updateOne(cleanup ? claim : live,{ $unset: release, $set: { ...issue, ready: false, ...(rejected ? { creating: false } : {}) },
      ...(issue.attempts === 3 && !issue.error.startsWith('Waiting') ? { $push: { events: event('Discord Integration Error',label(room._id) + ' · Check Arena permissions and room status',0xcb4747) } } : {}) })
  } finally {
    // A finish can race the last permission write. Keep the closed room's due time.
    await rooms.updateOne(claim,{ $unset: release })
  }
}
