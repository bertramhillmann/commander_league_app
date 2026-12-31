import { Ticket } from '../models/Ticket'
import { isInLeagueScope, loadLeagueGameScope } from './leagueGames'
import { grantUnlock } from './unlocks'
import type { TicketCategory } from '~/utils/tickets'

/**
 * Unlocks for filing tickets (server/api/tickets.post.ts), handed out as the ticket is saved:
 * - I'M DOING MY PART ('starshiptroopers'): the first ticket in the category Bug.
 * - GRAND ARBITER AUGUSTIN IV ('arbiter'): the first player with 10 tickets of their own, any
 *   category, filed in the league (server/utils/leagueGames isInLeagueScope: earlier tickets
 *   do not count; deleted ones are gone).
 */

export const ARBITER_TICKETS = 10

// Once handed out (here or before this process started), nothing more to do.
const settled = { starshiptroopers: false, arbiter: false }

async function claim(id: keyof typeof settled, player: { name: string, nameKey: string }) {
  settled[id] = true
  try {
    await grantUnlock(id, player)
  } catch (error) {
    settled[id] = false
    console.error('[unlocks] Could not hand out', id, error)
  }
}

/** A player just filed a ticket. Never throws. */
export async function noteTicketFiled(player: { name: string, nameKey: string }, category: TicketCategory) {
  try {
    if (category === 'bug' && !settled.starshiptroopers) await claim('starshiptroopers', player)
    if (settled.arbiter) return
    const [tickets, scope] = await Promise.all([
      Ticket.find({ authorKey: player.nameKey }).select('createdAt').lean(),
      loadLeagueGameScope(),
    ])
    if (tickets.filter(ticket => isInLeagueScope(ticket.createdAt, scope)).length >= ARBITER_TICKETS) await claim('arbiter', player)
  } catch (error) {
    console.error('[unlocks] Ticket unlocks could not be checked', error)
  }
}
