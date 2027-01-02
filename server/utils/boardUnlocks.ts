import { noteTableUnlock, type TableUnlockNote } from './tableUnlocks'
import { isBasicLandCard, type TableCard } from '~/utils/play'
import type { UnlockId } from '~/utils/unlocks'

/**
 * Unlocks read off the board after every table action (server/utils/playTable applyTableAction),
 * while the game runs (two players or more still in) and for players who have not conceded.
 * They are noted on the table (server/utils/tableUnlocks) and handed out when the game is recorded
 * (server/utils/gameUnlocks); most are handed out at once instead (IMMEDIATE_TABLE_UNLOCKS,
 * server/utils/immediateUnlocks). Cards count for the player who controls them, except:
 * - Engage! ('trek_2'): one of the player's own TRK (Star Trek) cards on the battlefield, whoever controls it.
 * - DEFY REALITY ('spongebob'): 17 token creatures and no real (non-token) creature.
 * - GET OUT OF MY SWAMP ('shrek'): 10 basic Swamps (Snow-Covered too; no nonbasic Swamp types, tokens or face-down cards).
 * - YOU'RE BREATHTAKING ('keanu'): exactly 69 life, 7 cards in hand and 42 in the library at once.
 * - WUBBA LUBBA DUB DUB ('rick_2'): 21 artifacts, tokens included.
 * - IMPRISONED IN THE MOON ('emrakul'): the card Imprisoned in the Moon on the battlefield, whoever controls it: goes to its owner.
 * - EDGAR MARKOV THE FIRST VAMPIRE ('edgar'): one of the player's commanders on the battlefield as a Vampire creature (the face it shows), whoever controls it.
 * - ROTTEN SULTAI ('sidisi'): 70 of the player's cards in their graveyard at once, their commanders' color identity only blue, black and/or green
 *   (from TableCard.colorIdentity: decks loaded before it was kept have none and do not count).
 * - GHOUL CALLER ('gisa'): 14 Zombie creatures, tokens included (a name-only token counts when its name says Zombie).
 * - EATER OF ALL ('ygra'): a Food token on the battlefield: goes to the player who made it (its owner), whoever controls it.
 * - IT SPARKLES ('sparkles'): one of the player's own foil cards (TableCard.foil, from their cardpool) on their own battlefield
 *   as a creature, face up. A card someone else took control of does not count.
 * - MY LITTLE PONY ('pony'): a Horse creature on the battlefield, tokens included (a name-only token counts when its name
 *   says Horse): goes to its owner (who cast it or made it), whoever controls it.
 * - LIFE FINDS A WAY ('jeff'): a Dinosaur creature card (no token) on the battlefield: goes to its owner, whoever controls it.
 * - SHELOB ('shelob'): a Spider creature card (no token) on the battlefield: goes to its owner, whoever controls it.
 * - ROAR OF THE WORLD ('arahbo'): one of the player's commanders (no token) on the battlefield as a Cat creature (the face
 *   it shows): goes to its owner, whoever controls it.
 * - FULLMOON ('fullmoon'): a Werewolf creature on the battlefield, tokens included: goes to its owner, whoever controls it.
 * - THE GITROG MONSTER ('gitrog'): 18 of the player's land cards in their graveyard at once (front face a Land, land creatures too).
 * - GRAY MERCHANT OF ASPHODEL ('gray'): devotion to black of 10 or more: black mana symbols in the mana costs of the
 *   permanents the player controls (TableCard.manaCost, the face shown; hybrid and Phyrexian black count, tokens that
 *   are copies too; face-down cards and cards without a known cost count none).
 * - I KNOW HOW IT ENDS ('thassa'): 5 cards or fewer left in the player's library, from a real deck (more than 5 of the
 *   player's own non-token cards at the table, library included), so an empty test deck does not count.
 * - LANDFALL ('taty'): 16 lands the player controls (the face shown is a Land; land tokens too; name-only cards and
 *   tokens by a basic land's name; face-down cards are no lands).
 *
 * Read off the final board when the game is recorded (endBoardNotes), for the sole winner only:
 * - COLOSSAL DREADMAW ('colossal'): the card Colossal Dreadmaw (no token copy) on the winner's battlefield, under their control.
 *
 * A card's types are those of the face it shows; a face-down card is a 2/2 creature and nothing
 * else. A token made by name alone has no type line: it is an artifact if its name is one of the
 * usual artifact tokens (Treasure, Clue, Food …), and a creature unless its name is one of the
 * usual noncreature tokens.
 */

