import { Player } from '../models/Player'
import { connectToDatabase } from './mongoose'
import { ensurePlayerExists } from './playerData'
import type { TablePrefs } from './playTable'

// Saved table preferences (playing mat, tap direction) by player key; players with only defaults are left out.
export async function loadTablePrefs(keys: string[]) {
  await connectToDatabase()
  const players = await Player.find({ nameKey: { $in: keys }, $or: [{ playmat: { $nin: ['', null] } }, { tapLeft: true }] })
    .select('nameKey playmat tapLeft')
    .lean<Array<{ nameKey: string, playmat?: string, tapLeft?: boolean }>>()
  return new Map<string, TablePrefs>(players.map(player => [player.nameKey, { playmat: player.playmat ?? '', tapLeft: player.tapLeft === true }]))
}

// url is already normalized; an empty string removes the mat.
export async function savePlaymat(name: string, url: string) {
  await connectToDatabase()
  const player = await ensurePlayerExists(name)
  await Player.updateOne({ _id: player._id }, { $set: { playmat: url } })
}

export async function saveTapLeft(name: string, tapLeft: boolean) {
  await connectToDatabase()
  const player = await ensurePlayerExists(name)
  await Player.updateOne({ _id: player._id }, { $set: { tapLeft } })
}
