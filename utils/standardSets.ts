/**
 * Every set that was ever Standard legal: the "Core sets" and "Expansion sets"
 * tables of https://en.wikipedia.org/wiki/List_of_Magic:_The_Gathering_sets
 * (as of December 2026). Codes are Scryfall's, lower case.
 *
 * With the shop setting `standardSetsOnly` on, Loosters, drafts and the
 * starting set must come from one of these sets. The year's releases without
 * a code yet are in UPCOMING_SETS: /rules/sets lists them, but they are not
 * allowed until they move here with their code.
 *
 * Left out on purpose: March of the Machine: The Aftermath (mat), which was
 * Standard legal but sold no draft boosters.
 */
export interface StandardSet {
  code: string
  name: string
  /** Release date, YYYY-MM-DD (day or month 01 where the source gives none). */
  released: string
}

export const CORE_SETS: StandardSet[] = [
  { code: 'lea', name: 'Limited Edition Alpha', released: '1993-08-05' },
  { code: 'leb', name: 'Limited Edition Beta', released: '1993-10-04' },
  { code: '2ed', name: 'Unlimited Edition', released: '1993-12-01' },
  { code: '3ed', name: 'Revised Edition', released: '1994-04-11' },
  { code: '4ed', name: 'Fourth Edition', released: '1995-04-01' },
  { code: '5ed', name: 'Fifth Edition', released: '1997-03-24' },
  { code: '6ed', name: 'Classic Sixth Edition', released: '1999-04-28' },
  { code: '7ed', name: 'Seventh Edition', released: '2001-04-11' },
  { code: '8ed', name: 'Eighth Edition', released: '2003-07-28' },
  { code: '9ed', name: 'Ninth Edition', released: '2005-07-29' },
  { code: '10e', name: 'Tenth Edition', released: '2007-07-13' },
  { code: 'm10', name: 'Magic 2010', released: '2009-07-17' },
  { code: 'm11', name: 'Magic 2011', released: '2010-07-16' },
  { code: 'm12', name: 'Magic 2012', released: '2011-07-15' },
  { code: 'm13', name: 'Magic 2013', released: '2012-07-13' },
  { code: 'm14', name: 'Magic 2014', released: '2013-07-19' },
  { code: 'm15', name: 'Magic 2015', released: '2014-07-18' },
  { code: 'ori', name: 'Magic Origins', released: '2015-07-17' },
  { code: 'm19', name: 'Core Set 2019', released: '2018-07-13' },
  { code: 'm20', name: 'Core Set 2020', released: '2019-07-12' },
  { code: 'm21', name: 'Core Set 2021', released: '2020-07-03' },
  { code: 'fdn', name: 'Magic: The Gathering Foundations', released: '2024-11-15' },
]