export const BOARD = { DEVOTION: 10, TOKEN_ARMY: 17, SWAMPS: 10, ARTIFACTS: 21, KEANU: { life: 69, hand: 7, library: 42 }, GRAVEYARD: 70, ZOMBIES: 14, RATS: 20, ANGELS: 7, GRAVEYARD_LANDS: 18, LANDS: 16, LIBRARY_LEFT: 5, HUGE_POWER: 5, HUGE_CREATURES: 10 }
const SULTAI = new Set(['U', 'B', 'G'])

const ARTIFACT_TOKENS = new Set(['treasure', 'clue', 'food', 'blood', 'gold', 'map', 'powerstone', 'incubator', 'junk', 'shard', 'lander', 'mutagen'])
const NONCREATURE_TOKENS = new Set([
  ...ARTIFACT_TOKENS, 'walker', 'emblem', 'the monarch', 'monarch', 'the initiative', 'initiative', 'city\'s blessing',
  'day', 'night', 'energy', 'poison', 'experience',
])

export type BoardCard = Pick<TableCard, 'owner' | 'controller' | 'zone' | 'token' | 'ability' | 'typeLine' | 'name' | 'faceDown' | 'transformed' | 'set' | 'commander' | 'colorIdentity' | 'foil' | 'manaCost' | 'power' | 'toughness' | 'pt' | 'counters'>
type BoardSeat = { key: string, name: string, life: number, library: readonly unknown[], conceded?: boolean }

function shownFace(card: BoardCard) {
  const faces = card.typeLine!.split(' // ')
  return (card.transformed ? faces[1] : undefined) ?? faces[0]!
}
const tokenName = (card: BoardCard) => card.name?.trim().toLowerCase() ?? ''

export function isCreature(card: BoardCard) {
  if (card.faceDown) return true
  if (card.typeLine) return /\bCreature\b/i.test(shownFace(card))
  return Boolean(card.token) && !NONCREATURE_TOKENS.has(tokenName(card))
}

/** A face-up creature with this creature type (the shown face's subtypes), or a name-only token whose name says it. */
function isCreatureOfType(card: BoardCard, type: string) {
  if (!isCreature(card) || card.faceDown) return false
  const word = new RegExp(`\\b${type}\\b`, 'i')
  if (card.typeLine) return word.test(shownFace(card).split(/\s+[—-]\s+/)[1] ?? '')
  return word.test(card.name ?? '')
}
export const isZombie = (card: BoardCard) => isCreatureOfType(card, 'Zombie')
/** LORD SKITTER: a Rat creature (tokens too; a name-only token named Rat). */
export const isRat = (card: BoardCard) => isCreatureOfType(card, 'Rat')
/** THE RACE: a Vehicle (the shown face's subtypes; face down it is none). Crewed or not: the table doesn't know. */
export const isVehicle = (card: BoardCard) => !card.faceDown && Boolean(card.typeLine) && /\bVehicle\b/i.test(shownFace(card).split(/\s+[—-]\s+/)[1] ?? '')
/** HEAVEN IS A PLACE ON EARTH: an Angel creature (tokens too; a name-only token named Angel). */
export const isAngel = (card: BoardCard) => isCreatureOfType(card, 'Angel')
export const isHorse = (card: BoardCard) => isCreatureOfType(card, 'Horse')
export const isWerewolf = (card: BoardCard) => isCreatureOfType(card, 'Werewolf')
/** An Elk creature (tokens too; a name-only token named Elk): OKO, THIEF OF CROWNS, for its controller. */
export const isElk = (card: BoardCard) => isCreatureOfType(card, 'Elk')
/** A Unicorn creature (tokens too; a name-only token named Unicorn): SCHMENDRICK, THE WIZARD, for its controller. */
export const isUnicorn = (card: BoardCard) => isCreatureOfType(card, 'Unicorn')
/** WELCOME TO THE FAMILY: a commander card whose front face is a Vampire creature, wherever it is. */
export const isVampireCommanderCard = (card: BoardCard) => Boolean(card.commander) && !card.token && Boolean(card.typeLine)
  && /\bCreature\b/i.test(card.typeLine!.split(' // ')[0]!) && /\bVampire\b/i.test(card.typeLine!.split(' // ')[0]!.split(/\s+[—-]\s+/)[1] ?? '')

