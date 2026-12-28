import { connectToDatabase } from '../../../../utils/mongoose'
import { Cardpool } from '../../../../models/Cardpool'
import { Decklist } from '../../../../models/Decklist'
import { getPlayerSession } from '../../../../utils/playerAuth'
import { ensurePlayerExists } from '../../../../utils/playerData'
import { loadImportList, type ImportListCard } from '../../../../utils/cardImport'
import { addCardsToDeck, assertOwnCardpool } from '../../../../utils/cardpoolImport'
import { addSourcedCards } from '../../../../utils/cardSources'
import { countCardpoolCopies, sanitizeDeckName } from '../../../../utils/decklists'
import { cardNameKey, COMMANDER_NAME_JOINER, isBasicLand } from '~/utils/cardpool'
import type { ExternalDeckCheck } from '~/utils/cardSourceOptions'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'

type Body = {
  source?: unknown
  /** An existing deck to import into; without it a new deck is made. */
  commanderName?: unknown
  /** false: only check the list. true: create (or fill) the deck. */
  commit?: unknown
  /** Names of the missing cards to add to the cardpool as irregular cards. */
  accept?: unknown
}

/**
 * Imports a deck from Archidekt or Moxfield (or a pasted list) as one of the
 * player's decks. A new deck needs its commander in the player's cardpool.
 * Cards in the cardpool go into the deck as they are: nothing is added to the
 * cardpool again. The cardpool's missing cards are listed first (commit false);
 * on commit the ones the player accepts are added as irregular cards (they wait
 * for an admin's confirmation), the rest are left out of the deck.
 */
export default defineEventHandler(async (event) => {
  const session = getPlayerSession(event)
  const playerName = decodeURIComponent(getRouterParam(event, 'playerName') ?? '').trim()
  assertOwnCardpool(session?.user, playerName)

  const body = await readBody<Body>(event)
  const source = typeof body?.source === 'string' ? body.source : ''
  const intoDeck = typeof body?.commanderName === 'string' ? body.commanderName.trim() : ''
  const accept = new Set((Array.isArray(body?.accept) ? body.accept : []).map((name) => cardNameKey(String(name ?? ''))))
  if (source.length > 100_000) throw createError({ statusCode: 400, statusMessage: 'This list is too long' })

  await connectToDatabase()
  const list = await loadImportList(source)
  const player = await ensurePlayerExists(playerName)
  const pool = await Cardpool.findOne({ playerNameKey: player.nameKey }).select('cards').lean()
  const copies = countCardpoolCopies(pool?.cards ?? [])
  const inPool = (name: string) => (copies.get(cardNameKey(name))?.quantity ?? 0) > 0 || Boolean(copies.get(cardNameKey(name))?.unlimited)

  // The commander has to be in the cardpool, or the deck is not the player's to import.
  const commanders = [...new Map(list.cards
    .filter((card) => card.board === 'commander')
    .map((card) => [cardNameKey(card.name), card.name])).values()]
  if (!intoDeck) {
    if (!commanders.length) {
      throw createError({ statusCode: 400, statusMessage: 'This deck names no commander. Put the commander in the deck\'s Commander category (Archidekt) or Commanders board (Moxfield).' })
    }
    const notOwned = commanders.filter((name) => !inPool(name))
    if (notOwned.length) {
      throw createError({
        statusCode: 400,
        statusMessage: `${notOwned.join(' and ')} ${notOwned.length === 1 ? 'is' : 'are'} not in your cardpool, so this deck can't be imported.`,
      })
    }
  }

  const playing = new Map<string, ImportListCard>()
  for (const card of list.cards) {
    if (card.board !== 'main' && card.board !== 'commander') continue
    const entry = playing.get(cardNameKey(card.name))
    if (entry) entry.quantity += card.quantity
    else playing.set(cardNameKey(card.name), { ...card })
  }
  const missing = [...playing.values()]
    .filter((card) => !inPool(card.name))
    .map((card) => ({ name: card.name, quantity: isBasicLand(card.name) ? card.quantity : 1, ...(card.printing ? { printing: card.printing } : {}) }))
  const check: ExternalDeckCheck = {
    name: list.name,
    commanders,
    owned: playing.size - missing.length,
    missing,
    skipped: list.cards.filter((card) => card.board === 'side' || (card.board === 'maybe' && !inPool(card.name))).length,
  }
  if (body?.commit !== true) return { ok: true, check }

  // Accepted cards join the cardpool as irregular; the others stay out of the deck.
  const accepted = missing.filter((card) => accept.has(cardNameKey(card.name)))
  const dropped = new Set(missing.filter((card) => !accept.has(cardNameKey(card.name))).map((card) => cardNameKey(card.name)))
  const { added } = accepted.length
    ? await addSourcedCards(player.name, accepted, { kind: 'irregular' }, 'deck-import')
    : { added: 0 }

  let commanderName = intoDeck
  if (!commanderName) {
    // A deck record for these commanders that holds no cards (a played commander) becomes the deck.
    const base = commanders.join(COMMANDER_NAME_JOINER)
    commanderName = base
    for (let number = 2; ; number++) {
      const existing = await Decklist.findOne({ playerNameKey: player.nameKey, commanderNameKey: normalizeDeckIdentityKey(commanderName) })
        .select('cards').lean()
      if (!existing || !existing.cards?.length) break
      commanderName = `${base} (${number})`
    }
  }

  // Irregular cards the list names (accepted now, or irregular in the cardpool already) go in too:
  // the deck shows them as waiting for an admin, which keeps it from being legal until then.
  const kept = list.cards.filter((card) => !dropped.has(cardNameKey(card.name)))
  const deck = await addCardsToDeck(player.name, kept, commanderName, {
    allowIrregular: kept.map((card) => card.name),
    name: intoDeck ? undefined : sanitizeDeckName(list.name) || undefined,
  })
  return { ok: true, check, deck, added, dropped: dropped.size }
})
