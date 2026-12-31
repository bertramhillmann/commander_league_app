import { StandingsSnapshot } from '../../models/StandingsSnapshot'
import { connectToDatabase } from '../../utils/mongoose'
import { noStore, requirePlayerSession } from '../../utils/playerAuth'
import { grantUnlock, unlockPlayerOf } from '../../utils/unlocks'

// Once it was handed out (here or before this process started), nothing more to do.
let settled = false

/**
 * THAT'S ME: the leader clicked their own name in the dashboard's table
 * (components/players/PlayerRoster). First place as the server last noted the standings
 * (server/utils/placementChanges, after every game: dormant players left out, as the pages show
 * them); a shared first place is no lead.
 */
export default defineEventHandler(async (event) => {
  noStore(event)
  const session = requirePlayerSession(event)
  if (settled) return { ok: true, unlocked: false }
  await connectToDatabase()
  const snapshot = await StandingsSnapshot.findOne({ key: 'league' }).select('ranks').lean()
  const ranks = snapshot?.ranks ?? []
  const leaders = ranks.filter(entry => entry.rank === 1)
  if (leaders.length !== 1 || leaders[0]!.playerKey !== session.userKey) return { ok: true, unlocked: false }
  const unlocked = await grantUnlock('leo_2', await unlockPlayerOf(session))
  settled = true
  return { ok: true, unlocked }
})
