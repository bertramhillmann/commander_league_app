import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import { formatPlayerName } from '~/utils/playerNames'
import { forgottenKingName, isUnlockFound } from '~/composables/unlocks/useUnlocks'

/**
 * THE FORGOTTEN KING (unlock 'king', server/utils/forgottenKing): while the server has forgotten a
 * player, everyone sees their picture as king.webp (usePlayerIcons) and their name as REDACTED
 * (usePlayerNames `displayName`), except the tables, which show `trueName`
 * (components/players/PlayerRoster, pages/statistics). Their own click on it there unlocks.
 */
export const REDACTED = '[REDACTED]'
const KING_CHANCE = 1 / 100

/** Whether this (internal) name belongs to the forgotten player. Reactive. */
export function isForgottenKing(name: string | null | undefined) {
  const king = forgottenKingName()
  return Boolean(king && name && normalizeDeckIdentityKey(king) === normalizeDeckIdentityKey(name))
}

/** On the player's own profile: 1 in 100, the server decides the rest. */
export function rollForgottenKing() {
  if (forgottenKingName() || isUnlockFound('king') || Math.random() >= KING_CHANCE) return
  void $fetch('/api/unlocks/king', { method: 'POST', body: { step: 'forget' } }).catch(() => {})
}

/** A name clicked in a table: theirs, while forgotten, unlocks. */
export function claimForgottenKing(name: string, user: string | null | undefined) {
  if (!user || !isForgottenKing(name) || normalizeDeckIdentityKey(formatPlayerName(user)) !== normalizeDeckIdentityKey(name)) return
  void $fetch('/api/unlocks/king', { method: 'POST', body: { step: 'claim' } }).catch(() => {})
}
