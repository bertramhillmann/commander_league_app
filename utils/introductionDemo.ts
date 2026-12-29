// Made-up league data for the introduction's demonstrations (/introduction): players and
// numbers are invented, the cards are real. Pictures straight from Scryfall's image server,
// resolved once, so the page asks no API on the way.

export interface DemoCard {
  name: string
  /** The art without the frame (Scryfall's art_crop). */
  art: string
  /** The whole card (Scryfall's normal). */
  card: string
}

const scryfall = (path: string, stamp: string): DemoCard['art'] => `https://cards.scryfall.io/${path}.jpg?${stamp}`
function card(name: string, id: string, stamp: string): DemoCard {
  const path = `front/${id[0]}/${id[1]}/${id}`
  return { name, art: scryfall(`art_crop/${path}`, stamp), card: scryfall(`normal/${path}`, stamp) }
}

export const DEMO_COMMANDERS = {
  maralen: card('Maralen, Fae Ascendant', 'c50f5408-5b5c-41dc-807e-136233403a09', '1783904406'),
  niv: card('Niv-Mizzet, Supreme', 'da1ff886-d3c8-43e5-8bf0-ba4f0b259781', '1783916512'),
  ellivere: card('Ellivere of the Wild Court', '45851394-b8f3-4713-8239-afcb387d47c5', '1783914992'),
  gishath: card('Gishath, Sun’s Avatar', 'bc4a65de-23b5-48f0-b8b7-94608eaced3e', '1783913733'),
  teysa: card('Teysa Karlov', 'cd14f1ce-7fcd-485c-b7ca-01c5b45fdc01', '1783915608'),
  kellan: card('Kellan, the Kid', '04dfbc4c-ab21-45db-bbd9-b9d245d60015', '1783911792'),
  ghalta: card('Ghalta, Primal Hunger', '6a9c39e4-a8cf-42dd-8d0e-45634b335546', '1783909058'),
  yarok: card('Yarok, the Desecrated', 'c08a2da8-3ce7-4e0d-bdb0-81b6cdf3126a', '1783904533'),
}

/** A Bloomburrow booster, as the scanner and the Looster open it. */
export const DEMO_BOOSTER: DemoCard[] = [
  card('Heartfire Hero', '48ace959-66b2-40c8-9bff-fd7ed9c99a82', '1783910820'),
  card('Lightshell Duo', '2f00c834-b4a9-45b8-bb3f-22c2a42314a0', '1783910847'),
  card('Mabel, Heir to Cragflame', 'be6627fd-729d-44f2-b6bf-5299f49d1e3d', '1783910794'),
  card('Fecund Greenshell', '80b3e815-0e2e-4325-b1d5-5531b7b92da6', '1783910810'),
  card('Valley Questcaller', 'ba629ca8-a368-4282-8a61-9bf6a5c217f0', '1783910855'),
  card('Season of the Burrow', '33bf9c60-4e58-48a4-8e53-abef7ab3b671', '1783910856'),
]

export interface DemoPlayer {
  name: string
  /** The portrait's colour, in place of a photo. */
  tone: string
  rating: number
  trend: number
  games: number
  topCommander: keyof typeof DEMO_COMMANDERS
  topMmr: number
}

/** Invented league members, best rated first. */
export const DEMO_PLAYERS: DemoPlayer[] = [
  { name: 'Mira', tone: '#8a3ffc', rating: 1912, trend: 2, games: 41, topCommander: 'niv', topMmr: 2268 },
  { name: 'Jonas', tone: '#c8402f', rating: 1874, trend: -1, games: 37, topCommander: 'gishath', topMmr: 2104 },
  { name: 'Selin', tone: '#2f9e8f', rating: 1820, trend: 1, games: 44, topCommander: 'teysa', topMmr: 1968 },
  { name: 'Kaito', tone: '#d08a2e', rating: 1771, trend: 0, games: 29, topCommander: 'kellan', topMmr: 1893 },
  { name: 'Lea', tone: '#4c7bd9', rating: 1735, trend: -2, games: 33, topCommander: 'ghalta', topMmr: 1812 },
  { name: 'Fynn', tone: '#6f9a5b', rating: 1688, trend: 1, games: 22, topCommander: 'yarok', topMmr: 1706 },
]

/** An MMR curve: from the start value through ups and downs to the end, for the demo charts. */
export function demoCurve(from: number, to: number, points: number, seed: number) {
  let state = seed
  const random = () => {
    state = (state * 9301 + 49297) % 233280
    return state / 233280
  }
  return Array.from({ length: points }, (_, index) => {
    const t = index / (points - 1)
    // An eased climb with a dip in the middle, and some noise on top.
    const base = from + (to - from) * (t * t * (3 - 2 * t))
    const dip = Math.sin(t * Math.PI * 2.2) * (to - from) * 0.08
    const noise = index === 0 || index === points - 1 ? 0 : (random() - 0.5) * (to - from) * 0.16
    return Math.round(base - dip + noise)
  })
}
