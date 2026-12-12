import { Player } from '../models/Player'
import { connectToDatabase } from './mongoose'
import { ensurePlayerExists } from './playerData'

// Saved playing mats by player key; players without one are left out.
export async function loadPlaymats(keys: string[]) {
  await connectToDatabase()
  const players = await Player.find({ nameKey: { $in: keys }, playmat: { $nin: ['', null] } })
    .select('nameKey playmat')
    .lean<Array<{ nameKey: string, playmat?: string }>>()
  return new Map(players.map(player => [player.nameKey, player.playmat ?? '']))
}

// url is already normalized; an empty string removes the mat.
export async function savePlaymat(name: string, url: string) {
  await connectToDatabase()
  const player = await ensurePlayerExists(name)
  await Player.updateOne({ _id: player._id }, { $set: { playmat: url } })
}
