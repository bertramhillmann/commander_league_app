import { Player } from '../../models/Player'
import { connectToDatabase } from '../../utils/mongoose'
import { noStore, requirePlayerSession } from '../../utils/playerAuth'
import { grantUnlock, unlockPlayerOf } from '../../utils/unlocks'

// Once it was handed out (here or before this process started), nothing more to do.
let settled = false

/**
 * ALWAYS WATCHING: the profiles (nameKeys) the player opened in this session without being away
 * (composables/unlocks/useSauron). It unlocks once they hold every other league member (dormant players
 * left out, as for ALL WILL BE ONE).
 */
export default defineEventHandler(async (event) => {
  noStore(event)
  const session = requirePlayerSession(event)
  if (settled) return { ok: true, unlocked: false }
  const body = await readBody<{ visited?: unknown }>(event).catch(() => null)
  const visited = new Set(Array.isArray(body?.visited)
    ? body.visited.filter((entry): entry is string => typeof entry === 'string').slice(0, 1000)
    : [])
  await connectToDatabase()
  const members = await Player.find({ dormant: { $ne: true } }).select('nameKey').lean()
  const others = members.map(member => member.nameKey).filter(key => key && key !== session.userKey)
  const missing = others.filter(key => !visited.has(key)).length
  if (!others.length || missing) return { ok: true, unlocked: false, missing }
  const unlocked = await grantUnlock('sauron', await unlockPlayerOf(session))
  settled = true
  return { ok: true, unlocked }
})
