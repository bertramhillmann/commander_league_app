import { connectToDatabase } from '../utils/mongoose'
import { Decklist } from '../models/Decklist'
import { decklistIdentity } from '../utils/decklists'
import { ensurePlayerExists } from '../utils/playerData'
import { getPlayerSession } from '../utils/playerAuth'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import { TITLES, type CommanderTitleId } from '~/utils/titles'

type CommanderTitleBody = {
  playerName?: string
  commanderName?: string
  selectedTitle?: CommanderTitleId
}

export default defineEventHandler(async (event) => {
  const session = getPlayerSession(event)
  if (!session) {
    throw createError({ statusCode: 401, statusMessage: 'Authentication required' })
  }

  const body = await readBody<CommanderTitleBody>(event)
  const playerName = (body.playerName ?? '').trim()
  const commanderName = (body.commanderName ?? '').trim()
  const selectedTitle = body.selectedTitle
  const playerNameKey = normalizeDeckIdentityKey(playerName)

  if (!playerName || !commanderName || !selectedTitle) {
    throw createError({ statusCode: 400, statusMessage: 'playerName, commanderName, and selectedTitle are required' })
  }

  if (!(selectedTitle in TITLES)) {
    throw createError({ statusCode: 400, statusMessage: 'Unknown commander title' })
  }

  if (normalizeDeckIdentityKey(session.user) !== playerNameKey) {
    throw createError({ statusCode: 403, statusMessage: 'You can only edit your own commander titles' })
  }

  await connectToDatabase()
  const player = await ensurePlayerExists(playerName)
  const identity = decklistIdentity(player, commanderName)
  const deck = await Decklist.findOneAndUpdate(
    identity,
    {
      $set: { playerName: player.name, selectedTitle },
      $setOnInsert: { commanderName },
    },
    { upsert: true, new: true },
  ).lean()

  return {
    ok: true,
    selection: {
      playerName: deck.playerName,
      ...identity,
      commanderName: deck.commanderName,
      selectedTitle,
    },
  }
})
