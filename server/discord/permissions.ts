import { check, type Api } from './api'
import { snowflake, type Config } from './config'

const bits = (...positions: number[]) => positions.reduce((v, i) => v | (BigInt(1) << BigInt(i)), BigInt(0))
const admin = bits(3), view = bits(10), connect = bits(20), roles = bits(28), channels = bits(4)
export const transmit = bits(9,21,25)
const write = bits(6,11,13,17,29,34,35,36,38,46,49,50) | channels | roles
const elevated = bits(1,2,3,4,5,7,13,17,19,22,23,24,27,28,29,30,33,34,40,41)
const has = (value: bigint, mask: bigint) => (value & mask) === mask
type Role = { id: string, permissions: string, position: number, managed?: boolean, name: string, tags?: { bot_id?: string } }
type Overwrite = { id: string, type: number, allow: string, deny: string }
export type Channel = { id: string, guild_id: string, type: number, name: string, permission_overwrites: Overwrite[], parent_id?: string, user_limit?: number }

export function policy(c: Config, { g, bot }: Awaited<ReturnType<Api['server']>>) {
  const all: Role[] = g.roles
  function role(id: string) {
    const r = all.find(r => r.id === id)
    check(r && /^\d+$/.test(r.permissions), 'Missing role')
    return r
  }
  const elevatedRole = (id: string) => !!(BigInt(role(id).permissions) & admin)
  // The bot's own integration role: Discord assigns it to this bot only.
  const botRole = (o: Overwrite) => !o.type && bot.roles.includes(o.id) && role(o.id).tags?.bot_id === c.app
  const height = Math.max(...bot.roles.map((id: string) => role(id).position), 0)
  function effective(ids: string[], ch?: Channel, user?: string) {
    let p = [c.guild,...ids].reduce((v,id) => v | BigInt(role(id).permissions), BigInt(0))
    if (p & admin) return -BigInt(1)
    const ow = ch?.permission_overwrites || []
    function apply(list: Overwrite[]) {
      p &= ~list.reduce((v,o) => v | BigInt(o.deny), BigInt(0))
      p |= list.reduce((v,o) => v | BigInt(o.allow), BigInt(0))
    }
    apply(ow.filter(o => o.id === c.guild))
    apply(ow.filter(o => o.type === 0 && ids.includes(o.id)))
    apply(ow.filter(o => o.type === 1 && o.id === user))
    return p
  }
  const base = effective(bot.roles)
  // Channel role allows override role denies. Check the combined non-admin
  // audience as well as @everyone, including inherited guild permissions.
  const ordinary = all.filter(r => r.id !== c.guild && !elevatedRole(r.id) && r.tags?.bot_id !== c.app).map(r => r.id)
  check(!(base & admin), 'Bot must not have Administrator')
  function target(ch: Channel, id: string, type: number) {
    check(snowflake(id) && ch.id === id && ch.guild_id === c.guild && ch.type === type && Array.isArray(ch.permission_overwrites), 'Wrong channel or type')
    for (const o of ch.permission_overwrites) {
      check([0,1].includes(o.type) && /^\d+$/.test(o.allow) && /^\d+$/.test(o.deny), 'Invalid overwrite')
      if (!o.type) role(o.id)
    }
  }
  function technical() {
    if (c.reader === null) return
    const r = role(c.reader)
    check(!r.managed && r.position > height && !(BigInt(r.permissions) & elevated), 'Unsafe technical role')
  }
  function badge(list: Channel[]) {
    const r = role(c.member)
    if (c.reader) check(role(c.reader).position > height, 'Check technical role hierarchy')
    check(!r.managed && !(BigInt(r.permissions) & elevated) && height > r.position && role(c.judge).position > height && has(base, roles), 'Check Manage Roles, badge and hierarchy')
    check(list.every(ch => ch.guild_id === c.guild && ch.permission_overwrites.every(o => o.id !== r.id || !(BigInt(o.allow) & (view | elevated)))), 'Badge opens restricted channels')
    return r
  }
  function voice(ch: Channel, seats: string[] = []) {
    const child = ch.type === 2
    target(ch, child ? ch.id : c.arena, child ? 2 : 4)
    if (child) check(ch.parent_id === c.arena && ch.user_limit === 0, 'Wrong Arena or limit')
    const listen = view | connect
    check(role(c.judge).position > height && !elevatedRole(c.judge) && !role(c.judge).managed, 'Check Judge hierarchy')
    check(has(effective([c.judge], ch), listen | transmit), 'Check Judge voice')
    check(has(effective(bot.roles, ch, c.app), listen | transmit | channels | roles), 'Check bot Manage Channels, Manage Permissions and voice')
    check(has(effective([], ch), listen) && !(effective([], ch) & (transmit | bits(42,45))), 'Unsafe spectator defaults')
    for (const id of ordinary) {
      if (id !== c.judge) check(!(effective([id],ch) & (transmit | bits(42,45))), 'Role can transmit as spectator')
    }
    for (const o of ch.permission_overwrites) {
      if (o.id === c.guild || o.id === c.app || o.id === c.judge || botRole(o) || (!o.type && elevatedRole(o.id))) continue
      if (o.type && seats.includes(o.id)) {
        check(BigInt(o.allow) === transmit && BigInt(o.deny) === BigInt(0), 'Unexpected seat permissions')
      } else {
        check(!(BigInt(o.allow) & (transmit | bits(42,45))) && !(BigInt(o.deny) & listen) && !(o.type && BigInt(o.deny) & transmit), 'Unsafe spectator overwrite')
      }
    }
  }
  function log(ch: Channel) {
    target(ch,c.log,0)
    technical()
    check(ch.permission_overwrites.some(o => o.id === c.guild && o.type === 0 && (BigInt(o.deny) & view)), 'Deny View Channel to everyone')
    check(!(effective([],ch) & view) && has(effective(bot.roles,ch,c.app), view | bits(11,14)), 'Check private log and bot send/embed access')
    if (c.reader !== null) {
      const p = effective([c.reader],ch)
      check(has(p,view | bits(16)) && !(p & write), 'Technical log reader must be read only')
      for (const id of ordinary) check(!(effective([c.reader,id],ch) & write), 'Combined roles can write to log')
    }
    for (const o of ch.permission_overwrites) {
      if (o.id === c.guild || o.id === c.reader || o.id === c.app || o.id === g.owner_id || (!o.type && elevatedRole(o.id))) continue
      if (!botRole(o)) check(!(BigInt(o.allow) & (view | (c.reader ? write : BigInt(0)))), 'Unexpected log audience or write permission')
    }
  }
  return { badge, voice, log, join: has(base,BigInt(1)), role, effective }
}
