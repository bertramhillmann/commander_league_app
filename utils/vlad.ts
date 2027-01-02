/**
 * LET THE RIGHT ONE IN (unlock 'dracula', composables/unlocks/useVlad): Vlad, "the new one in the league", is
 * no player and only exists in the browser (composables/useChat), like Samara and Deadpool. He wants
 * to be invited. Letting him in (his door, or "@inv: vlad") ends it in blood; looking him up first,
 * on his profile (/players/Vlad), finds his weakness in his cardpool.
 */
import type { PlayerGameRecord, PlayerState } from '~/utils/league/engine'
import type { CardpoolResponse } from '~/utils/cardpool'
import type { LoosterPurchaseRecord } from '~/utils/loosterPurchases'

export const VLAD = { key: 'vlad', name: 'Vlad' }
/** His profile's path. */
export const VLAD_PATH = '/players/Vlad'

/** Of the page changes at night (where the chat shows), how many bring him. */
export const VLAD_CHANCE = 1 / 100
/** He comes only from midnight to 3:59 German time. */
export const VLAD_NIGHT_TO = '04:00'
export const isVladNight = (time: string) => Boolean(time) && time < VLAD_NIGHT_TO

/** "@inv: vlad" (any case, the colon optional): letting him in. No command of the app, only his trap. */
export const INVITE_VLAD = /^\s*@inv\s*:?\s*vlad\s*$/i

/** What he writes first; the line with `door` shows his door to click. */
export const VLAD_INTRO: { text: string, door?: true }[] = [
  { text: 'Hey there' },
  { text: 'Ich bin der neue in der Liga' },
  { text: 'vll kannst du mir kurz helfen? ich glaub ich brauch noch n inv oder so' },
  { text: 'thrym meinte, jeder spieler kann das machen' },
  { text: 'klick einfach hier rauf', door: true },
  { text: 'oder schreib @inv: vlad, das geht wohl auch' },
]

/** While the player does nothing, every `VLAD_INSIST_MS`. */
export const VLAD_INSIST = [
  'hallo? bist du noch da?',
  'nur kurz das inv, dann bin ich auch schon drin',
  'ich steh hier echt schon ne weile draußen',
  'komm schon, einmal klicken',
  'die anderen haben gesagt du bist nett',
  'lass mich doch einfach rein',
  'ist auch ganz schön kalt hier draußen',
  'ich beiß schon nicht',
  'nur ein inv. mehr will ich gar nicht',
]

/** His answers to anything the player writes: they fit almost everything. */
export const VLAD_REPLIES = [
  'ja voll cool',
  'thxx',
  'muss ich mal checken',
  'haha ja',
  'echt jetzt?',
  'ok nice',
  'klingt gut',
  'weiß ich grad gar nicht',
  'ja kann sein',
  'erzähl ich dir später',
  'stimmt schon irgendwie',
  'lol',
]

/** After so many times insisting without an answer, he gives up. */
export const VLAD_PATIENCE = 10
export const VLAD_GIVES_UP = 'naja egal. frag ich halt wen anders'
/** After the blood. */
export const VLAD_THANKS = 'Danke für die Einladung.'

/** A card of his profile: Scryfall set and collector number, and the name it shows. */
export type VladCard = { set: string, number: string, name: string }
export const VLAD_COMMANDERS: VladCard[] = [
  { set: 'vow', number: '341', name: 'Edgar, Charmed Groom // Edgar Markov\'s Coffin' },
  { set: 'vow', number: '334', name: 'Falkenrath Forebear' },
  { set: 'vow', number: '338', name: 'Voldaren Bloodcaster // Bloodbat Summoner' },
]
/** The art behind his name, in place of a signature commander. */
export const VLAD_ESTATE: VladCard = { set: 'vow', number: '403', name: 'Voldaren Estate' }
/** Clicked in his cardpool: she lets him in. */
export const VLAD_HENRIKA: VladCard = { set: 'vow', number: '335', name: 'Henrika Domnathi // Henrika, Infernal Seer' }
/** Clicked in his cardpool: the unlock. */
export const VLAD_THIRST: VladCard = { set: 'vow', number: '333', name: 'Thirst for Discovery' }
/** His shop history: this many of these. */
export const VLAD_BLOOD: VladCard = { set: 'tvow', number: '17', name: 'Blood' }
export const VLAD_BLOOD_BUYS = 100
export const VLAD_RATING = 4000

