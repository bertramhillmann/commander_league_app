import type { AppNotification } from '~/utils/realtime'

export function formatNotification(doc: Omit<AppNotification, 'id' | 'createdAt'> & {
  _id: { toString(): string }
  createdAt: Date
}): AppNotification {
  return {
    id: doc._id.toString(),
    type: doc.type,
    title: doc.title,
    message: doc.message,
    tradeId: doc.tradeId,
    ...(doc.type !== 'discord.invited' && doc.link ? { link: doc.link } : {}),
    ...(doc.players?.length ? { players: doc.players } : {}),
    ...(doc.type === 'unlock.gained' && doc.unlock ? { unlock: doc.unlock } : {}),
    createdAt: doc.createdAt.toISOString(),
  }
}
