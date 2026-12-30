import { noStore, requirePlayerSession, isAdminUser } from '../../utils/playerAuth'
import { enabled, snowflake } from '../../discord/config'
import { db } from '../../discord/store'
import { voiceVisibility } from '../../discord/visibility'
export default defineEventHandler(async e => {
  noStore(e)
  const { userKey, user } = requirePlayerSession(e)
  const { table } = getQuery(e)
  if (!enabled || typeof table !== 'string' || !/^[a-f0-9-]{36}$/i.test(table)) return {}
  const { states, rooms, links } = db()
  const state = await states.findOne({ _id: table, terminal: { $exists: false } }, { projection: { discord: 1 } })
  if (!state) return {}
  const room = await rooms.findOne({ _id: table, closed: { $exists: false } })
  const keys = room?.keys || state.discord?.keys
  if (!keys) return {}
  const seat = keys.includes(userKey)
  if (!seat && !isAdminUser(useRuntimeConfig(e).admins,user) && !voiceVisibility.allowed(table,userKey)) return {}
  const guild = room?.target.split('/')[1]
  if (room?.ready && snowflake(guild) && snowflake(room.channel)) return { url: 'https://discord.com/channels/' + guild + '/' + room.channel }
  if (seat) {
    const link = await links.findOne({ key: userKey })
    if (!link || ['Absent','Screening'].includes(link.status || '')) return { account: true }
  }
  return { pending: !room?.error }
})