/** A Scryfall picture of a card (the front face), `art` for its art alone. */
export const vladImage = (card: VladCard, version: 'normal' | 'art_crop' = 'normal') =>
  `https://api.scryfall.com/cards/${card.set}/${card.number}?format=image&version=${version}`

/** What he answers to a message of the player's. */
export const vladReply = (last?: string) => {
  const options = VLAD_REPLIES.filter(reply => reply !== last)
  return options[Math.floor(Math.random() * options.length)]!
}

// ── His profile (pages/players/[playerId] while he is there): made up in the browser, never in the league ──

/** Games per commander, every one won. */
const VLAD_GAMES_EACH = 7
/** The commanders' names as the profile shows them (front faces). */
export const VLAD_COMMANDER_NAMES = VLAD_COMMANDERS.map(card => card.name.split(' // ')[0]!)

/** His game records: four-player games, all won, the rating climbing to `VLAD_RATING`. */
export function vladRecords(): PlayerGameRecord[] {
  const total = VLAD_GAMES_EACH * VLAD_COMMANDER_NAMES.length
  return Array.from({ length: total }, (_, index) => {
    const commander = VLAD_COMMANDER_NAMES[index % VLAD_COMMANDER_NAMES.length]!
    const round = Math.floor(index / VLAD_COMMANDER_NAMES.length)
    const rating = (at: number) => Math.round(1500 + ((VLAD_RATING - 1500) * at) / total)
    const mmr = (at: number) => 1500 + 160 * at
    return {
      gameId: `vlad-${index + 1}`,
      playerName: VLAD.name,
      commander,
      placement: 1,
      placementShare: 1,
      basePoints: 3,
      lPoints: 0,
      finalPoints: 3,
      ratingBefore: rating(index),
      ratingAfter: rating(index + 1),
      commanderMMRBefore: mmr(round),
      commanderMMRAfter: mmr(round + 1),
      commanderMMRDelta: 160,
      rankBefore: 1,
      rankAfter: 1,
      playerCount: 4,
    }
  })
}

/** His league state: every game a win. */
export function vladState(): PlayerState {
  const games = VLAD_GAMES_EACH * VLAD_COMMANDER_NAMES.length
  return {
    name: VLAD.name, totalPoints: games * 3, totalLPoints: 0, totalBasePoints: games * 3,
    baseWins: games, draws: 0, gamesPlayed: games, wins: games, commanderTiers: {},
  }
}

/** His cardpool: Henrika and Thirst for Discovery, nothing else. */
export function vladCardpool(): CardpoolResponse {
  return {
    playerName: VLAD.name,
    isOwner: false,
    cards: [VLAD_HENRIKA, VLAD_THIRST].map(card => ({ name: card.name, quantity: 1, printing: { set: card.set, collectorNumber: card.number } })),
  }
}

/** His shop history: `VLAD_BLOOD_BUYS` Blood tokens, one a night, newest first. */
export function vladPurchases(now = Date.now()): LoosterPurchaseRecord[] {
  return Array.from({ length: VLAD_BLOOD_BUYS }, (_, index) => {
    const date = new Date(now - index * 86_400_000).toISOString().slice(0, 10)
    return {
      id: `vlad-blood-${index + 1}`,
      playerName: VLAD.name,
      name: VLAD_BLOOD.name,
      type: 'card:blood',
      cost: 1,
      set: VLAD_BLOOD.set,
      set_name: 'Innistrad: Crimson Vow Tokens',
      cards: [VLAD_BLOOD.name],
      date,
      priceEuro: 0,
    }
  })
}