/** SOVEREIGN OF THE SEAS: a Kraken, a Leviathan and a Serpent, three different creatures (tokens too; name-only tokens by name). */
export const SEA_TYPES = ['Kraken', 'Leviathan', 'Serpent'] as const
export const seaTypesOf = (card: BoardCard) => SEA_TYPES.filter(type => isCreatureOfType(card, type))
/** Whether these creatures' sea types (one list per creature) cover all three with a different creature each. */
export function coversSeas(creatures: ReadonlyArray<readonly string[]>) {
  const fill = (at: number, used: ReadonlySet<number>): boolean => at === SEA_TYPES.length
    || creatures.some((types, index) => !used.has(index) && types.includes(SEA_TYPES[at]!) && fill(at + 1, new Set([...used, index])))
  return fill(0, new Set())
}
/** SHELOB: a Spider creature card (the shown face's subtypes); tokens do not count. */
export const isSpiderCard = (card: BoardCard) => !card.token && isCreatureOfType(card, 'Spider')
/** A Dinosaur creature card: tokens do not count. */
export const isDinosaurCard = (card: BoardCard) => !card.token && isCreatureOfType(card, 'Dinosaur')

export function isArtifact(card: BoardCard) {
  if (card.faceDown) return false
  if (card.typeLine) return /\bArtifact\b/i.test(shownFace(card))
  return Boolean(card.token) && ARTIFACT_TOKENS.has(tokenName(card))
}

/** A land on the battlefield: the face it shows is a Land, or (no type line) a basic land's name. */
export function isLand(card: BoardCard) {
  if (card.faceDown) return false
  if (card.typeLine) return /\bLand\b/i.test(shownFace(card))
  return Boolean(card.name) && isBasicLandCard({ name: card.name! })
}

export function isBasicSwamp(card: BoardCard) {
  if (card.token || card.faceDown || !card.name || !isBasicLandCard({ name: card.name, typeLine: card.typeLine })) return false
  return card.typeLine ? /\bSwamp\b/.test(card.typeLine) : /^(snow-covered )?swamp$/i.test(card.name.trim())
}

/** Black mana symbols in the mana cost of the face it shows ({B}, {B/G}, {2/B}, {B/P}): its devotion to black. */
export function blackDevotion(card: BoardCard) {
  if (card.faceDown || !card.manaCost) return 0
  const faces = card.manaCost.split(' // ')
  const cost = (card.transformed ? faces[1] : faces[0]) ?? ''
  return (cost.match(/\{[^}]*\}/g) ?? []).filter(symbol => symbol.slice(1, -1).toUpperCase().split('/').includes('B')).length
}

const isTrek = (card: BoardCard) => !card.token && card.set?.trim().toLowerCase() === 'trk'
const isVampireCommander = (card: BoardCard) => Boolean(card.commander) && !card.token && !card.faceDown && Boolean(card.typeLine)
  && /\bCreature\b/i.test(shownFace(card)) && /\bVampire\b/i.test(shownFace(card).split(/\s+[—-]\s+/)[1] ?? '')
/** ROAR OF THE WORLD: a commander card (no token) whose shown face is a Cat creature. */
export const isCatCommander = (card: BoardCard) => Boolean(card.commander) && !card.token && Boolean(card.typeLine) && isCreatureOfType(card, 'Cat')
/** A Food token: Food among its subtypes, or a name-only token called Food. Copies of a Food count: they are made too. */
export const isFoodToken = (card: BoardCard) => Boolean(card.token) && !card.faceDown
  && (card.typeLine ? /\bFood\b/i.test(shownFace(card).split(/\s+[—-]\s+/)[1] ?? '') : tokenName(card) === 'food')
