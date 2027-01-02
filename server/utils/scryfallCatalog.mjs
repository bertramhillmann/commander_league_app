import { randomUUID } from 'node:crypto'
import { Readable } from 'node:stream'
import { createInterface } from 'node:readline'
import { createGunzip } from 'node:zlib'
import { setTimeout as delay } from 'node:timers/promises'

const API = 'https://api.scryfall.com'
const HEADERS = { 'User-Agent': 'CommanderLeague/2027 (+https://github.com/bertramhillmann/commander_league_app)', Accept: 'application/json' }
const DAY = 86_400_000
const normalize = value => String(value ?? '').trim().replace(/\s+/g, ' ').toLowerCase()
export const cardKey = ({ name, setCode, id }) => id ? 'id:' + normalize(id) : normalize(setCode) + ':' + normalize(name)

function cardNames(card) {
  return [...new Set([card.name, ...card.name.split(' // '), ...(card.card_faces ?? []).map(face => face.name)].map(normalize))]
}

// Of a card's related parts only the tokens it makes are kept; an empty list means it makes none.
export function tokenParts(card) {
  return (card.all_parts ?? []).filter(part => part.component === 'token' && part.id && part.name)
    .map(({ id, name }) => ({ id, name }))
}

function compactCard(card) {
  const { id, name, cmc, mana_cost, image_uris, type_line, oracle_text, colors, color_identity, set, set_name, rarity, scryfall_uri, collector_number, layout } = card
  // A face's mana cost: double-faced cards have none of their own (devotion at the table, server/utils/boardUnlocks).
  const card_faces = card.card_faces?.map(({ name, image_uris, mana_cost }) => (mana_cost === undefined ? { name, image_uris } : { name, image_uris, mana_cost }))
  const all_parts = tokenParts(card)
  const loyalty = loyaltyOf(card)
  const power = powerOf(card)
  const toughness = toughnessOf(card)
  return Object.fromEntries(Object.entries({ id, name, cmc, mana_cost, image_uris, type_line, oracle_text, colors, color_identity, set, set_name, rarity, scryfall_uri, collector_number, layout, card_faces, all_parts, loyalty, power, toughness }).filter(([, value]) => value !== undefined))
}

// A creature's printed power, as Scryfall gives it ("10", "*", "1+*"): its front face's on a
// double-faced card. Undefined for cards without one.
function powerOf(card) {
  return card.power ?? card.card_faces?.[0]?.power
}

// Its printed toughness, as for power. Catalog entries saved before it was kept get it with the daily bulk refresh.
function toughnessOf(card) {
  return card.toughness ?? card.card_faces?.[0]?.toughness
}

// A card's printed power ('' for none). Catalog entries saved before power was kept are asked of
// Scryfall once, like loyalty, and every printing of the card remembers the answer.
export async function findCardPower(db, name) {
  const key = normalize(name)
  const catalog = db.collection('scryfallcards')
  const known = await catalog.findOne({ names: key, 'card.power': { $exists: true } }, { projection: { 'card.power': 1 } })
  if (known) return known.card.power
  const card = await upstream(db, '/cards/named?' + new URLSearchParams({ exact: name }), undefined, true)
  const power = card ? powerOf(card) ?? '' : ''
  if (card) await catalog.updateMany({ names: key }, { $set: { 'card.power': power } })
  return power
}

// A planeswalker's starting loyalty, as Scryfall gives it ("4", "X"): its front face's on a
// double-faced card, the face it enters with. Undefined for cards without one.
function loyaltyOf(card) {
  return card.loyalty ?? card.card_faces?.[0]?.loyalty
}

// A card's starting loyalty ('' for none). Catalog entries saved before loyalty was kept are
// asked of Scryfall once, as for tokens, and every printing of the card remembers the answer.
export async function findCardLoyalty(db, name) {
  const key = normalize(name)
  const catalog = db.collection('scryfallcards')
  const known = await catalog.findOne({ names: key, 'card.loyalty': { $exists: true } }, { projection: { 'card.loyalty': 1 } })
  if (known) return known.card.loyalty
  const card = await upstream(db, '/cards/named?' + new URLSearchParams({ exact: name }), undefined, true)
  const loyalty = card ? loyaltyOf(card) ?? '' : ''
  if (card) await catalog.updateMany({ names: key }, { $set: { 'card.loyalty': loyalty } })
  return loyalty
}

