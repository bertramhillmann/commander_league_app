import { connectToDatabase } from '../../../../utils/mongoose'
import { getPlayerSession } from '../../../../utils/playerAuth'
import { normalizePrinting } from '../../../../utils/cardpoolCards'
import { assertOwnCardpool, importCardsIntoCardpool } from '../../../../utils/cardpoolImport'
import type { ImportListCard } from '../../../../utils/cardImport'
import { parseSourceChoice } from '../../../../utils/cardSources'
import { noteScannedIntoPool } from '../../../../utils/geralt'
import { unlockPlayerOf } from '../../../../utils/unlocks'

const MAX_SCANNED_CARDS = 500

/**
 * Adds the cards the player scanned with the camera and confirmed: one copy per
 * physical card, tagged with where the cards came from (source: Looster, Event-Set,
 * starting set or irregular). With commanderName (scanning while building a
 * deck) the cards go into that deck too, unless they wait for an admin
 * (irregular and Event-Set cards).
 */
export default defineEventHandler(async (event) => {
  const session = getPlayerSession(event)
  const playerName = decodeURIComponent(getRouterParam(event, 'playerName') ?? '').trim()
  assertOwnCardpool(session?.user, playerName)

  const body = await readBody<{ cards?: unknown, commanderName?: unknown, source?: unknown }>(event)
  const source = parseSourceChoice(body?.source)
  const commanderName = typeof body?.commanderName === 'string' ? body.commanderName.trim() : ''
  const scanned = Array.isArray(body?.cards) ? body.cards : []
  if (!scanned.length) {
    throw createError({ statusCode: 400, statusMessage: 'No cards were scanned' })
  }
  if (scanned.length > MAX_SCANNED_CARDS) {
    throw createError({ statusCode: 400, statusMessage: `Add at most ${MAX_SCANNED_CARDS} cards at once` })
  }

  const cards: ImportListCard[] = scanned.flatMap((card: any) => {
    const name = typeof card?.name === 'string' ? card.name.trim() : ''
    if (!name || name.length > 200) return []
    const printing = normalizePrinting(card?.printing ?? {})
    return [{ name, quantity: 1, board: 'main' as const, ...(printing ? { printing } : {}) }]
  })
  if (!cards.length) {
    throw createError({ statusCode: 400, statusMessage: 'No cards were scanned' })
  }

  await connectToDatabase()
  const { added, deck, initial, eventSet, banned } = await importCardsIntoCardpool(playerName, cards, source, commanderName, 'scan')
  // A creature of power 10 or more went in: TOSS A COIN TO YOUR WITCHER (server/utils/geralt).
  if (added && session) {
    const left = new Set((banned ?? []).map((card) => card.name.toLowerCase()))
    noteScannedIntoPool(() => unlockPlayerOf(session), cards.map((card) => card.name).filter((name) => !left.has(name.toLowerCase())))
  }
  return { ok: true, cards: cards.length, added, deck, ...(initial ? { initial } : {}), ...(eventSet ? { eventSet } : {}), ...(banned ? { banned } : {}) }
})
