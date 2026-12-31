import { isInLeagueScope, loadLeagueGameScope } from './leagueGames'
import { grantUnlock } from './unlocks'

/**
 * IT'S TIME TO D-D-DUEL! ('yugi'): the first player who invited someone to a pod in /play
 * (play-socket `invite`, the member's `invitedBy`) whose game then actually started (play-socket
 * `launch`, after the table was saved). Every member of a pod sits at its table, so the invitee
 * played too. Open lobbies have no invitations (joiners have no `invitedBy`), unless someone in
 * them invited a player. Only from the league's start on (server/utils/leagueGames
 * `isInLeagueScope`: the League Start, or the demo year in demo mode). Granted at once.
 */

// Once it was handed out (here or before this process started), nothing more to do.
let settled = false

export type DuelMember = { key: string, name: string, invitedBy?: string }

/** A pod's game just started. Members in invitation order, the host first. */
export function noteDuelStarted(members: DuelMember[], now = Date.now()) {
  if (settled) return
  // The inviters, in the order of their first invitation that is at the table.
  const byKey = new Map(members.map(member => [member.key, member]))
  const inviters = [...new Set(members.flatMap(member => member.invitedBy ? [member.invitedBy] : []))]
    .map(key => byKey.get(key))
    .filter((member): member is DuelMember => Boolean(member))
  if (!inviters.length) return
  claimDuel(inviters[0]!, now).catch(error => console.error('[unlocks] Could not hand out yugi', error))
}

async function claimDuel(inviter: DuelMember, now: number) {
  if (!isInLeagueScope(now, await loadLeagueGameScope())) return
  await grantUnlock('yugi', { name: inviter.name, nameKey: inviter.key })
  // Theirs now, or someone's already: either way nothing more to do.
  settled = true
}
