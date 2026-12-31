import { Unlock } from '../models/Unlock'
import { leagueGameCount } from './pennywise'
import { onlinePlayers } from './onlinePlayers'
import { publishToAll } from './realtime'
import { grantUnlock } from './unlocks'

/**
 * THE FORGOTTEN KING (unlock 'king'): once the league has KING_GAMES games, a player who opens
 * their own profile is, 1 time in 100 (rolled in the browser, pages/players/[playerId]), forgotten
 * by the app: for everyone, their picture is king.webp and their name "[REDACTED]" (usePlayerIcons,
 * usePlayerNames), except in the tables (dashboard and /players roster, /statistics standings),
 * which keep the true name. Clicking it there unlocks. One player at a time, in memory; it ends
 * when they go AWAY or leave (not online for KING_GRACE_MS, so a reload keeps it), and then it
 * may happen to someone else.
 */
export const KING_GAMES = 30
const KING_GRACE_MS = 6000

let king: { key: string, name: string } | null = null
let graceTimer: ReturnType<typeof setTimeout> | undefined

const isHere = (key: string) => onlinePlayers().some(player => player.key === key)

function announce() {
  publishToAll({ version: 1, type: 'king.changed', data: { name: king?.name ?? null } })
}

/** Internal name of the forgotten player, if any (GET /api/unlocks, for pages loaded later). */
export const forgottenKing = () => king?.name ?? null

/** Their own profile rolled it: forgotten now, if nobody else is and the icon is free. */
export async function forgetKing(player: { name: string, nameKey: string }) {
  if (king || !isHere(player.nameKey)) return false
  if (await Unlock.exists({ key: 'king', ownerKey: { $ne: null } })) return false
  if (await leagueGameCount() < KING_GAMES) return false
  if (king || !isHere(player.nameKey)) return false
  king = { key: player.nameKey, name: player.name }
  announce()
  return true
}

function restore() {
  clearTimeout(graceTimer)
  graceTimer = undefined
  if (!king) return
  king = null
  announce()
}

/** They clicked their true name in a table. */
export async function claimKing(player: { name: string, nameKey: string }) {
  if (king?.key !== player.nameKey) return false
  restore()
  return await grantUnlock('king', player)
}

/** Presence changed (play socket): gone AWAY or offline for a while, the app remembers them. */
export function noticeKingPresence() {
  if (!king || graceTimer) return
  if (isHere(king.key)) return
  graceTimer = setTimeout(() => {
    graceTimer = undefined
    if (king && !isHere(king.key)) restore()
  }, KING_GRACE_MS)
}
