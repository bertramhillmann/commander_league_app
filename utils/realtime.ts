export interface AppNotification {
  id: string
  /**
   * admin.log: a player's cardpool change admins are told about (see the admin log).
   * cardpool.reviewed: an admin confirmed or declined one of the player's irregular cards.
   * date.reminder: a draft event or the end of a season comes up (daily, see server/utils/dateReminders).
   * shop.return-requested: a player asks to return a shop purchase (to admins, see the admin page "Returns").
   * shop.return-reviewed: an admin confirmed or denied the player's return.
   */
  type: 'trade.created' | 'trade.updated' | 'announcement' | 'admin.log' | 'cardpool.reviewed' | 'date.reminder'
    | 'shop.return-requested' | 'shop.return-reviewed'
  title: string
  message: string
  createdAt: string
  tradeId?: string
  /** Internal names of the players the text mentions, to show their display names. */
  players?: string[]
}

export type RealtimeEvent =
  | { version: 1, type: 'connection.ready' | 'connection.pong' }
  | { version: 1, type: 'notification.created', data: AppNotification }
  /** A player's cardpool changed (trade, import, looster …): open views of it reload. */
  | { version: 1, type: 'cardpool.changed', data: { playerKey: string } }
  /** Who is connected right now: sent on connecting and whenever it changes. */
  | { version: 1, type: 'players.online', data: { playerKeys: string[] } }
  /** A player set or cleared their display name. name stays the identifier. */
  | { version: 1, type: 'player.renamed', data: { name: string, displayName: string | null } }