const isFoilCreature = (card: BoardCard) => Boolean(card.foil) && !card.token && !card.faceDown && card.owner === card.controller && isCreature(card)
/** A land card, as it lies in a graveyard: its front face (a modal card with a land back is no land card there). */
export const isLandCardInGraveyard = (card: BoardCard) => !card.token
  && (card.typeLine ? /\bLand\b/i.test(card.typeLine.split(' // ')[0]!) : Boolean(card.name) && isBasicLandCard({ name: card.name! }))
const isColossalDreadmaw = (card: BoardCard) => !card.token && !card.faceDown && card.name?.trim().toLowerCase() === 'colossal dreadmaw'
const isImprisonedInTheMoon = (card: BoardCard) => !card.token && !card.faceDown && card.name?.trim().toLowerCase() === 'imprisoned in the moon'

const WHOLE_NUMBER = /^[+-]?\d+$/
/**
 * A creature's power as it stands, or null when it cannot be told: the base power set at the
 * table, else the printed one (a face-down card is a 2/2; a back face's is not known), plus its
 * +1/+1 counters and minus its -1/-1 counters. "*" and X count as unknown.
 */
export function creaturePower(card: BoardCard) {
  if (!isCreature(card)) return null
  const base = card.pt?.power ?? (card.faceDown ? '2' : card.transformed ? undefined : card.power)
  if (!base || !WHOLE_NUMBER.test(base.trim())) return null
  const counter = (name: string) => (card.counters ?? []).filter(entry => entry.name === name).reduce((sum, entry) => sum + entry.value, 0)
  return Number(base.trim()) + counter('+1/+1') - counter('-1/-1')
}

/** A creature's toughness, as creaturePower: the base set at the table, else the printed one (`TableCard.toughness`), with counters. */
export function creatureToughness(card: BoardCard) {
  if (!isCreature(card)) return null
  const base = card.pt?.toughness ?? (card.faceDown ? '2' : card.transformed ? undefined : card.toughness)
  if (!base || !WHOLE_NUMBER.test(base.trim())) return null
  const counter = (name: string) => (card.counters ?? []).filter(entry => entry.name === name).reduce((sum, entry) => sum + entry.value, 0)
  return Number(base.trim()) + counter('+1/+1') - counter('-1/-1')
}

/** What each player has on the battlefield, by controller. */
function countBoard(cards: Iterable<BoardCard>) {
  const board = new Map<string, { tokenCreatures: number, realCreatures: number, swamps: number, artifacts: number, zombies: number, rats: number, angels: number, devotion: number, lands: number, huge: number }>()
  const trekOwners = new Set<string>()
  const moonOwners = new Set<string>()
  const vampireOwners = new Set<string>()
  const foodOwners = new Set<string>()
  const foilOwners = new Set<string>()
  const horseOwners = new Set<string>()
  const dinosaurOwners = new Set<string>()
  const spiderOwners = new Set<string>()
  const catCommanderOwners = new Set<string>()
  const werewolfOwners = new Set<string>()
  const elkControllers = new Set<string>()
  const unicornControllers = new Set<string>()
  // WELCOME TO THE FAMILY: players controlling a Vampire creature someone else owns.
  const vampireThieves = new Set<string>()
  const seaCreatures = new Map<string, string[][]>()
  // GONTI, LORD OF LUXURY: whose cards (no tokens) each player controls on the battlefield.
  const takenFrom = new Map<string, Set<string>>()
  for (const card of cards) {
    if (card.zone !== 'battlefield' || card.ability) continue
    const entry = board.get(card.controller) ?? { tokenCreatures: 0, realCreatures: 0, swamps: 0, artifacts: 0, zombies: 0, rats: 0, angels: 0, devotion: 0, lands: 0, huge: 0 }
    if (isCreature(card)) {
      if (card.token) entry.tokenCreatures++
      else entry.realCreatures++
    }
    if (isBasicSwamp(card)) entry.swamps++
    if (isLand(card)) entry.lands++
    if ((creaturePower(card) ?? 0) >= BOARD.HUGE_POWER) entry.huge++
    if (isArtifact(card)) entry.artifacts++
    if (isZombie(card)) entry.zombies++
    if (isRat(card)) entry.rats++
    if (isAngel(card)) entry.angels++
    entry.devotion += blackDevotion(card)
    if (isTrek(card)) trekOwners.add(card.owner)
    if (isImprisonedInTheMoon(card)) moonOwners.add(card.owner)
    if (isVampireCommander(card)) vampireOwners.add(card.owner)
    if (isFoodToken(card)) foodOwners.add(card.owner)
    if (isFoilCreature(card)) foilOwners.add(card.owner)
    if (isHorse(card)) horseOwners.add(card.owner)
    if (isDinosaurCard(card)) dinosaurOwners.add(card.owner)
    if (isSpiderCard(card)) spiderOwners.add(card.owner)
    if (isCatCommander(card)) catCommanderOwners.add(card.owner)
    if (isWerewolf(card)) werewolfOwners.add(card.owner)
    if (isElk(card)) elkControllers.add(card.controller)
    if (isUnicorn(card)) unicornControllers.add(card.controller)
    if (card.owner !== card.controller && isCreatureOfType(card, 'Vampire')) vampireThieves.add(card.controller)
    const seas = seaTypesOf(card)
    if (seas.length) seaCreatures.set(card.controller, [...seaCreatures.get(card.controller) ?? [], seas])
    if (!card.token && card.owner !== card.controller) {
      const owners = takenFrom.get(card.controller) ?? new Set<string>()
      takenFrom.set(card.controller, owners.add(card.owner))
    }
    board.set(card.controller, entry)
  }
  return { board, trekOwners, moonOwners, vampireOwners, foodOwners, foilOwners, horseOwners, dinosaurOwners, spiderOwners, catCommanderOwners, werewolfOwners, elkControllers, unicornControllers, vampireThieves, seaCreatures, takenFrom }
}

