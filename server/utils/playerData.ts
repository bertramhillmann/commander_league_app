import { Player } from '../models/Player'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import { formatPlayerName } from '~/utils/playerNames'

export function normalizeCardNames(cards: string[]) {
  return [...new Set(
    cards
      .map((card) => card.trim())
      .filter(Boolean)
      .map((card) => formatCardName(card)),
  )]
}

export function formatCardName(name: string) {
  return name.trim().replace(/\s+/g, ' ')
}

export function buildPlayerLookup(name: string) {
  const formattedName = formatPlayerName(name)
  const nameKey = normalizeDeckIdentityKey(name)

  return {
    formattedName,
    nameKey,
    query: {
      $or: [
        { name: formattedName },
        { nameKey },
      ],
    },
  }
}

/** The signed-in player and the other one of a trade or chat. Refuses an unknown player, and oneself with `selfMessage`. */
export async function findPlayerPair(userName: string, otherName: string, selfMessage = 'You cannot trade with yourself') {
  const other = await Player.findOne(buildPlayerLookup(otherName).query).select('name nameKey').lean()
  if (!other?.nameKey) throw createError({ statusCode: 404, statusMessage: 'Player not found' })
  const me = await ensurePlayerExists(userName)
  if (me.nameKey === other.nameKey) throw createError({ statusCode: 400, statusMessage: selfMessage })
  return { me: { name: me.name, nameKey: me.nameKey }, other: { name: other.name, nameKey: other.nameKey } }
}

export async function ensurePlayerExists(name: string) {
  const { formattedName, nameKey, query } = buildPlayerLookup(name)
  return await Player.findOneAndUpdate(
    query,
    {
      $setOnInsert: {
        purchases: [],
      },
      $set: {
        name: formattedName,
        nameKey,
      },
    },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  )
}
