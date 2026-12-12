import type { ClientSession } from 'mongoose'
import { Game } from '../models/Game'

export async function nextGameId(session?: ClientSession) {
  const query = Game.findOne({ gameId: /^G\d+$/ }).sort({ gameId: -1 }).select('gameId').lean()
  if (session) query.session(session)
  const last = await query
  const lastNumber = Number(last?.gameId.slice(1) ?? 0)
  return `G${String(lastNumber + 1).padStart(4, '0')}`
}