// A token's type line and starting loyalty ('' for none), by its Scryfall id. Tokens are no
// catalog cards (their names would turn up in card searches), so each is asked of Scryfall once
// and remembered apart.
export async function findTokenFace(db, id) {
  const tokens = db.collection('scryfalltokens')
  // Faces saved before toughness was kept are asked of Scryfall once more.
  const known = await tokens.findOne({ _id: id, toughness: { $exists: true } }, { projection: { type_line: 1, loyalty: 1, power: 1, toughness: 1 } })
  if (known) return { type_line: known.type_line, loyalty: known.loyalty, power: known.power, toughness: known.toughness }
  const card = await upstream(db, '/cards/' + encodeURIComponent(id), undefined, true)
  const face = { type_line: card?.type_line ?? '', loyalty: card ? loyaltyOf(card) ?? '' : '', power: card ? powerOf(card) ?? '' : '', toughness: card ? toughnessOf(card) ?? '' : '' }
  if (card) await tokens.updateOne({ _id: id }, { $set: face }, { upsert: true })
  return face
}

// The tokens a card makes. Catalog entries saved before tokens were kept are asked of
// Scryfall once, and every printing of the card remembers the answer.
export async function findCardTokens(db, name) {
  const key = normalize(name)
  const catalog = db.collection('scryfallcards')
  const known = await catalog.findOne({ names: key, 'card.all_parts': { $exists: true } }, { projection: { 'card.all_parts': 1 } })
  if (known) return known.card.all_parts
  const card = await upstream(db, '/cards/named?' + new URLSearchParams({ exact: name }), undefined, true)
  const tokens = card ? tokenParts(card) : []
  if (card) await catalog.updateMany({ names: key }, { $set: { 'card.all_parts': tokens } })
  return tokens
}

// Art Series cards, tokens, oversized and digital-only cards are printings no
// cardpool card should default to: a card always resolves to a real set's print.
const NON_GAME_LAYOUTS = new Set(['art_series', 'token', 'double_faced_token', 'emblem', 'planar', 'scheme', 'vanguard'])
const NON_GAME_SET_TYPES = new Set(['memorabilia', 'token', 'minigame'])

export function isPlayablePrinting(card) {
  return !NON_GAME_LAYOUTS.has(card.layout) && !NON_GAME_SET_TYPES.has(card.set_type) && !card.oversized && !card.digital
    && !/\bart series\b/i.test(card.set_name ?? '')
}

export async function initializeCatalog(db) {
  await db.collection('scryfallcards').createIndex({ names: 1, released: -1 })
  // Entries saved before Art Series cards were told apart: never the default printing.
  await db.collection('scryfallcards').updateMany(
    { preferred: 1, $or: [{ 'card.set_name': /\bart series\b/i }, { 'card.layout': 'art_series' }] },
    { $set: { preferred: 0, playable: false } },
  )
  await db.collection('scryfalljobs').createIndex({ nextAt: 1 })
  await db.collection('scryfallprintings').createIndex({ nextAt: 1 })
  // Entries saved before prices were kept: the next cycle downloads the bulk file again.
  if (await db.collection('scryfallcards').findOne({}) && !await db.collection('scryfallcards').findOne({ prices: { $exists: true } })) {
    await db.collection('scryfallstate').updateOne({ _id: 'bulk' }, { $set: { nextAt: new Date() } }, { upsert: true })
  }
}

export async function lookupCards(db, identifiers) {
  const byKey = await matchCatalog(db, identifiers)
  return identifiers.map(item => byKey.get(cardKey(item))?.card ?? null)
}

/**
 * Each card's euro price (Cardmarket's trend, as Scryfall has it from the daily bulk file),
 * found as lookupCards finds the card: the printing by id, else by set and name, else the
 * preferred printing of the name. The non-foil price, the foil one for foil-only printings;
 * an identifier with `foil: true` gets the foil price instead (the non-foil one when there is
 * no foil price). null where the catalog has no price.
 */
