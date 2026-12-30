import { connectToDatabase } from '../utils/mongoose'
import { Game } from '../models/Game'
import { commanderIdentityName } from '~/utils/deckLinks'

export default defineEventHandler(async () => {
  await connectToDatabase()
  const commanders = await Game.distinct<string, string>('players.commander')
  const names = new Set(commanders.filter(Boolean).map((name) => commanderIdentityName(name)))

  return [...names].sort((a, b) => a.localeCompare(b))
})
