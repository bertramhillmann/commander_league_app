import { Player } from '../models/Player'
import { connectToDatabase } from './mongoose'
import { ensurePlayerExists } from './playerData'
import type { TablePrefs } from './playTable'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import type { TableSleeve } from '~/utils/play'

type StoredSleeve = { commander: string, image: string, border?: string }

// Sleeves are kept per commander: the same player can sleeve every deck differently.
export const sleeveKey = (commanderName: string | undefined) => normalizeDeckIdentityKey(commanderName ?? '')

function sleeveFor(sleeves: StoredSleeve[] | undefined, commanderName: string): TableSleeve | undefined {
  const key = sleeveKey(commanderName)
  const stored = key ? sleeves?.find(entry => entry.commander === key) : undefined
  return stored?.image ? { image: stored.image, border: stored.border === 'white' ? 'white' : 'black' } : undefined
}

// Saved table preferences (playing mat, tap direction, lands by hand, the sleeve for the
// commander they play) by player key; players with only defaults are left out.
export async function loadTablePrefs(seats: Array<{ key: string, commanderName: string }>) {
  await connectToDatabase()
  const players = await Player.find({
    nameKey: { $in: seats.map(seat => seat.key) },
    $or: [{ playmat: { $nin: ['', null] } }, { tapLeft: true }, { manualLands: true }, { 'sleeves.0': { $exists: true } }],
  })
    .select('nameKey playmat tapLeft manualLands sleeves')
    .lean<Array<{ nameKey: string, playmat?: string, tapLeft?: boolean, manualLands?: boolean, sleeves?: StoredSleeve[] }>>()
  const byKey = new Map(players.map(player => [player.nameKey, player]))
  return new Map<string, TablePrefs>(seats.flatMap((seat) => {
    const player = byKey.get(seat.key)
    if (!player) return []
    return [[seat.key, {
      playmat: player.playmat ?? '', tapLeft: player.tapLeft === true, manualLands: player.manualLands === true,
      sleeve: sleeveFor(player.sleeves, seat.commanderName),
    }]]
  }))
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

export async function saveManualLands(name: string, manualLands: boolean) {
  await connectToDatabase()
  const player = await ensurePlayerExists(name)
  await Player.updateOne({ _id: player._id }, { $set: { manualLands } })
}

// sleeve is already normalized; undefined removes the sleeve for this commander only.
export async function saveSleeve(name: string, commanderName: string, sleeve: TableSleeve | undefined) {
  const commander = sleeveKey(commanderName)
  if (!commander) throw new Error('A sleeve needs a commander')
  await connectToDatabase()
  const player = await ensurePlayerExists(name)
  await Player.updateOne({ _id: player._id }, { $pull: { sleeves: { commander } } })
  if (sleeve) await Player.updateOne({ _id: player._id }, { $push: { sleeves: { commander, ...sleeve } } })
}