export async function lookupCardPrices(db, identifiers) {
  const byKey = await matchCatalog(db, identifiers)
  return identifiers.map(item => {
    const prices = byKey.get(cardKey(item))?.prices
    return item.foil ? prices?.eur_foil ?? prices?.eur ?? null : prices?.eur ?? prices?.eur_foil ?? null
  })
}

async function matchCatalog(db, identifiers) {
  const catalog = db.collection('scryfallcards')
  const ids = identifiers.flatMap(item => item.id ? [normalize(item.id)] : [])
  const names = [...new Set(identifiers.flatMap(item => item.id ? [] : [normalize(item.name)]))]
  if (!identifiers.length) return new Map()
  const keys = [...new Set(identifiers.map(cardKey))]
  const matches = await catalog.aggregate([
    { $match: { $or: [{ _id: { $in: ids } }, { names: { $in: names } }] } },
    { $sort: { preferred: -1, released: -1, _id: 1 } },
    { $project: {
      card: 1,
      prices: 1,
      keys: { $concatArrays: [
        [{ $concat: ['id:', '$_id'] }],
        { $map: { input: '$names', as: 'name', in: { $concat: [':', '$$name'] } } },
        { $map: { input: '$names', as: 'name', in: { $concat: ['$card.set', ':', '$$name'] } } },
      ] },
    } },
    { $unwind: '$keys' },
    { $match: { keys: { $in: keys } } },
    { $group: { _id: '$keys', card: { $first: '$card' }, prices: { $first: '$prices' } } },
  ]).toArray()
  return new Map(matches.map(result => [result._id, { card: result.card, prices: result.prices }]))
}

export async function queueMissingCards(db, identifiers, cards) {
  const missing = new Map(identifiers.flatMap((item, index) => cards[index] ? [] : [[cardKey(item), item]]))
  if (!missing.size) return new Set()
  const jobs = db.collection('scryfalljobs')
  await jobs.bulkWrite([...missing].map(([_id, identifier]) => ({
    updateOne: { filter: { _id }, update: { $setOnInsert: { identifier, nextAt: new Date() } }, upsert: true },
  })), { ordered: false }).catch(error => {
    if (!error.writeErrors?.length || error.writeErrors.some(write => write.code !== 11000)) throw error
  })
  await jobs.updateMany({ _id: { $in: [...missing.keys()] }, missingUntil: { $lte: new Date() } },
    { $set: { nextAt: new Date() }, $unset: { missingUntil: '' } })
  const negative = await jobs.find({ _id: { $in: [...missing.keys()] }, missingUntil: { $gt: new Date() } }, { projection: { _id: 1 } }).toArray()
  const confirmedMissing = new Set(negative.map(job => job._id))
  return new Set([...missing.keys()].filter(key => !confirmedMissing.has(key)))
}

export async function requestCards(db, identifiers) {
  const cards = await lookupCards(db, identifiers)
  const pending = await queueMissingCards(db, identifiers, cards)
  return { cards, pending: identifiers.map(item => pending.has(cardKey(item))) }
}

/** A printing's release date (Scryfall's released_at, 'YYYY-MM-DD'): by its id, else by set and name; '' when unknown. */
export async function findPrintingReleased(db, { id, set, name }) {
  const filter = id ? { _id: normalize(id) } : { names: normalize(name), 'card.set': normalize(set) }
  const found = await db.collection('scryfallcards').findOne(filter, { projection: { released: 1 }, sort: { released: 1 } })
  return typeof found?.released === 'string' ? found.released : ''
}

export async function findPrintings(db, name) {
  const key = normalize(name)
  // Art Series cards and other non-game printings are not offered as a card's printing.
  const results = (await db.collection('scryfallcards').find({ names: key, playable: { $ne: false } }).sort({ released: -1, _id: 1 }).toArray())
    .filter(result => !/\bart series\b/i.test(result.card.set_name ?? ''))
  const coverage = db.collection('scryfallprintings')
  await coverage.updateOne({ _id: key }, { $setOnInsert: { name, nextAt: new Date() } }, { upsert: true })
  await coverage.updateOne({ _id: key, checkedUntil: { $lte: new Date() } },
    { $set: { nextAt: new Date() }, $unset: { checkedUntil: '' } })

  return results.map(result => result.card)
}