export const EXPANSION_SETS: StandardSet[] = [
  { code: 'arn', name: 'Arabian Nights', released: '1993-12-01' },
  { code: 'atq', name: 'Antiquities', released: '1994-03-01' },
  { code: 'leg', name: 'Legends', released: '1994-06-01' },
  { code: 'drk', name: 'The Dark', released: '1994-08-01' },
  { code: 'fem', name: 'Fallen Empires', released: '1994-11-01' },
  { code: 'ice', name: 'Ice Age', released: '1995-06-01' },
  { code: 'hml', name: 'Homelands', released: '1995-10-01' },
  { code: 'all', name: 'Alliances', released: '1996-06-10' },
  { code: 'mir', name: 'Mirage', released: '1996-10-07' },
  { code: 'vis', name: 'Visions', released: '1997-02-03' },
  { code: 'wth', name: 'Weatherlight', released: '1997-06-09' },
  { code: 'tmp', name: 'Tempest', released: '1997-10-13' },
  { code: 'sth', name: 'Stronghold', released: '1998-03-02' },
  { code: 'exo', name: 'Exodus', released: '1998-06-15' },
  { code: 'usg', name: "Urza's Saga", released: '1998-10-12' },
  { code: 'ulg', name: "Urza's Legacy", released: '1999-02-15' },
  { code: 'uds', name: "Urza's Destiny", released: '1999-06-07' },
  { code: 'mmq', name: 'Mercadian Masques', released: '1999-10-04' },
  { code: 'nem', name: 'Nemesis', released: '2000-02-14' },
  { code: 'pcy', name: 'Prophecy', released: '2000-06-05' },
  { code: 'inv', name: 'Invasion', released: '2000-10-02' },
  { code: 'pls', name: 'Planeshift', released: '2001-02-05' },
  { code: 'apc', name: 'Apocalypse', released: '2001-06-04' },
  { code: 'ody', name: 'Odyssey', released: '2001-10-01' },
  { code: 'tor', name: 'Torment', released: '2002-02-04' },
  { code: 'jud', name: 'Judgment', released: '2002-05-27' },
  { code: 'ons', name: 'Onslaught', released: '2002-10-07' },
  { code: 'lgn', name: 'Legions', released: '2003-02-03' },
  { code: 'scg', name: 'Scourge', released: '2003-05-26' },
  { code: 'mrd', name: 'Mirrodin', released: '2003-10-02' },
  { code: 'dst', name: 'Darksteel', released: '2004-02-06' },
  { code: '5dn', name: 'Fifth Dawn', released: '2004-06-04' },
  { code: 'chk', name: 'Champions of Kamigawa', released: '2004-10-01' },
  { code: 'bok', name: 'Betrayers of Kamigawa', released: '2005-02-04' },
  { code: 'sok', name: 'Saviors of Kamigawa', released: '2005-06-03' },
  { code: 'rav', name: 'Ravnica: City of Guilds', released: '2005-10-07' },
  { code: 'gpt', name: 'Guildpact', released: '2006-02-03' },
  { code: 'dis', name: 'Dissension', released: '2006-05-05' },
  { code: 'csp', name: 'Coldsnap', released: '2006-07-21' },
  { code: 'tsp', name: 'Time Spiral', released: '2006-10-06' },
  { code: 'tsb', name: 'Time Spiral Timeshifted', released: '2006-10-06' },
  { code: 'plc', name: 'Planar Chaos', released: '2007-02-02' },
  { code: 'fut', name: 'Future Sight', released: '2007-05-04' },
  { code: 'lrw', name: 'Lorwyn', released: '2007-10-12' },
  { code: 'mor', name: 'Morningtide', released: '2008-02-01' },
  { code: 'shm', name: 'Shadowmoor', released: '2008-05-02' },
  { code: 'eve', name: 'Eventide', released: '2008-07-25' },
  { code: 'ala', name: 'Shards of Alara', released: '2008-10-03' },
  { code: 'con', name: 'Conflux', released: '2009-02-06' },
  { code: 'arb', name: 'Alara Reborn', released: '2009-04-30' },
  { code: 'zen', name: 'Zendikar', released: '2009-10-02' },
  { code: 'wwk', name: 'Worldwake', released: '2010-02-05' },
  { code: 'roe', name: 'Rise of the Eldrazi', released: '2010-04-23' },
  { code: 'som', name: 'Scars of Mirrodin', released: '2010-10-01' },
  { code: 'mbs', name: 'Mirrodin Besieged', released: '2011-02-04' },
  { code: 'nph', name: 'New Phyrexia', released: '2011-05-13' },
  { code: 'isd', name: 'Innistrad', released: '2011-09-30' },
  { code: 'dka', name: 'Dark Ascension', released: '2012-02-03' },
  { code: 'avr', name: 'Avacyn Restored', released: '2012-05-04' },
  { code: 'rtr', name: 'Return to Ravnica', released: '2012-10-05' },
  { code: 'gtc', name: 'Gatecrash', released: '2013-02-01' },
  { code: 'dgm', name: "Dragon's Maze", released: '2013-05-03' },
  { code: 'ths', name: 'Theros', released: '2013-09-27' },
  { code: 'bng', name: 'Born of the Gods', released: '2014-02-07' },
  { code: 'jou', name: 'Journey into Nyx', released: '2014-05-02' },
  { code: 'ktk', name: 'Khans of Tarkir', released: '2014-09-26' },
  { code: 'frf', name: 'Fate Reforged', released: '2015-01-23' },
  { code: 'dtk', name: 'Dragons of Tarkir', released: '2015-03-27' },
  { code: 'bfz', name: 'Battle for Zendikar', released: '2015-10-02' },
  { code: 'ogw', name: 'Oath of the Gatewatch', released: '2016-01-22' },
  { code: 'soi', name: 'Shadows over Innistrad', released: '2016-04-08' },
  { code: 'emn', name: 'Eldritch Moon', released: '2016-07-22' },
  { code: 'kld', name: 'Kaladesh', released: '2016-09-30' },
  { code: 'aer', name: 'Aether Revolt', released: '2017-01-20' },
  { code: 'akh', name: 'Amonkhet', released: '2017-04-28' },
  { code: 'hou', name: 'Hour of Devastation', released: '2017-07-14' },
  { code: 'xln', name: 'Ixalan', released: '2017-09-29' },
  { code: 'rix', name: 'Rivals of Ixalan', released: '2018-01-19' },
  { code: 'dom', name: 'Dominaria', released: '2018-04-27' },
  { code: 'grn', name: 'Guilds of Ravnica', released: '2018-10-05' },
  { code: 'rna', name: 'Ravnica Allegiance', released: '2019-01-25' },
  { code: 'war', name: 'War of the Spark', released: '2019-05-03' },
  { code: 'eld', name: 'Throne of Eldraine', released: '2019-10-04' },
  { code: 'thb', name: 'Theros Beyond Death', released: '2020-01-24' },
  { code: 'iko', name: 'Ikoria: Lair of Behemoths', released: '2020-05-15' },
  { code: 'znr', name: 'Zendikar Rising', released: '2020-09-25' },
  { code: 'khm', name: 'Kaldheim', released: '2021-02-05' },
  { code: 'stx', name: 'Strixhaven: School of Mages', released: '2021-04-23' },
  { code: 'afr', name: 'Adventures in the Forgotten Realms', released: '2021-07-23' },
  { code: 'mid', name: 'Innistrad: Midnight Hunt', released: '2021-09-24' },
  { code: 'vow', name: 'Innistrad: Crimson Vow', released: '2021-11-19' },
  { code: 'neo', name: 'Kamigawa: Neon Dynasty', released: '2022-02-18' },
  { code: 'snc', name: 'Streets of New Capenna', released: '2022-04-29' },
  { code: 'dmu', name: 'Dominaria United', released: '2022-09-09' },
  { code: 'bro', name: "The Brothers' War", released: '2022-11-18' },
  { code: 'one', name: 'Phyrexia: All Will Be One', released: '2023-02-10' },
  { code: 'mom', name: 'March of the Machine', released: '2023-04-21' },
  { code: 'woe', name: 'Wilds of Eldraine', released: '2023-09-08' },
  { code: 'lci', name: 'The Lost Caverns of Ixalan', released: '2023-11-17' },
  { code: 'mkm', name: 'Murders at Karlov Manor', released: '2024-02-09' },
  { code: 'otj', name: 'Outlaws of Thunder Junction', released: '2024-04-19' },
  { code: 'blb', name: 'Bloomburrow', released: '2024-08-02' },
  { code: 'dsk', name: 'Duskmourn: House of Horror', released: '2024-09-27' },
  { code: 'dft', name: 'Aetherdrift', released: '2025-02-14' },
  { code: 'tdm', name: 'Tarkir: Dragonstorm', released: '2025-04-11' },
  { code: 'fin', name: 'Final Fantasy', released: '2025-06-13' },
  { code: 'eoe', name: 'Edge of Eternities', released: '2025-08-01' },
  { code: 'spm', name: "Marvel's Spider-Man", released: '2025-09-26' },
  { code: 'tla', name: 'Avatar: The Last Airbender', released: '2025-11-21' },
  { code: 'ecl', name: 'Lorwyn Eclipsed', released: '2026-01-23' },
  { code: 'tmt', name: 'Teenage Mutant Ninja Turtles', released: '2026-03-06' },
  { code: 'sos', name: 'Secrets of Strixhaven', released: '2026-04-24' },
  { code: 'msh', name: 'Marvel Super Heroes', released: '2026-06-26' },
  { code: 'hob', name: 'The Hobbit', released: '2026-08-14' },
  { code: 'fra', name: 'Reality Fracture', released: '2026-10-02' },
  { code: 'trk', name: 'Star Trek', released: '2026-11-13' },
  { code: 'nau', name: 'Nauctis: The Sunken Realm', released: '2027-02-05' },
  { code: 'mdd', name: 'Marvel: Darkhold Destiny', released: '2027-04-09' },
]