/** Which board unlocks each seat qualifies for right now, in seat order. */
export function boardUnlocksOf(table: { cards: Map<string, BoardCard>, players: readonly BoardSeat[] }) {
  const playing = table.players.filter(player => !player.conceded)
  if (playing.length < 2) return []
  const { board, trekOwners, moonOwners, vampireOwners, foodOwners, foilOwners, horseOwners, dinosaurOwners, spiderOwners, catCommanderOwners, werewolfOwners, elkControllers, unicornControllers, vampireThieves, seaCreatures, takenFrom } = countBoard(table.cards.values())
  const hands = new Map<string, number>()
  const graveyards = new Map<string, number>()
  const graveyardLands = new Map<string, number>()
  // Own cards outside the library (no tokens): with the library, how big the deck is.
  const ownCards = new Map<string, number>()
  const identities = new Map<string, Set<string>>()
  // Players whose commander is a Vampire creature (WELCOME TO THE FAMILY).
  const vampireLeaders = new Set<string>()
  for (const card of table.cards.values()) {
    if (isVampireCommanderCard(card)) vampireLeaders.add(card.owner)
    if (card.zone === 'hand') hands.set(card.owner, (hands.get(card.owner) ?? 0) + 1)
    if (!card.token) ownCards.set(card.owner, (ownCards.get(card.owner) ?? 0) + 1)
    if (card.zone === 'graveyard') graveyards.set(card.owner, (graveyards.get(card.owner) ?? 0) + 1)
    if (card.zone === 'graveyard' && isLandCardInGraveyard(card)) graveyardLands.set(card.owner, (graveyardLands.get(card.owner) ?? 0) + 1)
    if (card.commander && !card.token) {
      const identity = identities.get(card.owner) ?? new Set<string>()
      for (const color of card.colorIdentity ?? []) identity.add(color)
      identities.set(card.owner, identity)
    }
  }
  // A commander without a known color identity (an older deck) leaves it unknown: no Sultai.
  const unknown = new Set([...table.cards.values()].filter(card => card.commander && !card.token && !card.colorIdentity?.length).map(card => card.owner))
  const found: Array<{ id: UnlockId, player: BoardSeat }> = []
  for (const player of playing) {
    const own = board.get(player.key)
    if (trekOwners.has(player.key)) found.push({ id: 'trek_2', player })
    if (own && own.tokenCreatures >= BOARD.TOKEN_ARMY && !own.realCreatures) found.push({ id: 'spongebob', player })
    if (own && own.swamps >= BOARD.SWAMPS) found.push({ id: 'shrek', player })
    if (own && own.artifacts >= BOARD.ARTIFACTS) found.push({ id: 'rick_2', player })
    if (own && own.zombies >= BOARD.ZOMBIES) found.push({ id: 'gisa', player })
    if (own && own.rats >= BOARD.RATS) found.push({ id: 'skitter', player })
    if (own && own.angels >= BOARD.ANGELS) found.push({ id: 'serra', player })
    if (own && own.devotion >= BOARD.DEVOTION) found.push({ id: 'gray', player })
    if (own && own.lands >= BOARD.LANDS) found.push({ id: 'taty', player })
    if (own && own.huge >= BOARD.HUGE_CREATURES) found.push({ id: 'crater', player })
    if (player.library.length <= BOARD.LIBRARY_LEFT && player.library.length + (ownCards.get(player.key) ?? 0) > BOARD.LIBRARY_LEFT) {
      found.push({ id: 'thassa', player })
    }
    if (foodOwners.has(player.key)) found.push({ id: 'ygra', player })
    if (foilOwners.has(player.key)) found.push({ id: 'sparkles', player })
    if (horseOwners.has(player.key)) found.push({ id: 'pony', player })
    if (dinosaurOwners.has(player.key)) found.push({ id: 'jeff', player })
    if (spiderOwners.has(player.key)) found.push({ id: 'shelob', player })
    if (catCommanderOwners.has(player.key)) found.push({ id: 'arahbo', player })
    if (werewolfOwners.has(player.key)) found.push({ id: 'fullmoon', player })
    if (elkControllers.has(player.key)) found.push({ id: 'oko', player })
    if (unicornControllers.has(player.key)) found.push({ id: 'schmendrick', player })
    if (vampireThieves.has(player.key) && vampireLeaders.has(player.key)) found.push({ id: 'olivia', player })
    if (coversSeas(seaCreatures.get(player.key) ?? [])) found.push({ id: 'kiora', player })
    // A card of each of the three others, at a four-player table (conceded ones count too).
    if (table.players.length === 4 && table.players.every(other => other.key === player.key || takenFrom.get(player.key)?.has(other.key))) {
      found.push({ id: 'gonti', player })
    }
    if ((graveyardLands.get(player.key) ?? 0) >= BOARD.GRAVEYARD_LANDS) found.push({ id: 'gitrog', player })
    if (moonOwners.has(player.key)) found.push({ id: 'emrakul', player })
    if (vampireOwners.has(player.key)) found.push({ id: 'edgar', player })
    const identity = identities.get(player.key)
    if ((graveyards.get(player.key) ?? 0) >= BOARD.GRAVEYARD && identity?.size && !unknown.has(player.key) && [...identity].every(color => SULTAI.has(color))) {
      found.push({ id: 'sidisi', player })
    }
    if (player.life === BOARD.KEANU.life && (hands.get(player.key) ?? 0) === BOARD.KEANU.hand && player.library.length === BOARD.KEANU.library) {
      found.push({ id: 'keanu', player })
    }
  }
  return found
}

/**
 * When the game is recorded: what the final board shows, as notes that count only for the
 * game's sole winner (server/utils/gameUnlocks gameCandidates). The table as it was finished.
 */
export function endBoardNotes(table: { cards: Map<string, BoardCard>, players: readonly BoardSeat[] }): TableUnlockNote[] {
  const notes: TableUnlockNote[] = []
  for (const player of table.players) {
    const dreadmaw = [...table.cards.values()].some(card => card.zone === 'battlefield' && card.controller === player.key && isColossalDreadmaw(card))
    if (dreadmaw) notes.push({ id: 'colossal', key: player.key, name: player.name, ifWinner: true })
    // THE MANIAC: the winner's library is empty at the end of the game.
    if (!player.library.length) notes.push({ id: 'maniac', key: player.key, name: player.name, ifWinner: true })
  }
  return notes
}

/** After every table action. One pass over the cards. */
export function noteBoard(table: { cards: Map<string, BoardCard>, players: readonly BoardSeat[], stats?: Parameters<typeof noteTableUnlock>[0]['stats'] }) {
  for (const { id, player } of boardUnlocksOf(table)) noteTableUnlock(table, id, player)
}