// The printings at these places (set code and collector number), as Scryfall has them now,
// prices included. The catalog keeps no prices, so they are always asked anew.
export async function fetchPrintingsByNumber(db, places) {
  const cards = []
  for (let start = 0; start < places.length; start += 75) {
    const identifiers = places.slice(start, start + 75).map(({ set, number }) => ({ set: normalize(set), collector_number: String(number) }))
    cards.push(...(await upstream(db, '/cards/collection', { identifiers })).data)
  }
  return cards
}

// Card names starting like the query (Scryfall's autocomplete), for fixing a misspelt card.
export async function autocompleteCardNames(db, query) {
  const result = await upstream(db, '/cards/autocomplete?' + new URLSearchParams({ q: query }), undefined, true)
  return Array.isArray(result?.data) ? result.data.slice(0, 12) : []
}

// Every English card name (Scryfall's catalog), for the card scanner to match what it
// reads against. Asked of Scryfall at most once a day; between restarts it is kept in
// the database, and an old list is served when Scryfall cannot be reached.
let cardNamesMemo = null
export async function cardNameCatalog(db) {
  const state = db.collection('scryfallstate')
  cardNamesMemo ??= await state.findOne({ _id: 'card-names' })
  if (cardNamesMemo && Date.now() - new Date(cardNamesMemo.fetchedAt).getTime() < DAY) return cardNamesMemo
  try {
    const result = await upstream(db, '/catalog/card-names')
    const names = Array.isArray(result?.data) ? result.data.filter(name => typeof name === 'string') : []
    if (names.length < 1000) throw new Error('Scryfall sent too few card names')
    cardNamesMemo = { _id: 'card-names', names, fetchedAt: new Date() }
    await state.updateOne({ _id: 'card-names' }, { $set: { names, fetchedAt: cardNamesMemo.fetchedAt } }, { upsert: true })
  } catch (error) {
    if (!cardNamesMemo) throw error
  }
  return cardNamesMemo
}

// The cards of one set (the scanner knows the set the cards come from): their names,
// for matching titles against a few hundred names instead of thirty thousand. The
// set's printings are saved on the way, so each card's printing in that set is in the
// catalog before it is scanned. Asked of Scryfall at most once a day per set; an older
// list is served when Scryfall cannot be reached.
const SET_PAGES_MAX = 8
export async function setCardList(db, code) {
  const key = normalize(code)
  const sets = db.collection('scryfallsets')
  const known = await sets.findOne({ _id: key }, { projection: { name: 1, cardNames: 1, cardNamesAt: 1 } })
  if (known?.cardNames && Date.now() - new Date(known.cardNamesAt).getTime() < DAY) {
    return { code: key, name: known.name ?? '', names: known.cardNames }
  }
  try {
    const names = new Set()
    let setName = known?.name ?? ''
    for (let page = 1; page <= SET_PAGES_MAX; page++) {
      const query = new URLSearchParams({ q: 'e:' + key + ' unique:prints', order: 'set', page: String(page) })
      const result = await upstream(db, '/cards/search?' + query, undefined, true)
      const cards = result?.data ?? []
      await saveCards(db, cards)
      for (const card of cards) {
        if (!isPlayablePrinting(card)) continue
        names.add(card.name)
        setName ||= card.set_name ?? ''
      }
      if (!result?.has_more) break
    }
    if (!names.size) {
      if (known?.cardNames) return { code: key, name: setName, names: known.cardNames }
      return { code: key, name: setName, names: [] }
    }
    const cardNames = [...names]
    await sets.updateOne({ _id: key }, { $set: { code: key, cardNames, cardNamesAt: new Date(), ...(setName && !known?.name ? { name: setName } : {}) } }, { upsert: true })
    return { code: key, name: setName, names: cardNames }
  } catch (error) {
    if (known?.cardNames) return { code: key, name: known.name ?? '', names: known.cardNames }
    throw error
  }
}