/** A release of the league year whose set code is not known yet. */
export interface UpcomingSet {
  name: string
  /** YYYY-MM-DD; with `monthOnly` only the month is known (day 01). */
  released: string
  monthOnly?: boolean
}

/**
 * The rest of 2027, as of December 2026: named but without a code, or not
 * announced at all. Move a set to EXPANSION_SETS once Scryfall has its code.
 */
export const UPCOMING_SETS: UpcomingSet[] = [
  { name: 'Kamigawa: Titanbreach', released: '2027-06-04' },
  { name: 'Universes Beyond (unannounced)', released: '2027-08-01', monthOnly: true },
  { name: 'Zhalfir', released: '2027-10-01' },
  { name: 'Universes Beyond (unannounced)', released: '2027-11-01', monthOnly: true },
]

/** Newest first, for pickers. */
export const STANDARD_SETS: StandardSet[] = [...CORE_SETS, ...EXPANSION_SETS]
  .sort((left, right) => right.released.localeCompare(left.released))

const STANDARD_SET_CODES = new Set(STANDARD_SETS.map((set) => set.code))

export function isStandardSet(code: string | null | undefined) {
  return STANDARD_SET_CODES.has((code ?? '').trim().toLowerCase())
}

/** The set's page on Scryfall, with all its cards. */
export function scryfallSetUrl(code: string) {
  return `https://scryfall.com/sets/${code}`
}

/** The set's symbol, an SVG from Scryfall. The Timeshifted sheet has none of its own: it shows Time Spiral's. */
export function setSymbolUrl(code: string) {
  return `https://svgs.scryfall.io/sets/${code === 'tsb' ? 'tsp' : code}.svg`
}

export function standardSetName(code: string | null | undefined) {
  const key = (code ?? '').trim().toLowerCase()
  return STANDARD_SETS.find((set) => set.code === key)?.name ?? ''
}
