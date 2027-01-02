import type { ChatFailure, ChatMessage } from '~/utils/chat'
import type { QuickTradeStatus } from '~/utils/quickTrade'

export interface AppNotification {
  id: string
  /**
   * admin.log: a player's cardpool change admins are told about (see the admin log).
   * cardpool.reviewed: an admin confirmed or declined one of the player's irregular cards.
   * date.reminder: a draft event or the end of a season comes up (daily, see server/utils/dateReminders).
   * season.started: a new season (or the league) begins today; stays until read (server/utils/dateReminders).
   * prize-pool.reminder: the player owes the prize pool and a season change comes up (daily, see server/utils/prizePoolDebt).
   * shop.return-requested: a player asks to return a shop purchase (to admins, see the admin page "Returns").
   * shop.return-reviewed: an admin confirmed or denied the player's return.
   * looster.witness-requested: a player named this one as the witness of their Looster (see server/utils/loosterWitness).
   * looster.witness-reviewed: the Looster's buyer (and, when the witness declined, admins) learn what was decided.
   * foil.proof-requested: an admin asks the player to show the foil copy of a card they marked foil (see server/api/admin/foils).
   * discord.invited: a player asks this one to join the league's Discord server (link).
   * game.submitted: a player entered a paper game that waits for approval (to admins, see server/utils/pendingGames).
   * game.reviewed: an admin approved or declined the paper game the player entered.
   * placement.changed: the player's place in the standings changed (see server/utils/placementChanges).
   * game-night.reminder: at 11:00 on the day of a game night the player registered for (see server/utils/gameNights).
   * game-night.registered: another player registered for the game night this one proposed.
   * wantlist.gained: another player opened, bought or added a card on this player's wantlist (see server/utils/wantlistAlerts).
   * cross-trade.created: a cross trade involving the player was created.
   * cross-trade.updated: a cross trade involving the player changed.
   * play.open-lobby: someone opened a lobby anyone can join; only to players who allow it (see server/utils/openLobbyAlerts).
   * unlock.gained: the player found a hidden unlock, a player icon only they can have (see server/utils/unlocks grantUnlock).
   * unlock.riddle: a riddle, now and then on the rules pages; answering it in the missive unlocks RIDDLES IN THE DARK (see server/utils/riddles).
   */
  type: 'trade.created' | 'trade.updated' | 'announcement' | 'admin.log' | 'cardpool.reviewed' | 'date.reminder' | 'season.started'
    | 'prize-pool.reminder' | 'shop.return-requested' | 'shop.return-reviewed'
    | 'looster.witness-requested' | 'looster.witness-reviewed' | 'foil.proof-requested' | 'placement.changed' | 'discord.invited'
    | 'game.submitted' | 'game.reviewed' | 'game-night.reminder' | 'game-night.registered'
    | 'wantlist.gained' | 'cross-trade.created' | 'cross-trade.updated' | 'play.open-lobby'
    | 'unlock.gained' | 'unlock.riddle'
  title: string
  message: string
  createdAt: string
  tradeId?: string
  /** Where a missive leads outside the app (discord.invited). */
  link?: string
  /** unlock.gained: which unlock (utils/unlocks), whose icon the missive shows. */
  unlock?: string
  /** Internal names of the players the text mentions, to show their display names. */
  players?: string[]
}

/**
 * What changed for everyone, so open pages load it again (server/plugins/notifications watches
 * the collections): games, paper games waiting for approval, the league's settings and dates,
 * game night proposals.
 */
export const LEAGUE_TOPICS = ['games', 'pending-games', 'settings', 'game-nights'] as const
export type LeagueTopic = typeof LEAGUE_TOPICS[number]

export type RealtimeEvent =
  | { version: 1, type: 'connection.ready' | 'connection.pong' }
  | { version: 1, type: 'notification.created', data: AppNotification }
  /** A player's cardpool changed (trade, import, looster …): open views of it reload. */
  | { version: 1, type: 'cardpool.changed', data: { playerKey: string } }
  /** Games, pending games, league settings or game nights changed: open views reload them (LEAGUE_TOPICS). */
  | { version: 1, type: 'league.changed', data: { topic: LeagueTopic } }
  /** Who is connected right now: sent on connecting and whenever it changes. */
  | { version: 1, type: 'players.online', data: { playerKeys: string[] } }
  /** A chat message, to both players: the sender's copy is the receipt. */
  | { version: 1, type: 'chat.message', data: ChatMessage }
  /** A chat message that did not reach the other player, to its sender. */
  | { version: 1, type: 'chat.failed', data: { id: string, to: string, reason: ChatFailure } }
  /** A quick trade from the chat was answered or withdrawn, to both players. id is the message's. */
  | { version: 1, type: 'chat.trade', data: { id: string, from: string, to: string, status: QuickTradeStatus, tradeId?: string } }
  /** A deck shared in the chat was looked at, to both players. id is the message's. */
  | { version: 1, type: 'chat.deck-opened', data: { id: string, from: string, to: string } }
  /** A player set or cleared their display name. name stays the identifier. */
  | { version: 1, type: 'player.renamed', data: { name: string, displayName: string | null } }
  /** A player chose another icon (utils/unlocks), null for their portrait. name stays the identifier. */
  | { version: 1, type: 'player.icon', data: { name: string, icon: string | null } }
  /** The player's unlocks changed (one found, Tom came or went): their pages load them again (composables/unlocks/useUnlocks). */
  | { version: 1, type: 'unlocks.changed' }
  /** Somebody found an unlock (utils/unlocks), to everyone connected: it is nobody else's to find any more. */
  | { version: 1, type: 'unlock.found', data: { unlock: string, name: string } }
  /** THE FORGOTTEN KING (server/utils/forgottenKing): who is forgotten now (internal name), null: nobody. */
  | { version: 1, type: 'king.changed', data: { name: string | null } }