// The sets a set belongs to, nearest first: Multiverse Legends (mul) is part of March of
// the Machine (mom), a promo set can belong to a sheet that belongs to an expansion.
// Read from Scryfall's parent_set_code, which the daily set sync keeps (null: no parent).
// A set the sync has not seen with that field yet is asked of Scryfall once.
const SET_LINEAGE_MAX = 4
export async function setLineage(db, code) {
  const sets = db.collection('scryfallsets')
  const key = normalize(code)
  let name = ''
  const parents = []
  let current = key
  for (let depth = 0; current && depth <= SET_LINEAGE_MAX; depth++) {
    let known = await sets.findOne({ _id: current }, { projection: { name: 1, parent_set_code: 1 } })
    if (known?.parent_set_code === undefined) {
      const set = await upstream(db, '/sets/' + encodeURIComponent(current), undefined, true).catch(() => null)
      if (set?.code) {
        const { name: setName, scryfall_uri, set_type, search_uri, icon_svg_uri, parent_set_code } = set
        known = { name: setName, parent_set_code: parent_set_code ?? null }
        await sets.updateOne({ _id: current }, { $set: { code: current, name: setName, scryfall_uri, set_type, search_uri, icon_svg_uri, parent_set_code: known.parent_set_code } }, { upsert: true })
      }
    }
    if (depth === 0) name = known?.name ?? ''
    else parents.push(current)
    const parent = normalize(known?.parent_set_code)
    current = parent && parent !== current && !parents.includes(parent) ? parent : ''
  }
  return { code: key, name, parents }
}

// Scryfall has no box art. A set's cover for the starting display carousel is the
// art of its most played legendary mythic (else mythic, else rare) printed in the set.
// Remembered on the set for a week; a failed lookup is tried again next time.
const COVER_QUERIES = ['r:mythic t:legendary', 'r:mythic', 'r:rare']

export async function setCoverArt(db, code) {
  const key = normalize(code)
  const sets = db.collection('scryfallsets')
  const known = await sets.findOne({ _id: key }, { projection: { coverArt: 1, coverArtAt: 1 } })
  if (known?.coverArtAt && Date.now() - new Date(known.coverArtAt).getTime() < 7 * DAY) return known.coverArt ?? null
  try {
    let cover = null
    for (const filter of COVER_QUERIES) {
      const query = new URLSearchParams({ q: `e:${key} ${filter} -is:digital`, order: 'edhrec', unique: 'art' })
      const result = await upstream(db, '/cards/search?' + query, undefined, true)
      const card = (result?.data ?? []).find(entry => isPlayablePrinting(entry) && (entry.image_uris?.art_crop || entry.card_faces?.[0]?.image_uris?.art_crop))
      if (card) {
        cover = {
          url: card.image_uris?.art_crop ?? card.card_faces[0].image_uris.art_crop,
          card: card.name,
          artist: card.artist ?? '',
        }
        break
      }
    }
    await sets.updateOne({ _id: key }, { $set: { coverArt: cover, coverArtAt: new Date() } }, { upsert: true })
    return cover
  } catch {
    return known?.coverArt ?? null
  }
}

// Scryfall gives prices as strings; a missing or broken one is null.
const euro = value => {
  const price = Number(value ?? Number.NaN)
  return Number.isFinite(price) && price >= 0 ? price : null
}

async function saveCards(db, records) {
  if (!records.length) return
  await db.collection('scryfallcards').bulkWrite(records.map(card => ({
    updateOne: {
      filter: { _id: card.id },
      update: { $set: {
        card: compactCard(card),
        prices: { eur: euro(card.prices?.eur), eur_foil: euro(card.prices?.eur_foil) },
        names: cardNames(card),
        released: card.released_at ?? '',
        playable: isPlayablePrinting(card),
        preferred: card.lang === 'en' && card.games?.includes('paper') && !card.promo && isPlayablePrinting(card) ? 1 : 0,
      } },
      upsert: true,
    },
  })), { ordered: false })
}

