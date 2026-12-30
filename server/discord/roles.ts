import { Player } from '../models/Player'
import { config as c, enabled } from './config'
import { check } from './api'
import { policy } from './permissions'
import { api, assertTarget, db, event, failure, free, lease, now, release, type Link } from './store'

export function scheduleRole(key: string) {
  if (enabled) void db().links.updateOne({ key }, { $set: { due: now() } }).catch(() => {})
}

export function decision(active: boolean, member: { pending?: boolean, roles: string[] } | null, role: string, managed: boolean) {
  if (!member) return 'Absent'
  if (member.roles.includes(role)) return active ? 'League Member' : managed ? 'DELETE' : 'Manual role requires review'
  if (member.pending) return 'Screening'
  return active ? 'PUT' : 'Spectator'
}

async function eligible(link: Link) {
  if (!link.key) return false
  const p = await Player.findOne({ nameKey: link.key }).select('dormant').lean()
  return !!p && p.dormant !== true
}

export async function planRole(link: Link) {
  assertTarget(link)
  const p = policy(c,await api.server())
  p.badge(await api.request(api.guild + '/channels'))
  const member = await api.member(link._id)
  return decision(await eligible(link),member,c.member,!!(link.managed || link.granting))
}

export async function sync() {
  const { links } = db()
  const link = await links.findOneAndUpdate({ due: { $lte: now() }, ...free() }, { $set: lease() }, { sort: { due: 1 }, returnDocument: 'after' })
  if (!link) return
  const claim = { _id: link._id, lease: link.lease }
  try {
    let status: string = await planRole(link)
    const grant = status === 'PUT'
    const change = grant || status === 'DELETE'
    if (change) {
      check((await links.updateOne({ ...claim, until: { $gt: now() }, version: link.version },
        { $set: { granting: grant } })).matchedCount, 'Stale role job')
      await api.request(api.guild + '/members/' + link._id + '/roles/' + c.member,status)
      status = grant ? 'League Member' : 'Spectator'
    }
    const active = await eligible(link)
    const managed = grant || (status === 'League Member' && !!(link.managed || link.granting))
    const due = !link.key && !managed ? Number.MAX_SAFE_INTEGER : active !== (status === 'League Member') && change ? now() : now() + 540000 + Math.random()*60000
    await links.updateOne(claim, {
      $unset: { ...release, error: '', granting: '' }, $set: { checked: now(), attempts: 0, managed, status, due },
      ...(change ? { $push: { events: event(grant ? 'League Member Assigned' : 'League Member Removed',link.name + (grant ? ' · Active league participant' : ' · Participation or link ended'),grant ? 0x55ad77 : 0xdca448) } } : {}),
    })
  } catch (e) {
    const issue = failure(e,link.attempts || 0)
    await links.updateOne(claim,{ $unset: release, $set: issue,
      ...(issue.attempts === 3 ? { $push: { events: event('Discord Integration Error','Role sync · Check Manage Roles and hierarchy',0xcb4747) } } : {}) })
  }
}
