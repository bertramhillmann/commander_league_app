import { connectToDatabase } from '../utils/mongoose'
import { Decklist } from '../models/Decklist'
import { decklistIdentity, formatDeckLink } from '../utils/decklists'
import { ensurePlayerExists } from '../utils/playerData'
import { getPlayerSession, isAdminUser } from '../utils/playerAuth'
import { resolveCatalogCards } from '../utils/cardCatalog'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'

type CommanderSlotBody = {
  playerName?: string
  commanderName?: string
  slotIndex?: number
  cardNames?: string
}

function normalizeSlotNames(input: string) {
  return input
    .split(',')
    .map((name) => name.trim().replace(/\s+/g, ' '))
    .filter(Boolean)
    .slice(0, 2)
}

export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig()
  const session = getPlayerSession(event)
  if (!session) {
    throw createError({ statusCode: 401, statusMessage: 'Authentication required' })
  }

  const body = await readBody<CommanderSlotBody>(event)
  const playerName = (body.playerName ?? '').trim()
  const commanderName = (body.commanderName ?? '').trim()
  const slotIndex = Number(body.slotIndex ?? -1)
  const cardNames = typeof body.cardNames === 'string' ? body.cardNames.trim() : ''
  const playerNameKey = normalizeDeckIdentityKey(playerName)

  if (!playerName || !commanderName) {
    throw createError({ statusCode: 400, statusMessage: 'playerName and commanderName are required' })
  }

  if (!Number.isInteger(slotIndex) || slotIndex < 0 || slotIndex > 2) {
    throw createError({ statusCode: 400, statusMessage: 'slotIndex must be 0, 1, or 2' })
  }

  const isOwner = normalizeDeckIdentityKey(session.user) === playerNameKey
  const isAdmin = isAdminUser(config.admins, session.user)
  if (!isOwner && !isAdmin) {
    throw createError({ statusCode: 403, statusMessage: 'You can only edit your own commander slots' })
  }

  const normalizedNames = normalizeSlotNames(cardNames)
  if (cardNames && normalizedNames.length === 0) {
    throw createError({ statusCode: 400, statusMessage: 'Please enter at least one card name' })
  }

  if (normalizedNames.length > 0) {
    const lookup = await resolveCatalogCards(normalizedNames.map(name => ({ name })), true)
    if (lookup.pending.some(Boolean)) {
      throw createError({ statusCode: 503, statusMessage: 'Card lookup is still pending. Please try again shortly.' })
    }
    const missingNames = normalizedNames.filter((_, index) => !lookup.cards[index])
    if (missingNames.length > 0) {
      throw createError({
        statusCode: 400,
        statusMessage: `Could not find: ${missingNames.join(', ')}.`,
      })
    }
  }

  await connectToDatabase()
  const player = await ensurePlayerExists(playerName)
  const identity = decklistIdentity(player, commanderName)

  // Compare the stored array before saving so simultaneous edits to different slots are preserved.
  for (let attempt = 0; attempt < 5; attempt++) {
    const entry = await Decklist.findOneAndUpdate(
      identity,
      { $setOnInsert: { playerName: player.name, commanderName } },
      { upsert: true, new: true, timestamps: false },
    ).lean()

    const previousSlots = entry.gameChangerSlots
    const nextSlots = (previousSlots ?? []).map((slot) => typeof slot === 'string' ? slot : '')
    while (nextSlots.length <= slotIndex) nextSlots.push('')
    nextSlots[slotIndex] = normalizedNames.join(', ')
    while (nextSlots.length && !nextSlots[nextSlots.length - 1]?.trim()) nextSlots.pop()

    const updated = await Decklist.findOneAndUpdate(
      { _id: entry._id, gameChangerSlots: previousSlots ?? { $exists: false } },
      { $set: { playerName: player.name, gameChangerSlots: nextSlots } },
      { new: true },
    ).lean()
    if (updated) return { ok: true, entry: formatDeckLink(updated) }
  }

  throw createError({ statusCode: 409, statusMessage: 'Commander slots changed concurrently. Please retry.' })
})