async function referencedNames(db) {
  const names = new Set()
  const add = name => { if (typeof name === 'string' && normalize(name)) names.add(normalize(name)) }
  const includeCards = cards => { for (const card of cards ?? []) add(typeof card === 'string' ? card : card.name) }
  for await (const pool of db.collection('cardpools').find({}, { projection: { cards: 1 } })) includeCards(pool.cards)
  for await (const deck of db.collection('decklists').find({}, { projection: { commanderName: 1, cards: 1, gameChangerSlots: 1 } })) {
    add(deck.commanderName)
    includeCards(deck.cards)
    for (const slot of deck.gameChangerSlots ?? []) {
      if (!slot) continue
      add(slot)
    }
  }
  for await (const game of db.collection('games').find({}, { projection: { players: 1 } })) {
    for (const player of game.players ?? []) {
      add(player.commander)
      includeCards(player.decklist?.cards)
    }
  }
  for await (const player of db.collection('players').find({}, { projection: { purchases: 1 } })) {
    for (const purchase of player.purchases ?? []) includeCards(purchase.cards)
  }
  for await (const job of db.collection('scryfalljobs').find({}, { projection: { identifier: 1 } })) add(job.identifier.name)
  for await (const card of db.collection('scryfallcards').find({}, { projection: { 'card.name': 1 } })) add(card.card.name)
  return names
}

