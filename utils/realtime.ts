export interface AppNotification {
  id: string
  type: 'trade.created' | 'trade.updated' | 'announcement'
  title: string
  message: string
  createdAt: string
  tradeId?: string
}

export type RealtimeEvent =
  | { version: 1, type: 'connection.ready' | 'connection.pong' }
  | { version: 1, type: 'notification.created', data: AppNotification }
