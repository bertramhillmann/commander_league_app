import { isInLeagueScope, loadLeagueGameScope } from './leagueGames'
import { grantUnlock } from './unlocks'

/**
 * HIVEMIND ('sliver', utils/unlocks): the first player who proposed a game night (Events page,
 * server/models/GameNight) for which at least two other players registered. Checked when someone
 * registers (PUT /api/game-nights/:id/attendance, a new attendee, not a changed time); the
 * proposer gets it, at once. Players who registered and left again no longer count. Only from the
 * league's start on (`isInLeagueScope` of the moment they register).
 */

export const HIVEMIND_GUESTS = 2

let settled = false

export function noteGameNightJoined(night: { author: string, authorKey: string, attendees: ReadonlyArray<{ nameKey: string }> }, now = Date.now()) {
  if (settled) return
  const guests = new Set(night.attendees.map(attendee => attendee.nameKey).filter(key => key !== night.authorKey))
  if (guests.size < HIVEMIND_GUESTS) return
  claimHivemind(night, now).catch(error => console.error('[unlocks] Could not hand out sliver', error))
}

async function claimHivemind(night: { author: string, authorKey: string }, now: number) {
  if (!isInLeagueScope(now, await loadLeagueGameScope())) return
  await grantUnlock('sliver', { name: night.author, nameKey: night.authorKey })
  // Theirs now, or someone's already: either way nothing more to do.
  settled = true
}