async function upstream(db, path, body, allowNotFound = false) {
  const state = db.collection('scryfallstate')
  const limit = await state.findOne({ _id: 'upstream' })
  if (limit?.resumeAt > new Date()) throw new Error('Scryfall cooldown is active')
  await delay(150)
  const response = await fetch(API + path, {
    headers: HEADERS,
    ...(body && { method: 'POST', headers: { ...HEADERS, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(20_000),
  })
  if (response.status === 429) {
    const retry = response.headers.get('Retry-After')
    const retryAt = retry && /^\d+$/.test(retry) ? Date.now() + Number(retry) * 1000 : Date.parse(retry ?? '')
    await state.updateOne({ _id: 'upstream' }, { $max: { resumeAt: new Date(Math.max(Date.now() + 60_000, retryAt || 0)) } }, { upsert: true })
  }
  if (allowNotFound && response.status === 404) return null
  if (!response.ok) throw new Error('Scryfall returned HTTP ' + response.status)
  return response.json()
}

async function processJobs(db) {
  const jobs = db.collection('scryfalljobs')
  const batch = await jobs.find({ nextAt: { $lte: new Date() } }).sort({ nextAt: 1 }).limit(75).toArray()
  if (!batch.length) return
  const identifiers = batch.map(job => job.identifier)
  const cached = await lookupCards(db, identifiers)
  const uncached = batch.filter((job, index) => !cached[index])
  const existing = batch.filter((job, index) => cached[index])
  if (existing.length) await jobs.deleteMany({ _id: { $in: existing.map(job => job._id) } })
  if (!uncached.length) return
  const result = await upstream(db, '/cards/collection', { identifiers: uncached.map(({ identifier }) => (
    identifier.id ? { id: identifier.id } : { name: identifier.name, ...(identifier.setCode && { set: identifier.setCode }) }
  )) })
  await saveCards(db, result.data)
  const found = await lookupCards(db, uncached.map(job => job.identifier))
  await jobs.bulkWrite(uncached.map((job, index) => {
    if (found[index]) return { deleteOne: { filter: { _id: job._id } } }
    const retryAt = new Date(Date.now() + DAY)
    return { updateOne: { filter: { _id: job._id }, update: { $set: { missingUntil: retryAt }, $unset: { nextAt: '' } } } }
  }))
}

async function processPrintings(db) {
  const coverage = db.collection('scryfallprintings')
  const job = await coverage.findOne({ nextAt: { $lte: new Date() } }, { sort: { nextAt: 1 } })
  if (!job) return
  const query = new URLSearchParams({
    q: '!"' + job.name.replaceAll('"', '') + '" unique:prints',
    order: 'released',
    dir: 'desc',
    page: String(job.page ?? 1),
  })
  const result = await upstream(db, '/cards/search?' + query, undefined, true)
  await saveCards(db, result?.data ?? [])
  await coverage.updateOne({ _id: job._id }, {
    ...(result?.has_more
      ? { $set: { page: (job.page ?? 1) + 1, nextAt: new Date() } }
      : { $set: { page: 1, checkedUntil: new Date(Date.now() + DAY) }, $unset: { nextAt: '' } }),
  })
}

async function refreshBulk(db) {
  const state = db.collection('scryfallstate')
  const metadata = await upstream(db, '/bulk-data/default-cards')
  const url = new URL(metadata.jsonl_download_uri)
  if (url.protocol !== 'https:' || url.hostname !== 'data.scryfall.io') throw new Error('Unexpected Scryfall bulk URL')
  const names = await referencedNames(db)
  const response = await fetch(url, { signal: AbortSignal.timeout(480_000) })
  if (!response.ok || !response.body) throw new Error('Scryfall bulk download failed with HTTP ' + response.status)
  const source = Readable.fromWeb(response.body)
  const decoded = createGunzip()
  source.on('error', error => decoded.destroy(error))
  const lines = createInterface({ input: source.pipe(decoded), crlfDelay: Infinity })
  const matched = new Set()
  let batch = []
  let printings = 0
  try {
    for await (const line of lines) {
      if (!line) continue
      const card = JSON.parse(line)
      const aliases = cardNames(card).filter(name => names.has(name))
      if (!aliases.length) continue
      for (const name of aliases) matched.add(name)
      batch.push(card)
      printings++
      if (batch.length >= 1000) {
        await saveCards(db, batch)
        batch = []
      }
    }
    await saveCards(db, batch)
  } finally {
    lines.close()
    source.destroy()
    decoded.destroy()
  }

  const { data: sets } = await upstream(db, '/sets')
  await db.collection('scryfallsets').bulkWrite(sets.map(({ code, name, scryfall_uri, set_type, search_uri, icon_svg_uri, parent_set_code }) => ({
    updateOne: { filter: { _id: code }, update: { $set: { code, name, scryfall_uri, set_type, search_uri, icon_svg_uri, parent_set_code: parent_set_code ?? null } }, upsert: true },
  })), { ordered: false })
  const coverage = db.collection('scryfallprintings')
  const nextAt = new Date(Date.now() + DAY)
  if (matched.size) {
    await coverage.bulkWrite([...matched].map(name => ({
      updateOne: { filter: { _id: name }, update: { $set: { checkedUntil: nextAt, page: 1 }, $unset: { nextAt: '' }, $setOnInsert: { name } }, upsert: true },
    })), { ordered: false })
  }
  const stats = { referencedNames: names.size, matchedNames: matched.size, printings, sourceUpdatedAt: metadata.updated_at }
  await state.updateOne({ _id: 'bulk' }, { $set: { ...stats, completedAt: new Date(), nextAt: new Date(Date.now() + DAY) } }, { upsert: true })
  return stats
}

export async function runCatalogCycle(db, { forceBulk = false } = {}) {
  const state = db.collection('scryfallstate')
  if ((await state.findOne({ _id: 'upstream' }))?.resumeAt > new Date()) return
  const owner = randomUUID()
  const lock = await state.findOneAndUpdate(
    { _id: 'worker', until: { $lte: new Date() } },
    { $set: { owner, until: new Date(Date.now() + 900_000) } },
    { upsert: true, returnDocument: 'after' },
  ).catch(error => { if (error.code !== 11000) throw error })
  if (!lock) return
  try {
    if (forceBulk) return await refreshBulk(db)
    try {
      await processJobs(db)
      await processPrintings(db)
    } catch (error) {
      await state.updateOne({ _id: 'upstream' }, { $max: { resumeAt: new Date(Date.now() + 60_000) } }, { upsert: true })
      throw error
    }
    const bulk = await state.findOne({ _id: 'bulk' })
    if (!bulk?.nextAt || bulk.nextAt <= new Date()) {
      // Leave a retry window if the download is interrupted or fails.
      await state.updateOne({ _id: 'bulk' }, { $set: { nextAt: new Date(Date.now() + 3_600_000) } }, { upsert: true })
      return await refreshBulk(db)
    }
  } finally {
    await state.updateOne({ _id: 'worker', owner }, { $set: { until: new Date(0) } })
  }
}
