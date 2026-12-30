import mongoose from 'mongoose'
import { Failure, type Api } from './api'
import { policy } from './permissions'
import { api, audience, now, type Entry, type Job } from './store'

export async function verifyLog(client: Api) {
  const p = policy(client.c,await client.server())
  const channel = await client.request('/channels/' + client.c.log)
  p.log(channel)
  return channel
}

export function message(entry: Entry) {
  return { allowed_mentions: { parse: [] }, nonce: entry.nonce, enforce_nonce: true,
    embeds: [{ title: entry.title, description: entry.text, color: entry.color, timestamp: new Date(entry.at).toISOString() }] }
}

export async function deliver(source: 'discordLinks' | 'discordRooms') {
  const queue = mongoose.connection.db!.collection<Job>(source)
  const job = await queue.findOne({
    'events.0': { $exists: true }, sending: { $exists: false },
    $or: [{ sendAfter: { $exists: false } },{ sendAfter: { $lte: now() } }],
  }, { sort: { sendAfter: 1 } })
  const entry = job?.events?.[0]
  if (!job || !entry) return
  const head = { _id: job._id, 'events.0.nonce': entry.nonce, sending: { $exists: false } }
  if (entry.at < now() - 86400000 || entry.audience !== audience(api.c)) {
    await queue.updateOne(head,{ $pop: { events: -1 }, $set: { delivery: 'Expired or changed audience' }, $unset: { retries: '', sendAfter: '' } })
    return
  }
  let sending = false
  try {
    await verifyLog(api)
    if (!(await queue.updateOne(head,{ $set: { sending: entry.nonce, delivery: 'Sending or unresolved' } })).modifiedCount) return
    sending = true
    await api.request('/channels/' + api.c.log + '/messages','POST',message(entry))
    await queue.updateOne({ _id: job._id, sending: entry.nonce },{ $pop: { events: -1 }, $unset: { sending: '', sendAfter: '', retries: '' }, $set: { delivered: now(), delivery: 'Delivered' } })
  } catch (e) {
    // A worker that dies after claiming, or loses the POST response, leaves a review marker.
    if (sending && (!(e instanceof Failure) || !e.status || e.status >= 500)) return
    const retries = (job.retries || 0) + 1
    const delay = Math.max(e instanceof Failure ? e.delay : 0, Math.min(3600000,10000 * 2 ** retries))
    await queue.updateOne(sending ? { _id: job._id, sending: entry.nonce } : head, {
      $unset: { sending: '' }, $set: { retries, sendAfter: retries >= 8 ? entry.at+86400001 : now()+delay,
        delivery: e instanceof Failure ? e.message : 'Log unavailable' },
    })
  }
}
