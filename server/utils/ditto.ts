import { StandingsSnapshot } from '../models/StandingsSnapshot'
import { leagueGameCount } from './pennywise'
import { unlockOffers } from './unlockOffers'

/**
 * THE IMPOSTER (unlock 'ditto'): once the league has DITTO_GAMES games, a player in the top
 * DITTO_TOP who opens the dashboard sees, 1 time in 50 (rolled in the browser,
 * composables/unlocks/useImposter), one of the other podium cards as a copy of their own
 * (components/players/PlayerRoster). Showing it asks here first (GET), which checks the games and
 * the rank (StandingsSnapshot, as for THAT'S ME) and notes the offer; clicking the copy claims it
 * (POST), within an hour of the offer.
 */
export const DITTO_GAMES = 50
export const DITTO_TOP = 3
const offers = unlockOffers('ditto')

/** The copy may show for this player: in the top DITTO_TOP, with DITTO_GAMES league games. */
export const offerImposter = (player: { nameKey: string }) => offers.offer(player, async () => {
  const snapshot = await StandingsSnapshot.findOne({ key: 'league' }).select('ranks').lean()
  const own = (snapshot?.ranks ?? []).find(entry => entry.playerKey === player.nameKey)
  return Boolean(own && own.rank <= DITTO_TOP) && await leagueGameCount() >= DITTO_GAMES
})

/** The copy clicked: the unlock, if their offer is recent. */
export const unmaskImposter = (player: { name: string, nameKey: string }) => offers.claim(player)
