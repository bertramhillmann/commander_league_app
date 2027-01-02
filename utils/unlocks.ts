/**
 * Unlocks: player icons found through hidden mechanics. Each one exists once in the league:
 * the first player to find it owns it, and nobody else can get it any more
 * (server/models/Unlock: one document per unlock, `ownerKey` set once).
 *
 * A player shows an icon they own instead of their portrait (Player.playerIcon, chosen on
 * /account). Pictures live in assets/img/player_icons/<file> (composables/usePlayerIcons).
 * Unlocking always sends the player an `unlock.gained` missive (server/utils/unlocks grantUnlock).
 *
 * To add one: see .claude/skills/unlocks/SKILL.md.
 */

export type UnlockId = 'rhystic' | 'sniper' | 'gimli' | 'vegeta' | 'fuuu' | 'krabs' | 'bond' | 'trek_2' | 'data' | 'time' | 'brute' | 'ash' | 'mirror' | 'gollum' | 'forrest' | 'bugsbunny' | 'robinhood' | 'homer' | 'thisisfine' | 'gandalf' | 'spongebob' | 'rick' | 'shrek' | 'keanu' | 'rick_2' | 'jace' | 'liliana' | 'chandra' | 'nissa' | 'clippy' | 'gideon' | 'ajani' | 'teferi' | 'nicol' | 'emrakul' | 'garruk' | 'edgar' | 'sorin' | 'karn' | 'aminatou' | 'atraxa' | 'fortytwo' | 'elesh' | 'krenko' | 'squee' | 'sidisi' | 'gisa' | 'bria' | 'ygra' | 'sparkles' | 'pony' | 'jeff' | 'fullmoon' | 'gitrog' | 'colossal' | 'leo' | 'travolta' | 'chrome' | 'hackerman' | 'nedry' | 'glados' | 'sauron' | 'jackson' | 'leo_2' | 'el' | 'laura' | 'mellon' | 'diablo' | 'beetlejuice' | 'grievous' | 'starshiptroopers' | 'arbiter' | 'hearthstone' | 'batman' | 'offer' | 'wilson' | 'gremlin' | 'stillhere' | 'gangban' | 'fblthp' | 'thanos' | 'dovin' | 'urza' | 'sheoldred' | 'wanderer' | 'ragavan' | 'norin' | 'pennywise' | 'hans' | 'cat' | 'tom' | 'trek_1' | 'demonic' | 'demonic_2' | 'gavin' | 'vampiric' | 'leeroy' | 'sylvanas' | 'wrynn' | 'greed' | 'ring' | 'money' | 'peon' | 'ragnaros' | 'sparta' | 'tamiyo' | 'frodo' | 'lotus' | 'sisay' | 'spiderman' | 'mother' | 'geralt' | 'masterpiece' | 'illidan' | 'navi' | 'tinybones' | 'smaug' | 'gray' | 'richard' | 'yugi' | 'samara' | 'herobrine' | 'khajiit' | 'samwise' | 'nazgul' | 'cowking' | 'mimic' | 'zobel' | 'maritlage' | 'ditto' | 'king' | 'backrooms' | 'deadpool' | 'solring' | 'manacrypt' | 'elves' | 'hornet' | 'mancer' | 'taty' | 'sadrobot' | 'thassa' | 'wanderer_2' | 'urdragon' | 'bloodartist' | 'counterspell' | 'witness' | 'darkritual' | 'skullclamp' | 'kitten' | 'godo' | 'sphinx' | 'crater' | 'joff' | 'sliver' | 'ouphe' | 'phage' | 'maniac' | 'maze' | 'balrog' | 'theoden' | 'nothing' | 'break' | 'denethor' | 'saruman' | 'begins' | 'draw' | 'fuchur' | 'sylvanas_2' | 'wololo' | 'mary' | 'tergrid' | 'shenlong' | 'kenny' | 'panda' | 'patrick' | 'napoleon' | 'goose' | 'dummy' | 'saitama' | 'oko' | 'kiora' | 'zarek' | 'gonti' | 'dnd' | 'schmendrick' | 'redbull' | 'narset' | 'olivia' | 'skitter'
  | 'broken' | 'shelob' | 'kitten_2' | 'arahbo' | 'spotted' | 'ugin' | 'ashiok' | 'tibalt' | 'yargle' | 'vorinclex' | 'serra' | 'muldrotha'
  | 'clevergirl' | 'goku' | 'indy' | 'anakin' | 'bean'
  | 'davinci' | 'konami' | 'missingno' | 'walle' | 'riddles'
  | 'lava' | 'joker' | 'opposition' | 'idiot' | 'stanley' | 'squidward' | 'dracula' | 'kozilek' | 'babadook' | 'quiet'

export interface UnlockDefinition {
  id: UnlockId
  /** What the icon is called in the picker on /account. */
  label: string
  /** File name in assets/img/player_icons. */
  file: string
  /** How it is found, for everyone (the Alt hover card on an icon, components/UI/UnlockLore). One sentence starting "First to …". */
  how: string
  /** The missive the finder gets. Players stay unaware of the mechanic until then. */
  missive: { title: string, message: string }
  /** A number held free for an unlock to come (see PLACEHOLDER below): nobody can find it, nothing counts or shows it. */
  placeholder?: true
}

/** A number held free for an unlock to come: an entry nobody can find (`placeholder`), left out of every count and list. */
const PLACEHOLDER = (id: UnlockId): UnlockDefinition => ({ id, label: '', file: '', how: '', missive: { title: '', message: '' }, placeholder: true })

export const UNLOCKS: Record<UnlockId, UnlockDefinition> = {
  // DO YOU PAY THE ONE: received exactly 1 L-Point in a completed trade (server/utils/tradeUnlocks).
  // First in the list on purpose: the user gave it number 1 (Tom moved to the end).
  rhystic: {
    id: 'rhystic',
    label: 'DO YOU PAY THE ONE',
    file: 'rhystic.webp',
    how: 'First to receive exactly one L-Point in a trade.',
    missive: {
      title: 'Unlocked: DO YOU PAY THE ONE',
      message: 'Someone paid the one, and you took it: exactly one L-Point in a trade. Nobody collected that tax before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // Sniper (server/utils/sniper): the first commander to deal 21 commander damage to one player
  // in a single burst (changes no more than 5 s apart) at the Commander table.
  sniper: {
    id: 'sniper',
    label: 'Sniper',
    file: 'sniper.webp',
    how: 'First to deal 21 commander damage with one commander in a single burst at the Commander table.',
    missive: {
      title: 'Unlocked: Sniper',
      message: 'One shot, one kill: your commander dealt 21 commander damage in one go. Nobody did it before you, so the Sniper icon is yours alone. Choose it on your account page.',
    },
  },
  // That still counts as one (server/utils/gameUnlocks): the first player to win a four-player game
  // having eliminated all three others themselves (paper or Commander table).
  gimli: {
    id: 'gimli',
    label: 'That still counts as one',
    file: 'gimli.webp',
    how: 'First to win a four-player game after eliminating all three opponents themselves.',
    missive: {
      title: 'Unlocked: That still counts as one',
      message: 'Three opponents, three kills, one winner: you took out the whole table yourself. Nobody did it before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // OVER 2000 (server/utils/gameUnlocks): the first player whose (not provisional) player rating
  // shows over 2000 in the standings.
  vegeta: {
    id: 'vegeta',
    label: 'OVER 2000',
    file: 'vegeta.webp',
    how: 'First to reach a player rating over 2000.',
    missive: {
      title: 'Unlocked: OVER 2000',
      message: 'Your player rating is over 2000! Nobody got there before you, so the OVER 2000 icon is yours alone. Choose it on your account page.',
    },
  },
  // FUCK YOU ALL (server/utils/gameUnlocks): the first player to finish last in five league games in a row.
  fuuu: {
    id: 'fuuu',
    label: 'FUCK YOU ALL',
    file: 'fuuu.webp',
    how: 'First to finish last in five league games in a row.',
    missive: {
      title: 'Unlocked: FUCK YOU ALL',
      message: 'Last place, five games in a row. Nobody suffered like this before you, so the FUCK YOU ALL icon is yours alone. Wear it with pride: choose it on your account page.',
    },
  },
  // Mr. Krabs (server/utils/krabs): the first player to hold 3000 unspent L-Points.
  krabs: {
    id: 'krabs',
    label: 'Mr. Krabs',
    file: 'krabs.webp',
    how: 'First to sit on 3000 unspent L-Points.',
    missive: {
      title: 'Unlocked: Mr. Krabs',
      message: '3000 L-Points and not a single one spent. Nobody hoarded like this before you, so the Mr. Krabs icon is yours alone. Choose it on your account page.',
    },
  },
  // 007: seven league games in a row without a win and without eliminating anyone (game rule in
  // server/utils/gameUnlocks). Number 7 on purpose: the user swapped it with To Boldly Go.
  bond: {
    id: 'bond',
    label: '007',
    file: 'bond.webp',
    how: 'First to play seven games in a row without winning and without eliminating anyone.',
    missive: {
      title: 'Unlocked: 007',
      message: 'Seven games in a row, no win, not a single elimination. Licensed to kill, and never used it. Nobody kept their cover that well before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // Engage! (server/utils/trek noteTableCards): the first player to put one of their Star Trek
  // (TRK) cards onto the battlefield at the Commander table.
  trek_2: {
    id: 'trek_2',
    label: 'Engage!',
    file: 'trek_2.webp',
    how: 'First to get one of their own Star Trek cards (no tokens) onto the battlefield at the Commander table.',
    missive: {
      title: 'Unlocked: Engage!',
      message: 'The first Star Trek card ever to hit the battlefield at the Commander table was yours. This icon is yours alone. Choose it on your account page.',
    },
  },
  // Data (server/utils/dataUnlock, components/statistics/TableStatCards): the first player to
  // hover or click one of the "At the Table" cards on /statistics once they are shown.
  data: {
    id: 'data',
    label: 'Data',
    file: 'data.webp',
    how: 'First to hover, tap or focus one of the "At the Table" cards on the statistics page once they show up.',
    missive: {
      title: 'Unlocked: Data',
      message: 'Fascinating. You were the first to study the statistics from the Commander table. The Data icon is yours alone. Choose it on your account page.',
    },
  },
  // FOLLOW THE WHITE RABBIT (server/utils/gameUnlocks): the first player with 33 hours of play
  // time in recorded Commander table games.
  time: {
    id: 'time',
    label: 'FOLLOW THE WHITE RABBIT',
    file: 'time.webp',
    how: 'First to play 33 hours at the Commander table over the league\'s recorded games.',
    missive: {
      title: 'Unlocked: FOLLOW THE WHITE RABBIT',
      message: '33 hours at the Commander table. Nobody went this deep down the rabbit hole before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // Et tu, Brute? (server/utils/brute): the first player to take 21 commander damage from their
  // own commander at the Commander table.
  brute: {
    id: 'brute',
    label: 'Et tu, Brute?',
    file: 'brute.webp',
    how: 'First to deal 21 commander damage to themselves with their own commander at the Commander table.',
    missive: {
      title: 'Unlocked: Et tu, Brute?',
      message: 'Your own commander dealt you 21 commander damage. Betrayed like no player before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // Gotta catch 'em all (server/utils/gameUnlocks): the first player to have won with ten different
  // commanders.
  ash: {
    id: 'ash',
    label: 'Gotta catch \'em all',
    file: 'ash.webp',
    how: 'First to win a game alone with a commander that had never won for them before, the tenth different one to win.',
    missive: {
      title: 'Unlocked: Gotta catch \'em all',
      message: 'Ten different commanders, and every one of them has won a game for you. Nobody caught them all before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // MIRROR (server/utils/gameUnlocks): the first player to win a game in which another player played
  // the same commander.
  mirror: {
    id: 'mirror',
    label: 'MIRROR',
    file: 'mirror.webp',
    how: 'First to win a game alone against another player who played the same commander.',
    missive: {
      title: 'Unlocked: MIRROR',
      message: 'Someone at the table played your commander, and you beat them with it. Nobody won a mirror match before you, so the MIRROR icon is yours alone. Choose it on your account page.',
    },
  },
  // MY PRECIOUS (server/utils/gameUnlocks): the first player to play 17 league games in a row with
  // the same commander.
  gollum: {
    id: 'gollum',
    label: 'MY PRECIOUS',
    file: 'gollum.webp',
    how: 'First to play 17 league games in a row with the same commander.',
    missive: {
      title: 'Unlocked: MY PRECIOUS',
      message: 'Seventeen games in a row with the same commander. Nobody clung to theirs like this before you, so the MY PRECIOUS icon is yours alone. Choose it on your account page.',
    },
  },
  // RUN FORREST RUN (server/utils/forrest): the first player to take 10 turns in a row at the
  // Commander table, none longer than 30 seconds.
  forrest: {
    id: 'forrest',
    label: 'RUN FORREST RUN',
    file: 'forrest.webp',
    how: 'First to take 10 turns in a row at the Commander table, each lasting 30 seconds or less.',
    missive: {
      title: 'Unlocked: RUN FORREST RUN',
      message: 'Ten turns in a row, none longer than 30 seconds. Nobody ran through their turns like this before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // OUR cards (server/utils/tradeUnlocks): the first player to have received cards in trades
  // from 7 different players.
  bugsbunny: {
    id: 'bugsbunny',
    label: 'OUR cards',
    file: 'bugsbunny.webp',
    how: 'First to receive cards in completed league trades from 7 different players.',
    missive: {
      title: 'Unlocked: OUR cards',
      message: 'Seven different players have handed you cards in trades. Nobody collected from this many before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // GIVE THE POOR (server/utils/tradeUnlocks): the first player to have given L-Points in
  // trades to 7 different players.
  robinhood: {
    id: 'robinhood',
    label: 'GIVE THE POOR',
    file: 'robinhood.webp',
    how: 'First to give L-Points in completed league trades to 7 different players.',
    missive: {
      title: 'Unlocked: GIVE THE POOR',
      message: 'You have given L-Points to seven different players in trades. Nobody shared like this before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // Homer (server/utils/gameUnlocks): the first player to win a game at the Commander table without
  // their commander ever being on the battlefield.
  homer: {
    id: 'homer',
    label: 'Homer',
    file: 'homer.webp',
    how: 'First to win a Commander table game alone without their commander ever touching the battlefield.',
    missive: {
      title: 'Unlocked: Homer',
      message: 'You won a game without your commander ever touching the battlefield. Nobody pulled that off before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // THIS IS FINE (server/utils/gameUnlocks): the first player to win a Commander table game after
  // being down to 1 life.
  thisisfine: {
    id: 'thisisfine',
    label: 'THIS IS FINE',
    file: 'thisisfine.webp',
    how: 'First to win a Commander table game alone after having been down to 1 life or less.',
    missive: {
      title: 'Unlocked: THIS IS FINE',
      message: 'Down to 1 life, and you still won the game. Nobody came back from the brink like this before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // A WIZARD IS NEVER LATE (server/utils/gameUnlocks): the first player to win a Commander table game
  // whose commander first came onto the battlefield in their 11th turn or later.
  gandalf: {
    id: 'gandalf',
    label: 'A WIZARD IS NEVER LATE',
    file: 'gandalf.webp',
    how: 'First to win a Commander table game alone with their commander first reaching the battlefield in their 11th turn or later.',
    missive: {
      title: 'Unlocked: A WIZARD IS NEVER LATE',
      message: 'Your commander arrived in your 11th turn or later, precisely when you meant it to, and you won the game. Nobody timed it like this before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // DEFY REALITY (server/utils/boardUnlocks): the first player to have 17 token creatures on their
  // battlefield and no real creature, in a running table game.
  spongebob: {
    id: 'spongebob',
    label: 'DEFY REALITY',
    file: 'spongebob.webp',
    how: 'First to control 17 or more token creatures and no real creature on their battlefield at once.',
    missive: {
      title: 'Unlocked: DEFY REALITY',
      message: 'Seventeen token creatures on your battlefield, and not a single real one. Nobody built an army of imagination like this before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // NEVER GONNA GIVE YOU UP (server/utils/rick): the first player to pay 8 commander tax for one
  // cast and get the commander onto the battlefield.
  rick: {
    id: 'rick',
    label: 'NEVER GONNA GIVE YOU UP',
    file: 'rick.webp',
    how: 'First to cast their commander from the command zone with 4 casts on it (8 tax) and get it onto the battlefield.',
    missive: {
      title: 'Unlocked: NEVER GONNA GIVE YOU UP',
      message: 'You paid 8 commander tax and brought your commander back once more. Nobody stuck with their commander like this before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // GET OUT OF MY SWAMP (server/utils/boardUnlocks): the first player to have 10 basic Swamps on their
  // battlefield, in a running table game.
  shrek: {
    id: 'shrek',
    label: 'GET OUT OF MY SWAMP',
    file: 'shrek.webp',
    how: 'First to have 10 basic Swamps on their battlefield (Snow-Covered count; tokens and face-down cards don\'t).',
    missive: {
      title: 'Unlocked: GET OUT OF MY SWAMP',
      message: 'Ten basic Swamps on your battlefield. Nobody had a swamp this big before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // YOU'RE BREATHTAKING (server/utils/boardUnlocks): the first player with exactly 69 life,
  // 7 cards in hand and 42 in their library at once, during a table game.
  keanu: {
    id: 'keanu',
    label: 'YOU\'RE BREATHTAKING',
    file: 'keanu.webp',
    how: 'First to have exactly 69 life, 7 cards in hand and 42 cards in the library at the same time.',
    missive: {
      title: 'Unlocked: YOU\'RE BREATHTAKING',
      message: '69 life, 7 cards in hand, 42 in your library, all at once. Nobody lined that up before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // WUBBA LUBBA DUB DUB (server/utils/boardUnlocks): the first player with 21 artifacts on their
  // battlefield, tokens included, during a table game.
  rick_2: {
    id: 'rick_2',
    label: 'WUBBA LUBBA DUB DUB',
    file: 'rick_2.webp',
    how: 'First to have 21 artifacts on their battlefield at once, tokens included.',
    missive: {
      title: 'Unlocked: WUBBA LUBBA DUB DUB',
      message: 'Twenty-one artifacts on your battlefield. Nobody built a garage like this before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // JACE BELEREN (server/utils/gameUnlocks): the first player to draw 42 cards from their library
  // in one table game (opening hands and mulligans do not count).
  jace: {
    id: 'jace',
    label: 'JACE BELEREN',
    file: 'jace.webp',
    how: 'First to draw 42 cards in one Commander table game (opening hands and mulligans don\'t count).',
    missive: {
      title: 'Unlocked: JACE BELEREN',
      message: 'You drew 42 cards in a single game. Nobody read this much before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // LILIANA VESS (server/utils/liliana): the first player to move 13 creatures from their own
  // graveyard straight onto the battlefield in one table game.
  liliana: {
    id: 'liliana',
    label: 'LILIANA VESS',
    file: 'liliana.webp',
    how: 'First to move 13 creature cards from their own graveyard straight onto the battlefield in one game.',
    missive: {
      title: 'Unlocked: LILIANA VESS',
      message: 'Thirteen creatures back from your graveyard in a single game. Nobody raised the dead like this before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // CHANDRA NALAAR (server/utils/chandra): the first player to play 9 red instants or sorceries
  // (cast from hand, then into the graveyard) in one table game.
  chandra: {
    id: 'chandra',
    label: 'CHANDRA NALAAR',
    file: 'chandra.webp',
    how: 'First to play 9 red instants or sorceries from hand into the graveyard in one game.',
    missive: {
      title: 'Unlocked: CHANDRA NALAAR',
      message: 'Nine red instants and sorceries in a single game. Nobody set the table on fire like this before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // NISSA REVANE (server/utils/gameUnlocks): the first player to have tapped 111 lands over the
  // league's table games.
  nissa: {
    id: 'nissa',
    label: 'NISSA REVANE',
    file: 'nissa.webp',
    how: 'First to tap 111 lands over the league\'s Commander table games.',
    missive: {
      title: 'Unlocked: NISSA REVANE',
      message: 'You have tapped 111 lands at the table. Nobody drew this much from the land before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // LOOKS LIKE YOU NEED HELP (composables/unlocks/useClippy, server/api/unlocks/clippy.post.ts): the first
  // player to sit idle for 15 seconds in the deck builder over a deck of 66 to 93 cards. Its
  // missive shows Clippy with a speech bubble (components/UI/Notifications).
  clippy: {
    id: 'clippy',
    label: 'LOOKS LIKE YOU NEED HELP',
    file: 'clippy.webp',
    how: 'First to sit idle for 15 seconds in the deck builder with a deck of 66 to 93 cards.',
    missive: {
      title: 'It looks like you\'re building a deck!',
      message: 'Would you like help? Clippy is yours now, and nobody else can ever have him. Choose him as your player icon on your account page.',
    },
  },
  // GIDEON JURA (server/utils/gameUnlocks): the first player to win a table game after losing more
  // than 60 life over it.
  gideon: {
    id: 'gideon',
    label: 'GIDEON JURA',
    file: 'gideon.webp',
    how: 'First to win a Commander table game alone after losing more than 60 life in it.',
    missive: {
      title: 'Unlocked: GIDEON JURA',
      message: 'You lost more than 60 life in a game, and won it anyway. Nobody took this much and kept standing before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // AJANI GOLDMANE (server/utils/gameUnlocks): the first player to gain more than 100 life in one
  // table game.
  ajani: {
    id: 'ajani',
    label: 'AJANI GOLDMANE',
    file: 'ajani.webp',
    how: 'First to gain more than 100 life in one Commander table game, won or not.',
    missive: {
      title: 'Unlocked: AJANI GOLDMANE',
      message: 'More than 100 life gained in a single game. Nobody was this full of life before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // BEND TIME (server/utils/gameUnlocks): the first player whose turns took more than half of a
  // table game's time.
  teferi: {
    id: 'teferi',
    label: 'BEND TIME',
    file: 'teferi.webp',
    how: 'First to take more than half of all players\' turn time in one Commander table game.',
    missive: {
      title: 'Unlocked: BEND TIME',
      message: 'Your turns took more than half of the whole game. Nobody bent time like this before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // NICOL BOLAS (server/utils/gameUnlocks): the first player to win three games in a row, each with
  // a different commander.
  nicol: {
    id: 'nicol',
    label: 'NICOL BOLAS',
    file: 'nicol.webp',
    how: 'First to win their last three league games alone, each with a different commander.',
    missive: {
      title: 'Unlocked: NICOL BOLAS',
      message: 'Three wins in a row, with three different commanders. Nobody ruled the table like this before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // IMPRISONED IN THE MOON (server/utils/boardUnlocks): the first player to put the card Imprisoned
  // in the Moon onto the battlefield in a table game.
  emrakul: {
    id: 'emrakul',
    label: 'IMPRISONED IN THE MOON',
    file: 'emrakul.webp',
    how: 'First to put their own Imprisoned in the Moon onto the battlefield at the Commander table.',
    missive: {
      title: 'Unlocked: IMPRISONED IN THE MOON',
      message: 'You locked something away in the moon. Nobody did it before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // APEX PREDATOR (server/utils/gameUnlocks): the first player whose commander has dealt 77 commander
  // damage over the league's table games.
  garruk: {
    id: 'garruk',
    label: 'APEX PREDATOR',
    file: 'garruk.webp',
    how: 'First whose commander dealt 77 commander damage in total over the league\'s Commander table games.',
    missive: {
      title: 'Unlocked: APEX PREDATOR',
      message: 'Your commander has dealt 77 commander damage over your games. Nobody hunted like this before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // EDGAR MARKOV THE FIRST VAMPIRE (server/utils/boardUnlocks): the first player to put a Vampire
  // commander onto the battlefield in a table game.
  edgar: {
    id: 'edgar',
    label: 'EDGAR MARKOV THE FIRST VAMPIRE',
    file: 'edgar.webp',
    how: 'First to get one of their own commanders onto the battlefield as a Vampire creature.',
    missive: {
      title: 'Unlocked: EDGAR MARKOV THE FIRST VAMPIRE',
      message: 'Your Vampire commander rose onto the battlefield, the first of its kind in the league. This icon is yours alone. Choose it on your account page.',
    },
  },
  // SORIN MARKOV (server/utils/liliana): the first player to bring a commander from the graveyard
  // straight back onto the battlefield in a table game.
  sorin: {
    id: 'sorin',
    label: 'SORIN MARKOV',
    file: 'sorin.webp',
    how: 'First to move a commander straight from the graveyard onto the battlefield at the Commander table.',
    missive: {
      title: 'Unlocked: SORIN MARKOV',
      message: 'You brought a commander back from the graveyard onto the battlefield. Nobody raised one before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // KARN (server/utils/karn): the first player to put their own commander into exile themselves in a
  // table game.
  karn: {
    id: 'karn',
    label: 'KARN',
    file: 'karn.webp',
    how: 'First to exile their own commander themselves at the Commander table.',
    missive: {
      title: 'Unlocked: KARN',
      message: 'You sent your own commander into exile, on purpose. Nobody walked away like this before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // THE FATE SHIFTER (server/utils/aminatou): the first player to have had 21 different cards in
  // their scry zone over one table game.
  aminatou: {
    id: 'aminatou',
    label: 'THE FATE SHIFTER',
    file: 'aminatou.webp',
    how: 'First to have 21 different cards of theirs in their scry zone in one Commander table game.',
    missive: {
      title: 'Unlocked: THE FATE SHIFTER',
      message: 'Twenty-one different cards passed through your scry zone in a single game. Nobody shifted fate like this before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // GRAND UNIFIER (server/utils/gameUnlocks): the first player with wins in 3-player games by 3
  // different commanders and in 4-player games by 4 different commanders.
  atraxa: {
    id: 'atraxa',
    label: 'GRAND UNIFIER',
    file: 'atraxa.webp',
    how: 'First to win alone with 3 different commanders in three-player games and 4 different commanders in four-player games.',
    missive: {
      title: 'Unlocked: GRAND UNIFIER',
      message: 'Three commanders who won at a table of three, four who won at a table of four. Nobody unified the league like this before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // FORTY-TWO (server/utils/gameUnlocks): the first player to play their 42nd league game; several
  // at once: the best placed of them.
  fortytwo: {
    id: 'fortytwo',
    label: 'FORTY-TWO',
    file: '42.webp',
    how: 'First to play their 42nd league game.',
    missive: {
      title: 'Unlocked: FORTY-TWO',
      message: 'Your 42nd game. The answer to life, the universe and everything, and nobody got there before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // ALL WILL BE ONE (server/utils/gameUnlocks): the first player to have eliminated every other league
  // member at least once with the same commander.
  elesh: {
    id: 'elesh',
    label: 'ALL WILL BE ONE',
    file: 'elesh.webp',
    how: 'First to eliminate every other active league member at least once with one and the same commander.',
    missive: {
      title: 'Unlocked: ALL WILL BE ONE',
      message: 'With a single commander, you have eliminated every other member of the league. Nobody made them all one before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // MOB BOSS (server/utils/gameUnlocks): the first player to create 100 or more tokens in one table game.
  krenko: {
    id: 'krenko',
    label: 'MOB BOSS',
    file: 'krenko.webp',
    how: 'First to create 100 or more tokens in one Commander table game, won or not.',
    missive: {
      title: 'Unlocked: MOB BOSS',
      message: 'A hundred tokens or more in a single game. Nobody ran a mob this big before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // THE IMMORTAL (server/utils/gameUnlocks): the first player whose commanders went back to the
  // command zone 101 times over the league's table games.
  squee: {
    id: 'squee',
    label: 'THE IMMORTAL',
    file: 'squee.webp',
    how: 'First whose commanders went back to the command zone 101 times over the league\'s Commander table games.',
    missive: {
      title: 'Unlocked: THE IMMORTAL',
      message: 'Your commanders have gone back to the command zone 101 times, and kept coming back. Nobody refused to stay dead like this before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // ROTTEN SULTAI (server/utils/boardUnlocks): the first player with 70 cards in their graveyard at
  // once, playing a commander of blue, black and/or green only.
  sidisi: {
    id: 'sidisi',
    label: 'ROTTEN SULTAI',
    file: 'sidisi.webp',
    how: 'First to have 70 or more of their cards in their graveyard at once while playing a blue, black and/or green commander.',
    missive: {
      title: 'Unlocked: ROTTEN SULTAI',
      message: 'Seventy cards rotting in your graveyard, and a commander who loves it. Nobody let it pile up like this before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // GHOUL CALLER (server/utils/boardUnlocks): the first player with 14 Zombie creatures on their
  // battlefield, tokens included.
  gisa: {
    id: 'gisa',
    label: 'GHOUL CALLER',
    file: 'gisa.webp',
    how: 'First to have 14 Zombie creatures on their battlefield at once, tokens included.',
    missive: {
      title: 'Unlocked: GHOUL CALLER',
      message: 'Fourteen Zombies shambling across your battlefield. Nobody called up a horde like this before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // BLOOMBURROW (server/utils/gameUnlocks): the first player to win a game with a Raccoon, Rat, Otter,
  // Mouse, Bird, Bat or Frog commander.
  bria: {
    id: 'bria',
    label: 'BLOOMBURROW',
    file: 'bria.webp',
    how: 'First to win a game alone with a Raccoon, Rat, Otter, Mouse, Bird, Bat or Frog creature as commander.',
    missive: {
      title: 'Unlocked: BLOOMBURROW',
      message: 'A small critter at the head of your deck, and the game is yours. Nobody won with one of the Valley\'s folk before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // EATER OF ALL (server/utils/boardUnlocks): the first player to make a Food token during a game.
  ygra: {
    id: 'ygra',
    label: 'EATER OF ALL',
    file: 'ygra.webp',
    how: 'First to make a Food token during a Commander table game.',
    missive: {
      title: 'Unlocked: EATER OF ALL',
      message: 'You made the league\'s first Food. Somewhere, something very large is already hungry. Nobody cooked one up before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // IT SPARKLES (server/utils/boardUnlocks): the first player to put one of their own foil creature
  // cards onto their battlefield.
  sparkles: {
    id: 'sparkles',
    label: 'IT SPARKLES',
    file: 'sparkles.webp',
    how: 'First to have one of their own foil creature cards face up on their own battlefield.',
    missive: {
      title: 'Unlocked: IT SPARKLES',
      message: 'A foil creature on your battlefield, catching the light for the whole table. Nobody let one shine before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // MY LITTLE PONY (server/utils/boardUnlocks): the first player to put a Horse creature onto the battlefield.
  pony: {
    id: 'pony',
    label: 'MY LITTLE PONY',
    file: 'pony.webp',
    how: 'First to have a Horse creature on their battlefield, tokens included.',
    missive: {
      title: 'Unlocked: MY LITTLE PONY',
      message: 'A Horse trotted onto your battlefield, and friendship is magic. Nobody saddled one up before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // LIFE FINDS A WAY (server/utils/boardUnlocks): the first player to put a Dinosaur creature card onto the battlefield.
  jeff: {
    id: 'jeff',
    label: 'LIFE FINDS A WAY',
    file: 'jeff.webp',
    how: 'First to put a Dinosaur creature card (no token) onto their battlefield.',
    missive: {
      title: 'Unlocked: LIFE FINDS A WAY',
      message: 'A Dinosaur walks your battlefield again. Nobody brought one back before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // FULLMOON (server/utils/boardUnlocks): the first player to put a Werewolf creature onto the battlefield.
  fullmoon: {
    id: 'fullmoon',
    label: 'FULLMOON',
    file: 'fullmoon.webp',
    how: 'First to have a Werewolf creature on their battlefield, tokens included.',
    missive: {
      title: 'Unlocked: FULLMOON',
      message: 'The moon is full and a Werewolf prowls your battlefield. Nobody heard the howl before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // THE GITROG MONSTER (server/utils/boardUnlocks): the first player with 18 land cards in their graveyard during a game.
  gitrog: {
    id: 'gitrog',
    label: 'THE GITROG MONSTER',
    file: 'gitrog.webp',
    how: 'First to have 18 land cards in their graveyard at once.',
    missive: {
      title: 'Unlocked: THE GITROG MONSTER',
      message: 'Eighteen lands sinking into your graveyard, and something in the swamp is pleased. Nobody fed it like this before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // COLOSSAL DREADMAW (server/utils/boardUnlocks endBoardNotes): the first player to win a game with
  // Colossal Dreadmaw on their battlefield.
  colossal: {
    id: 'colossal',
    label: 'COLOSSAL DREADMAW',
    file: 'colossal.webp',
    how: 'First to win a Commander table game alone with their own Colossal Dreadmaw on the battlefield.',
    missive: {
      title: 'Unlocked: COLOSSAL DREADMAW',
      message: 'Six mana, a 6/6 with trample, and the win. Nobody stomped to victory with the Dreadmaw before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // FINALLY (server/utils/gameUnlocks): the first player to win with a commander they had finished
  // second with at least 8 times.
  leo: {
    id: 'leo',
    label: 'FINALLY',
    file: 'leo.webp',
    how: 'First to win a game alone with a commander they had already finished 2nd with at least 8 times.',
    missive: {
      title: 'Unlocked: FINALLY',
      message: 'Second place, again and again and again, and now the win. Nobody waited this long for it before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // WHERE IS EVERYBODY? (server/utils/travolta): the first player left alone at their running table,
  // everyone else seated there disconnected.
  travolta: {
    id: 'travolta',
    label: 'WHERE IS EVERYBODY?',
    file: 'travolta.webp',
    how: 'First to be the only seated player still connected to a running table after the others dropped out.',
    missive: {
      title: 'Unlocked: WHERE IS EVERYBODY?',
      message: 'You looked up from your cards and the table was empty. Nobody was left all alone like this before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // NO INTERNET (server/utils/noInternet): the first player to drop out of their running table and
  // come back to it.
  chrome: {
    id: 'chrome',
    label: 'NO INTERNET',
    file: 'chrome.webp',
    how: 'First to lose their connection to a running table and be admitted back to it while the game still ran.',
    missive: {
      title: 'Unlocked: NO INTERNET',
      message: 'Your connection dropped mid-game, and you found your way back to the table. Nobody came back from the dinosaur screen before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // HACKERMAN (composables/unlocks/useHackerman, server/api/unlocks/hackerman.post.ts): the first player to
  // open the browser's developer tools (by their keys) while in the app.
  hackerman: {
    id: 'hackerman',
    label: 'HACKERMAN',
    file: 'hackerman.webp',
    how: 'First to open the browser\'s developer tools with a keyboard shortcut while in the app.',
    missive: {
      title: 'Unlocked: HACKERMAN',
      message: 'You opened the developer tools. I\'m in. Nobody hacked the mainframe before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // YOU DIDN'T SAY THE MAGIC WORD (server/api/chat/remind.post.ts): the first player to remind
  // another one of a trade with "@remind: trade".
  nedry: {
    id: 'nedry',
    label: 'YOU DIDN\'T SAY THE MAGIC WORD',
    file: 'nedry.webp',
    how: 'First to send a "@remind: trade" to another player who still had something to do in a trade with them.',
    missive: {
      title: 'Unlocked: YOU DIDN\'T SAY THE MAGIC WORD',
      message: 'Ah ah ah! You reminded someone of the trade they still owe you. Nobody nagged like this before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // THERE IS NO CAKE (composables/unlocks/useCake, server/api/unlocks/glados.*): the first player to click
  // the cake that turns up in the top menu on 1 page load in 200.
  glados: {
    id: 'glados',
    label: 'THERE IS NO CAKE',
    file: 'glados.webp',
    how: 'First to click the cake that appears in the top menu on about 1 in 200 page loads.',
    missive: {
      title: 'Unlocked: THERE IS NO CAKE',
      message: 'You found the cake. The cake was a lie, but this icon is not: nobody reached it before you, and it will never be served again. Choose it on your account page.',
    },
  },
  // ALWAYS WATCHING (composables/unlocks/useSauron, server/api/unlocks/sauron.post.ts): the first player to
  // open every other player's profile in one session without going away in between.
  sauron: {
    id: 'sauron',
    label: 'ALWAYS WATCHING',
    file: 'sauron.webp',
    how: 'First to open the profiles of all other active players in one browser tab without the app going into the background in between.',
    missive: {
      title: 'Unlocked: ALWAYS WATCHING',
      message: 'Every profile in the league, one after another, and your eye never left the screen. Nobody watched over all of them before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // I'M JUST HERE FOR THE DRAMA (server/utils/jackson): the first player to watch a recorded table
  // game as a spectator for at least 90% of it.
  jackson: {
    id: 'jackson',
    label: 'I\'M JUST HERE FOR THE DRAMA',
    file: 'jackson.webp',
    how: 'First to watch a Commander table game as a spectator for at least 90% of its duration.',
    missive: {
      title: 'Unlocked: I\'M JUST HERE FOR THE DRAMA',
      message: 'You watched a whole game from the stands, popcorn in hand. Nobody enjoyed the show like this before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // THAT'S ME (components/players/PlayerRoster, server/api/unlocks/leo_2.post.ts): the first player to
  // click their own name in the dashboard's table while they lead the league.
  leo_2: {
    id: 'leo_2',
    label: 'THAT\'S ME',
    file: 'leo_2.webp',
    how: 'First to click their own name in the dashboard\'s table while leading the league alone.',
    missive: {
      title: 'Unlocked: THAT\'S ME',
      message: 'First place, and you just had to point at it. Nobody raised a glass to themselves like this before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // THAT'S INTERESTING... (server/utils/earlyBird): the first player to look at the app between 4 and
  // 5 am, German time.
  el: {
    id: 'el',
    label: 'THAT\'S INTERESTING...',
    file: 'el.webp',
    how: 'First to be seen looking at the app between 04:00 and 04:59 German time.',
    missive: {
      title: 'Unlocked: THAT\'S INTERESTING...',
      message: 'Four in the morning, and you are looking at the league. Nobody was up this early (or this late) before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // SUB PAGE RAIDER (utils/subPages, composables/unlocks/useSubPageRaider, server/api/unlocks/laura.post.ts):
  // the first player to have opened every page of the app.
  laura: {
    id: 'laura',
    label: 'SUB PAGE RAIDER',
    file: 'laura.webp',
    how: 'First to open every player page of the app, across as many visits as it takes.',
    missive: {
      title: 'Unlocked: SUB PAGE RAIDER',
      message: 'Every page of the app explored, no corner left unturned. Nobody raided them all before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // SPEAK FRIEND AND ENTER (server/utils/mellon): the first player to say "mellon" in a chat.
  mellon: {
    id: 'mellon',
    label: 'SPEAK FRIEND AND ENTER',
    file: 'mellon.webp',
    how: 'First to type the word "mellon" in a chat message.',
    missive: {
      title: 'Unlocked: SPEAK FRIEND AND ENTER',
      message: 'You said friend, and the doors opened. Nobody spoke the word before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // LORD OF TERROR (server/utils/gameUnlocks): the first player to have put their 666th card into
  // their graveyard, over the league's table games.
  diablo: {
    id: 'diablo',
    label: 'LORD OF TERROR',
    file: 'diablo.webp',
    how: 'First to put 666 of their own cards (no tokens) into their graveyard over the league\'s Commander table games, milled ones too.',
    missive: {
      title: 'Unlocked: LORD OF TERROR',
      message: 'Six hundred and sixty-six cards sent to your graveyard. Nobody fed the burning hells like this before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // BEETLEJUICE, BEETLEJUICE, BEETLEJUICE (server/utils/beetlejuice): the first player to write it in
  // three messages in a row in one chat.
  beetlejuice: {
    id: 'beetlejuice',
    label: 'BEETLEJUICE, BEETLEJUICE, BEETLEJUICE',
    file: 'beetlejuice.webp',
    how: 'First to write three chat messages in a row, each containing "beetlejuice", with nobody else writing in between.',
    missive: {
      title: 'Unlocked: BEETLEJUICE, BEETLEJUICE, BEETLEJUICE',
      message: 'You said it three times, and now he is out. Nobody called him up before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // HELLO THERE, GENERAL KENOBI (server/utils/kenobi): the first player to answer "general kenobi" to
  // another player's "hello there" in a chat.
  grievous: {
    id: 'grievous',
    label: 'HELLO THERE, GENERAL KENOBI',
    file: 'grievous.webp',
    how: 'First to answer another player\'s "hello there" in a chat with "general kenobi" as the very next message.',
    missive: {
      title: 'Unlocked: HELLO THERE, GENERAL KENOBI',
      message: 'You are a bold one. Nobody gave the proper answer before you, so this icon is a fine addition to your collection, and yours alone. Choose it on your account page.',
    },
  },
  // I'M DOING MY PART (server/utils/ticketUnlocks): the first player to report a bug as a ticket.
  starshiptroopers: {
    id: 'starshiptroopers',
    label: 'I\'M DOING MY PART',
    file: 'starshiptroopers.webp',
    how: 'First to file a ticket in the Bug category.',
    missive: {
      title: 'Unlocked: I\'M DOING MY PART',
      message: 'You reported a bug. Service guarantees citizenship! Nobody fought the bugs before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // GRAND ARBITER AUGUSTIN IV (server/utils/ticketUnlocks): the first player to have filed 10 tickets.
  arbiter: {
    id: 'arbiter',
    label: 'GRAND ARBITER AUGUSTIN IV',
    file: 'arbiter.webp',
    how: 'First to file 10 tickets of their own, in any category, during the league.',
    missive: {
      title: 'Unlocked: GRAND ARBITER AUGUSTIN IV',
      message: 'Ten tickets filed, every one of them a matter for the council. Nobody petitioned the admins like this before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // HEARTHSTONE (components/UI/CardpoolShortcut, server/api/unlocks/hearthstone.post.ts): the first
  // player to hold Space and be taken home to their cardpool.
  hearthstone: {
    id: 'hearthstone',
    label: 'HEARTHSTONE',
    file: 'hearthstone.webp',
    how: 'First to hold Space to jump to their own cardpool.',
    missive: {
      title: 'Unlocked: HEARTHSTONE',
      message: 'You held Space, the stone glowed, and you were home with your cards. Nobody used it before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // I AM THE NIGHT (server/utils/earlyBird): the first player to look at the app between 3:00 and
  // 3:03 am, German time.
  batman: {
    id: 'batman',
    label: 'I AM THE NIGHT',
    file: 'batman.webp',
    how: 'First to be seen looking at the app between 03:00 and 03:02 German time.',
    missive: {
      title: 'Unlocked: I AM THE NIGHT',
      message: 'Three in the morning, and the city sleeps while you watch over the league. Nobody kept this vigil before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // AN OFFER YOU CAN'T REFUSE (server/api/trades/offer.post.ts): the first player to open a trade with
  // "Offer to …" on a card in their cardpool.
  offer: {
    id: 'offer',
    label: 'AN OFFER YOU CAN\'T REFUSE',
    file: 'offer.webp',
    how: 'First to open a new trade with "Offer to ..." on a card in their own cardpool.',
    missive: {
      title: 'Unlocked: AN OFFER YOU CAN\'T REFUSE',
      message: 'You made them an offer straight from your cardpool. Nobody did business like this before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // CAST AWAY (server/utils/castAway): the first player to move one of their basic Islands from their
  // battlefield into their graveyard during a game.
  wilson: {
    id: 'wilson',
    label: 'CAST AWAY',
    file: 'wilson.webp',
    how: 'First to move one of their own basic Islands from their battlefield into their graveyard at the Commander table.',
    missive: {
      title: 'Unlocked: CAST AWAY',
      message: 'You left your Island behind. WILSON! Nobody abandoned an island like this before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // DON'T FEED THEM AFTER MIDNIGHT (server/utils/gremlin): the first player to buy a Looster between
  // 0:00 and 0:05, German time.
  gremlin: {
    id: 'gremlin',
    label: 'DON\'T FEED THEM AFTER MIDNIGHT',
    file: 'gremlin.webp',
    how: 'First to register their own Looster in the app between 00:00 and 00:04 German time.',
    missive: {
      title: 'Unlocked: DON\'T FEED THEM AFTER MIDNIGHT',
      message: 'A Looster, bought just after midnight. You were warned. Nobody broke the rule before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // STILL HERE? (server/utils/stillHere): the first player to stay in the app for 3 hours, away for at
  // most 1 hour of it.
  stillhere: {
    id: 'stillhere',
    label: 'STILL HERE?',
    file: '8h.webp',
    how: 'First to stay connected to the app for 3 hours in one stretch, away from the screen for at most 1 hour of it.',
    missive: {
      title: 'Unlocked: STILL HERE?',
      message: 'Three hours in the app, and you barely looked away. Nobody stayed this long before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // GANGBANG STYLE? (pages/play/table/[id], server/api/unlocks/gangban.post.ts): the first player to
  // zoom their hand at a game table to the largest size.
  gangban: {
    id: 'gangban',
    label: 'GANGBANG STYLE?',
    file: 'gangban.webp',
    how: 'First to zoom their hand at a Commander table all the way up to the largest size with the mouse wheel.',
    missive: {
      title: 'Unlocked: GANGBANG STYLE?',
      message: 'Your hand, zoomed all the way up. Big cards, big moves. Nobody went this large before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // ARE YOU LOST TOO? (server/utils/fblthp): the first player to click Fblthp, who hides on the back
  // of a card flipped face down 1 time in 200.
  fblthp: {
    id: 'fblthp',
    label: 'ARE YOU LOST TOO?',
    file: 'fblthp.webp',
    how: 'First to click Fblthp, who sometimes hides on the back of a card that is turned face down at the Commander table.',
    missive: {
      title: 'Unlocked: ARE YOU LOST TOO?',
      message: 'You found Fblthp hiding on the back of a card. He was lost; now he is yours. Nobody caught him before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // PERFECTLY BALANCED (components/players/CardpoolPanel, server/api/unlocks/thanos.post.ts): the first
  // player to set a cardpool's card size slider to exactly its middle.
  thanos: {
    id: 'thanos',
    label: 'PERFECTLY BALANCED',
    file: 'thanos.webp',
    how: 'First to set the cardpool\'s card size slider to exactly the middle.',
    missive: {
      title: 'Unlocked: PERFECTLY BALANCED',
      message: 'The card size slider at exactly half. Perfectly balanced, as all things should be. Nobody found the middle before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // DOVIN BAAN (pages/rules/index, server/api/unlocks/dovin.post.ts): the first player to scroll to the
  // bottom of the rules.
  dovin: {
    id: 'dovin',
    label: 'DOVIN BAAN',
    file: 'dovin.webp',
    how: 'First to scroll the rules page all the way to the bottom.',
    missive: {
      title: 'Unlocked: DOVIN BAAN',
      message: 'You read the rules all the way to the end, every clause of them. Nobody studied them like this before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // MASTER ARTIFICER: more than 100 different artifacts in the cardpool, checked whenever it gains
  // cards (server/utils/urza).
  urza: {
    id: 'urza',
    label: 'MASTER ARTIFICER',
    file: 'urza.webp',
    how: 'First to have more than 100 different artifacts in their cardpool.',
    missive: {
      title: 'Unlocked: MASTER ARTIFICER',
      message: 'More than 100 different artifacts in your cardpool. Urza would be proud, or at least slightly less disappointed. Nobody built a workshop like yours before, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // THE APOCOLLAPSE: "Dismiss all" cleared more than 10 open missives at once
  // (components/UI/Notifications → server/api/unlocks/sheoldred).
  sheoldred: {
    id: 'sheoldred',
    label: 'THE APOCOLLAPSE',
    file: 'sheoldred.webp',
    how: 'First to dismiss more than 10 open missives at once.',
    missive: {
      title: 'Unlocked: THE APOCOLLAPSE',
      message: 'More than ten missives, wiped out with one click. Nobody brought the end of all messages before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // THE DARK WANDERER: 1,000,000 pixels of cards dragged across your own battlefield, over your
  // recorded league table games (server/utils/wanderer, game rule in server/utils/gameUnlocks).
  wanderer: {
    id: 'wanderer',
    label: 'THE DARK WANDERER',
    file: 'wanderer.webp',
    how: 'First to drag cards across their own battlefield for 1,000,000 pixels (about 265 meters).',
    missive: {
      title: 'Unlocked: THE DARK WANDERER',
      message: 'A million pixels of cards dragged across your battlefield: about 265 meters of restless wandering. Nobody walked that far before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // DO YOU HAVE BANANA? (components/scanner/CardScanner, server/api/unlocks/ragavan.post.ts): the first
  // player to scan Replicator, Star Trek (TRK) #391, with the card scanner.
  ragavan: {
    id: 'ragavan',
    label: 'DO YOU HAVE BANANA?',
    file: 'ragavan.webp',
    how: 'First to scan Replicator (Star Trek, no. 391) with the card scanner.',
    missive: {
      title: 'Unlocked: DO YOU HAVE BANANA?',
      message: 'You scanned the Replicator. Banana, please. Nobody fed it to the scanner before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // NORIN THE WARY: your own commander from the command zone onto the battlefield and back within
  // 10 seconds; handed out right away (server/utils/norin, from moveCard in server/utils/playTable).
  norin: {
    id: 'norin',
    label: 'NORIN THE WARY',
    file: 'norin.webp',
    how: 'First to send their commander onto the battlefield and back to the command zone within 10 seconds.',
    missive: {
      title: 'Unlocked: NORIN THE WARY',
      message: 'Your commander took one look at the battlefield and fled back to the command zone. Nobody was that wary before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // WE ALL FLOAT DOWN HERE: the red balloon over the footer at the end of the whole game list
  // (30+ games) clicked (components/games/GameListBalloon → server/api/unlocks/pennywise).
  pennywise: {
    id: 'pennywise',
    label: 'WE ALL FLOAT DOWN HERE',
    file: 'pennywise.webp',
    how: 'First to find the balloon at the end of the game list.',
    missive: {
      title: 'Unlocked: WE ALL FLOAT DOWN HERE',
      message: 'You scrolled all the way down and took the red balloon. They all float down here, and now you do too. Nobody reached for it before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // ARE WE THE BADDIES?: a game changer put into a deck in the deck builder (server/utils/hans,
  // from PUT /api/players/<name>/decklists).
  hans: {
    id: 'hans',
    label: 'ARE WE THE BADDIES?',
    file: 'hans.webp',
    how: 'First to put a game changer into a deck in the deck builder.',
    missive: {
      title: 'Unlocked: ARE WE THE BADDIES?',
      message: 'You put a game changer into your deck. Have you looked at your card choices lately? Nobody went there before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // INSUFFICIENT FUNDS: opened the shop with 1 to 10 L-Points (pages/shop → server/api/unlocks/cat).
  cat: {
    id: 'cat',
    label: 'INSUFFICIENT FUNDS',
    file: 'cat.webp',
    how: 'First to open the shop with only 1 to 10 L-Points left.',
    missive: {
      title: 'Unlocked: INSUFFICIENT FUNDS',
      message: 'You walked into the shop with barely any L-Points in your pocket. Window shopping counts too. Nobody was this broke at the counter before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // Myspace Tom (utils/tom, server/utils/tom): the first player online after midnight finds him
  // in their players widget; accepting his friend request in the chat unlocks him.
  tom: {
    id: 'tom',
    label: 'Myspace Tom',
    file: 'tom.webp',
    how: 'First to accept Myspace Tom\'s friend request in the chat, after finding him in the players widget as the first one online after midnight.',
    missive: {
      title: 'Unlocked: Myspace Tom',
      message: 'You and Tom are friends now. His icon is yours alone, choose it on your account page. From now on Tom keeps you company in the chat.',
    },
  },
  // To Boldly Go (server/utils/trek checkTrekBoosters): the first player to open a Star Trek
  // (TRK) booster, as a Looster or in their starting display.
  trek_1: {
    id: 'trek_1',
    label: 'To Boldly Go',
    file: 'trek_1.webp',
    how: 'First to open a Star Trek booster during the league, as a Looster or in the starting display.',
    missive: {
      title: 'Unlocked: To Boldly Go',
      message: 'You opened the league\'s first Star Trek booster, going where no player has gone before. This icon is yours alone. Choose it on your account page.',
    },
  },
  // DEMONIC TUTOR: the first player to receive a card off their wantlist in a trade; when one trade
  // does it for two players at once, the second gets demonic_2 (server/utils/tradeUnlocks).
  demonic: {
    id: 'demonic',
    label: 'DEMONIC TUTOR',
    file: 'demonic.webp',
    how: 'First to receive a card from their wantlist in a trade.',
    missive: {
      title: 'Unlocked: DEMONIC TUTOR',
      message: 'A card off your wantlist landed in your cardpool. Search your library for a card and put it into your hand, the friendly way. Nobody tutored before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  demonic_2: {
    id: 'demonic_2',
    label: 'DEMONIC TUTOR',
    file: 'demonic_2.webp',
    how: 'Receive a card from your wantlist in the same trade as the first one to do so.',
    missive: {
      title: 'Unlocked: DEMONIC TUTOR',
      message: 'You and your trading partner both got a card off your wantlists in the same trade, and the demon could not pick just one of you. This second tutor is yours alone. Choose it on your account page.',
    },
  },
  // IS THIS A MAGIC CARD?: the card scanner (sweep mode) sees one card for 7 s and cannot read it
  // (utils/scanner/unreadCard in components/scanner/CardScanner → server/api/unlocks/gavin).
  gavin: {
    id: 'gavin',
    label: 'IS THIS A MAGIC CARD?',
    file: 'gavin.webp',
    how: 'First to hold a card under the scanner for 7 seconds without it being recognized.',
    missive: {
      title: 'Unlocked: IS THIS A MAGIC CARD?',
      message: 'Seven seconds under the scanner and it still had no idea what you were showing it. Nobody stumped it like that before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // VAMPIRIC TUTOR: a card off your wantlist received in a trade where you gave L-Points and no
  // cards (server/utils/tradeUnlocks).
  vampiric: {
    id: 'vampiric',
    label: 'VAMPIRIC TUTOR',
    file: 'vampiric.webp',
    how: 'First to get a card from their wantlist in a trade, paying with nothing but L-Points.',
    missive: {
      title: 'Unlocked: VAMPIRIC TUTOR',
      message: 'A card off your wantlist, paid for in L-Points and nothing else. It cost you, but you got exactly what you searched for. Nobody bought their way to it before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // LEEEEEROY JENKIIIINS!: the game's first player at 0 life before round 6 (table note,
  // server/utils/leeroy; handed out when the game is recorded).
  leeroy: {
    id: 'leeroy',
    label: 'LEEEEEROY JENKIIIINS!',
    file: 'leeroy.webp',
    how: 'First to take the first turn of a game and be at 0 life before turn 6.',
    missive: {
      title: 'Unlocked: LEEEEEROY JENKIIIINS!',
      message: 'You went first, charged in, and were at zero life before turn 6. At least you have chicken. Nobody rushed in like that before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // FOR THE HORDE!: a red commander (its color identity includes red) eliminated a blue one; the best
  // placed of several in one game (game rule in server/utils/gameUnlocks).
  sylvanas: {
    id: 'sylvanas',
    label: 'FOR THE HORDE!',
    file: 'sylvanas.webp',
    how: 'First to eliminate a player with a blue commander while playing a red one.',
    missive: {
      title: 'Unlocked: FOR THE HORDE!',
      message: 'Your red commander ran a blue one off the table. The Alliance will remember this. Nobody led the Horde to that before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // ANDUIN WRYNN: your own mono-white commander played from the command zone (table note,
  // server/utils/wrynn; handed out when the game is recorded).
  wrynn: {
    id: 'wrynn',
    label: 'ANDUIN WRYNN',
    file: 'wrynn.webp',
    how: 'First to play a mono-white commander from the command zone.',
    missive: {
      title: 'Unlocked: ANDUIN WRYNN',
      message: 'A mono-white commander, played from the command zone. For the Alliance! Nobody led with the Light before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // POT OF GREED: 1000 cards drawn over the league's table games (game rule in server/utils/gameUnlocks).
  greed: {
    id: 'greed',
    label: 'POT OF GREED',
    file: 'greed.webp',
    how: 'First to draw 1000 cards over their league games.',
    missive: {
      title: 'Unlocked: POT OF GREED',
      message: 'Your thousandth card drawn. What does it do? It lets you draw two more cards, probably. Nobody drew that deep before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // THE ONE RING: the card scanner is sure of a printing worth more than 50 € (Cardmarket's trend
  // price as Scryfall has it; components/scanner/CardScanner → server/api/unlocks/scanned).
  ring: {
    id: 'ring',
    label: 'THE ONE RING',
    file: 'ring.webp',
    how: 'First to scan a card worth more than 50 €.',
    missive: {
      title: 'Unlocked: THE ONE RING',
      message: 'You scanned a card worth more than 50 €. My precious. Nobody held one under the scanner before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // TIME IS MONEY, MY FRIEND: your quick trade (@trade in the chat) accepted and completed
  // (server/utils/quickTrades → server/utils/tradeUnlocks).
  money: {
    id: 'money',
    label: 'TIME IS MONEY, MY FRIEND',
    file: 'money.webp',
    how: 'First to offer a quick trade with @trade in the chat that gets accepted.',
    missive: {
      title: 'Unlocked: TIME IS MONEY, MY FRIEND',
      message: 'You offered a quick trade in the chat, and the deal went through. No haggling, no waiting. Nobody closed one that fast before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // ARBEIT, ARBEIT: "@tasks" in a chat with more than 10 open tasks of your own, not as an admin
  // (server/utils/peon, from GET /api/tasks?command=tasks).
  peon: {
    id: 'peon',
    label: 'ARBEIT, ARBEIT',
    file: 'peon.webp',
    how: 'First to ask for their tasks in the chat with more than 10 of them open.',
    missive: {
      title: 'Unlocked: ARBEIT, ARBEIT',
      message: 'More than ten open tasks on your list. Work, work. Nobody had that much to do before you, so this icon is yours alone. Choose it on your account page, then maybe get to those tasks.',
    },
  },
  // BY FIRE BE PURGED!: every other player eliminated by you, playing a mono-red commander
  // (game rule in server/utils/gameUnlocks).
  ragnaros: {
    id: 'ragnaros',
    label: 'BY FIRE BE PURGED!',
    file: 'ragnaros.webp',
    how: 'First to eliminate every other player at the table with a mono-red commander.',
    missive: {
      title: 'Unlocked: BY FIRE BE PURGED!',
      message: 'Every other player at the table, eliminated by you and your mono-red commander. Too soon, you have awakened me! Nobody burned down a whole table before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // THIS IS SPARTA!: 300 cards scanned and saved with the card scanner, over all scans
  // (components/scanner/CardScanner → server/api/unlocks/sparta). Not '300': an id that looks like a
  // number would sort first among the registry's keys.
  sparta: {
    id: 'sparta',
    label: 'THIS IS SPARTA!',
    file: '300.webp',
    how: 'First to scan 300 cards with the card scanner.',
    missive: {
      title: 'Unlocked: THIS IS SPARTA!',
      message: 'Three hundred cards through the scanner. Tonight, we dine in the cardpool! Nobody held the line that long before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // THE GREAT ARCHIVE: the first to finish their starting display, every card of it in the cardpool
  // (server/utils/tamiyo, from server/utils/cardSources).
  tamiyo: {
    id: 'tamiyo',
    label: 'THE GREAT ARCHIVE',
    file: 'tamiyo.webp',
    how: 'First to finish adding their starting display to the cardpool.',
    missive: {
      title: 'Unlocked: THE GREAT ARCHIVE',
      message: 'Your whole starting display is in your cardpool, every card catalogued. Tamiyo would add it to her journal. Nobody finished their archive before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // IT'S DONE. IT'S OVER NOW.: the last active player to finish their starting display
  // (server/utils/tamiyo, from server/utils/cardSources).
  frodo: {
    id: 'frodo',
    label: 'IT\'S DONE. IT\'S OVER NOW.',
    file: 'frodo.webp',
    how: 'Be the last active player to finish adding their starting display.',
    missive: {
      title: 'Unlocked: IT\'S DONE. IT\'S OVER NOW.',
      message: 'The last starting display of the league is in, and it was yours. A long road, but you carried it all the way. Nobody else could be last, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // ORANGE IS THE NEW GOLD: the card scanner is sure of a mythic rare printing
  // (components/scanner/CardScanner → server/api/unlocks/scanned).
  lotus: {
    id: 'lotus',
    label: 'ORANGE IS THE NEW GOLD',
    file: 'lotus.webp',
    how: 'First to scan a mythic rare card with the card scanner.',
    missive: {
      title: 'Unlocked: ORANGE IS THE NEW GOLD',
      message: 'An orange set symbol under your scanner: a mythic rare. Nobody scanned one before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // A LEGEND IS BORN: the card scanner is sure of a legendary creature
  // (components/scanner/CardScanner → server/api/unlocks/scanned).
  sisay: {
    id: 'sisay',
    label: 'A LEGEND IS BORN',
    file: 'sisay.webp',
    how: 'First to scan a legendary creature with the card scanner.',
    missive: {
      title: 'Unlocked: A LEGEND IS BORN',
      message: 'A legendary creature under your scanner. Every legend starts somewhere, and yours started here. Nobody scanned one before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // DEJA VU: the card scanner is sure of a rare (or higher) the player owns already
  // (components/scanner/CardScanner → server/api/unlocks/scanned).
  spiderman: {
    id: 'spiderman',
    label: 'DEJA VU',
    file: 'spiderman.webp',
    how: 'First to scan a rare card they already own with the card scanner.',
    missive: {
      title: 'Unlocked: DEJA VU',
      message: 'You scanned a rare that is already in your cardpool. Wait, haven\'t we been here before? Nobody saw double before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // MOTHER OF DRAGONS: three different Dragon creatures with a mythic rare copy in your cardpool,
  // checked whenever it gains cards (server/utils/urza).
  mother: {
    id: 'mother',
    label: 'MOTHER OF DRAGONS',
    file: 'mother.webp',
    how: 'First to own three different mythic Dragon creatures.',
    missive: {
      title: 'Unlocked: MOTHER OF DRAGONS',
      message: 'Three different mythic dragons in your cardpool. Dracarys! Nobody raised a brood like that before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // TOSS A COIN TO YOUR WITCHER: a creature with printed power 10 or more scanned into your cardpool
  // (server/utils/geralt, from POST /api/players/<name>/cardpool/scan).
  geralt: {
    id: 'geralt',
    label: 'TOSS A COIN TO YOUR WITCHER',
    file: 'geralt.webp',
    how: 'First to scan a creature with power 10 or more into their cardpool.',
    missive: {
      title: 'Unlocked: TOSS A COIN TO YOUR WITCHER',
      message: 'A monster with power 10 or more, scanned straight into your cardpool. Hmm. Nobody brought in a beast like that before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // FORGED IN PERFECTION: "End deck building" on a legal deck (components/players/CardpoolPanel →
  // server/api/unlocks/masterpiece, checked by server/utils/playDecks isDeckLegal).
  masterpiece: {
    id: 'masterpiece',
    label: 'FORGED IN PERFECTION',
    file: 'masterpiece.webp',
    how: 'First to end deck building with a legal deck.',
    missive: {
      title: 'Unlocked: FORGED IN PERFECTION',
      message: 'You finished building a deck, and every card of it is legal. A masterpiece, ready for the table. Nobody forged one before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // I AM PREPARED: first player online on the league's first day (server/utils/illidan).
  illidan: {
    id: 'illidan',
    label: 'I AM PREPARED',
    file: 'illidan.webp',
    how: 'First to be online on the first day of the league.',
    missive: {
      title: 'Unlocked: I AM PREPARED',
      message: 'The league opened its gates today, and you were already waiting. Nobody was online before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // LISTEN!: first player to allow push notifications on a phone or browser (server/utils/navi).
  navi: {
    id: 'navi',
    label: 'LISTEN!',
    file: 'navi.webp',
    how: 'First to allow push notifications.',
    missive: {
      title: 'Unlocked: LISTEN!',
      message: 'Hey! Listen! You allowed push notifications, so the league can call for you now. Nobody did before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // TINYBONES, DISCARD PARTY: the "Discard whole hand" button at a table (server/utils/tinybones),
  // handed out right away.
  tinybones: {
    id: 'tinybones',
    label: 'TINYBONES, DISCARD PARTY',
    file: 'tinybones.webp',
    how: 'First to discard their whole hand with the button during a game.',
    missive: {
      title: 'Unlocked: TINYBONES, DISCARD PARTY',
      message: 'Your whole hand, straight into the graveyard. Tinybones approves. Nobody threw that party before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // SMAUG THE TERRIBLE: 100 rare or mythic copies in the cardpool (server/utils/urza, checked
  // whenever the pool gains cards).
  smaug: {
    id: 'smaug',
    label: 'SMAUG THE TERRIBLE',
    file: 'smaug.webp',
    how: 'First to have 100 rares or mythics in their cardpool.',
    missive: {
      title: 'Unlocked: SMAUG THE TERRIBLE',
      message: 'A hundred rares and mythics, piled up like a dragon\'s hoard. Nobody gathered such a treasure before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // GRAY MERCHANT OF ASPHODEL: devotion to black of 10 at a table (server/utils/boardUnlocks),
  // handed out when the game is recorded.
  gray: {
    id: 'gray',
    label: 'GRAY MERCHANT OF ASPHODEL',
    file: 'gray.webp',
    how: 'First to reach a devotion to black of 10 in a recorded game.',
    missive: {
      title: 'Unlocked: GRAY MERCHANT OF ASPHODEL',
      message: 'Ten black mana symbols on your battlefield. The Gray Merchant would drain the whole table for that. Nobody was this devoted before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // IN THE BEGINNING...: the first card read by the card scanner on the starting set opening day,
  // 2027-01-09 (server/api/unlocks/richard.post.ts). Number 0 on purpose
  // (`unlockNumber`), though it comes last in the priority order.
  richard: {
    id: 'richard',
    label: 'IN THE BEGINNING...',
    file: 'richard.webp',
    how: 'First to scan a card with the card scanner on the day the starting sets were opened.',
    missive: {
      title: 'Unlocked: IN THE BEGINNING...',
      message: 'In the beginning there was a scanner, and you were the first to hold a card in front of it on the day the starting sets were opened. Every league starts with a first card, and this one was yours, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // IT'S TIME TO D-D-DUEL!: invited someone to a pod in /play and the game started, from the
  // league's start on (server/utils/yugi, from play-socket `launch`).
  yugi: {
    id: 'yugi',
    label: 'IT\'S TIME TO D-D-DUEL!',
    file: 'yugi.webp',
    how: 'First to invite others to a game on the Play page and actually get it started, once the league had begun.',
    missive: {
      title: 'Unlocked: IT\'S TIME TO D-D-DUEL!',
      message: 'You called them out, they answered, and the cards hit the table. Nobody started a duel by invitation before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // YOU ARE DEAD: late at night a tape in the chat, a phone call, and seven days later the second
  // tape (server/utils/samara, composables/unlocks/useSamara, components/UI/SamaraCurse).
  samara: {
    id: 'samara',
    label: 'YOU ARE DEAD',
    file: 'samara.webp',
    how: 'First to watch the tape, answer the call, and come back seven days later.',
    missive: {
      title: 'Unlocked: YOU ARE DEAD',
      message: 'You watched the tape. You took the call. Seven days later, she came for you. Nobody else lived through it before you, sort of, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // THE MISSING PLAYER: at night, now and then, one card too many in /players' carousel; clicking it
  // closes the tab, and the next visit unlocks (composables/unlocks/useHerobrine, server/api/unlocks/herobrine.post.ts).
  herobrine: {
    id: 'herobrine',
    label: 'THE MISSING PLAYER',
    file: 'herobrine.webp',
    how: 'First to click the player at night who should not be there, and come back after he took them away.',
    missive: {
      title: 'Unlocked: THE MISSING PLAYER',
      message: 'There was one player too many on the players page. You clicked him, and everything went dark. You came back anyway. Nobody else saw him, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // KHAJIIT HAS WARES, IF YOU HAVE COIN: 1111 L-Points received over all trades together
  // (server/utils/tradeUnlocks firstPointCollector).
  khajiit: {
    id: 'khajiit',
    label: 'KHAJIIT HAS WARES, IF YOU HAVE COIN',
    file: 'khajiit.webp',
    how: 'First to receive 1111 L-Points in trades, all of them added up.',
    missive: {
      title: 'Unlocked: KHAJIIT HAS WARES, IF YOU HAVE COIN',
      message: '1111 L-Points have crossed the table into your purse, trade by trade. Khajiit approves of such a merchant. Nobody collected that much coin before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // THE CURSE OF THE ONE RING: the ring, drawn 1 in 1000 at a table, let go within 5 s
  // (server/utils/oneRing). Only one of samwise and nazgul is ever found.
  samwise: {
    id: 'samwise',
    label: 'SAMWISE THE BRAVE',
    file: 'samwise.webp',
    how: 'First to draw the One Ring at a table and let it go in time.',
    missive: {
      title: 'Unlocked: SAMWISE THE BRAVE',
      message: 'The One Ring came into your hand, and you let it go before it could take hold. It burned, and the curse is broken for good. Nobody else will ever be offered it, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // THE CURSE OF THE ONE RING: the ring kept in the hand for 5 s (server/utils/oneRing). Becomes
  // their icon, locked for 9 days, and a ring follows their name on player cards.
  nazgul: {
    id: 'nazgul',
    label: 'NAZGUL',
    file: 'nazgul.webp',
    how: 'First to draw the One Ring at a table and keep it for themselves.',
    missive: {
      title: 'Unlocked: NAZGUL',
      message: 'You kept the One Ring for yourself, and now it keeps you. This is your face for the next nine days, whether you like it or not, and the ring follows your name. Nobody else will ever be offered it, so this icon is yours alone.',
    },
  },
  // THERE IS NO COW LEVEL: the words in a chat, away from a table, open a table against the Cow
  // King and his 100 Holy Cows; closing it unlocks (server/utils/cowLevel, play-socket 'cow-level').
  cowking: {
    id: 'cowking',
    label: 'THERE IS NO COW LEVEL',
    file: 'cowking.webp',
    how: 'First to find the cow level and leave it again.',
    missive: {
      title: 'Unlocked: THERE IS NO COW LEVEL',
      message: 'There is no cow level. You were never there, you never saw a hundred Holy Cows, and the Cow King never looked at you. Still, his icon is yours now, and yours alone. Choose it on your account page.',
    },
  },
  // YOU SHOULD'VE CHECKED FOR TRAPS: from Season 2 the shop has Mimic for 0 L-Points; opening the
  // chest freezes the app for 7 s, then unlocks (utils/mimic, server/utils/mimic, pages/shop).
  mimic: {
    id: 'mimic',
    label: "YOU SHOULD'VE CHECKED FOR TRAPS",
    file: 'mimic.webp',
    how: 'First to open the chest nobody announced.',
    missive: {
      title: "Unlocked: YOU SHOULD'VE CHECKED FOR TRAPS",
      message: 'Free cards are never free. The chest had teeth, and it kept the card too. What it left you is its face: this icon is yours alone. Choose it on your account page.',
    },
  },
  // BRONZE ZOBEL: 7 copies of one card in uncommon printings in the cardpool
  // (server/utils/urza.ts checkPool, with urza/mother/smaug).
  zobel: {
    id: 'zobel',
    label: 'BRONZE ZOBEL',
    file: 'zobel.webp',
    how: 'First to have seven copies of the same uncommon in their cardpool.',
    missive: {
      title: 'Unlocked: BRONZE ZOBEL',
      message: 'Seven copies of the same uncommon. Nobody needs seven, and you have them anyway. Bronze Zobel approves, and its icon is yours alone. Choose it on your account page.',
    },
  },
  // THE FORGOTTEN GOD: on 1 dashboard visit in 100 the time bars are 20 ice markers; breaking
  // them all unlocks (components/UI/MaritLageIce, server/utils/maritlage).
  maritlage: {
    id: 'maritlage',
    label: 'THE FORGOTTEN GOD',
    file: 'maritlage.webp',
    how: 'First to break all the ice that once covered the dashboard.',
    missive: {
      title: 'Unlocked: THE FORGOTTEN GOD',
      message: 'Twenty seals of ice, and you broke every one. Something old and very large is awake now, and it remembers who woke it. Its icon is yours alone. Choose it on your account page.',
    },
  },
  // THE IMPOSTER: in the top three of a league with 50+ games, 1 dashboard visit in 50 shows a
  // copy of your own podium card; clicking it unlocks (composables/unlocks/useImposter, server/utils/ditto).
  ditto: {
    id: 'ditto',
    label: 'THE IMPOSTER',
    file: 'ditto.webp',
    how: 'First to unmask the player on the podium who was not who they seemed.',
    missive: {
      title: 'Unlocked: THE IMPOSTER',
      message: 'You looked at the podium and saw yourself twice. Only one of you was real, and you caught the other. Its icon is yours alone, whatever face it wears. Choose it on your account page.',
    },
  },
  // THE FORGOTTEN KING: in a league with 30+ games, opening your own profile (1 in 100) makes the
  // app forget you for everyone, but the tables; clicking your true name there unlocks
  // (server/utils/forgottenKing, composables/unlocks/useForgottenKing).
  king: {
    id: 'king',
    label: 'THE FORGOTTEN KING',
    file: 'king.webp',
    how: 'First to find their own name where the app still remembered it.',
    missive: {
      title: 'Unlocked: THE FORGOTTEN KING',
      message: 'The app had forgotten you: no face, no name, only [REDACTED]. But the tables remembered, and so did you. The crown of the forgotten is yours alone. Choose it on your account page.',
    },
  },
  // THE BACKROOMS: five page changes through links within a second lead to /level-0, a yellow
  // page with no way out but this missive (composables/unlocks/useBackrooms, pages/level-0).
  backrooms: {
    id: 'backrooms',
    label: 'THE BACKROOMS',
    file: 'backrooms.webp',
    how: 'First to move through the app so fast that they slipped out of it.',
    missive: {
      title: 'Unlocked: THE BACKROOMS',
      message: 'You clipped out of reality and landed in level 0: old carpet, humming lights, endless yellow. This message is your only way out. Take the icon with you, it is yours alone, and choose it on your account page.',
    },
  },
  // THE FOURTH WALL: 1 chat opened in 100 is one with Deadpool, who unlocks himself in a fake
  // terminal after three answers (utils/deadpool, composables/useChat, components/UI/DeadpoolTerminal).
  deadpool: {
    id: 'deadpool',
    label: 'THE FOURTH WALL',
    file: 'deadpool.webp',
    how: 'First to chat with someone who knew this was all just an app.',
    missive: {
      title: 'Unlocked: THE FOURTH WALL',
      message: 'He saw you. He told you none of this is real. Then he did your job for you. Rude, but effective: his icon is yours alone. Choose it on your account page, if you still believe in pages.',
    },
  },
  // FIRST TURN SOL RING: on the day's first visit, 1 in 100, your own picture is Sol Ring until you
  // change the page or go AWAY; clicking it unlocks (server/utils/solRing, composables/unlocks/useSolRing).
  solring: {
    id: 'solring',
    label: 'FIRST TURN SOL RING',
    file: 'solring.webp',
    how: 'First to notice what they were holding before their first turn, and play it.',
    missive: {
      title: 'Unlocked: FIRST TURN SOL RING',
      message: 'Your face was a Sol Ring for a moment, and you did not let it slip by. Everyone at the table groans. The icon is yours alone. Choose it on your account page.',
    },
  },
  // MANACRYPT: the first coin flip at a table (server/utils/manacrypt, from playTable's `roll`).
  manacrypt: {
    id: 'manacrypt',
    label: 'MANACRYPT',
    file: 'manacrypt.webp',
    how: 'First to flip a coin at the table.',
    missive: {
      title: 'Unlocked: MANACRYPT',
      message: 'Heads or tails, it does not matter: you were the first to flip a coin at the table. Somewhere a Mana Crypt nods approvingly. The icon is yours alone. Choose it on your account page.',
    },
  },
  // LLANOWAR ELVES: 1 cardpool in 150 shows a second green mana symbol among the colour filters;
  // clicking it unlocks (components/players/CardpoolFilters, server/utils/elves).
  elves: {
    id: 'elves',
    label: 'LLANOWAR ELVES',
    file: 'elves.webp',
    how: 'First to tap the green mana that should not have been there.',
    missive: {
      title: 'Unlocked: LLANOWAR ELVES',
      message: 'One green mana too many, and you were the one to tap it. Turn one, an elf, and the icon is yours alone. Choose it on your account page.',
    },
  },
  // HORNET QUEEN: 1 page load in 250 a hornet flies over the page; each one clicked becomes four;
  // at 300 the swarm is gone and it unlocks (components/UI/HornetSwarm, server/utils/hornet).
  hornet: {
    id: 'hornet',
    label: 'HORNET QUEEN',
    file: 'hornet.webp',
    how: 'First to swat one hornet so often that a swarm of three hundred came for them.',
    missive: {
      title: 'Unlocked: HORNET QUEEN',
      message: 'You swatted one hornet, and four came back. You kept swatting until three hundred filled the screen, and then the queen herself took notice. Her icon is yours alone. Choose it on your account page.',
    },
  },
  // ARCHAEOMANCER: 300 instant or sorcery copies in the cardpool (server/utils/urza.ts checkPool).
  mancer: {
    id: 'mancer',
    label: 'ARCHAEOMANCER',
    file: 'mancer.webp',
    how: 'First to own three hundred instants and sorceries in their cardpool.',
    missive: {
      title: 'Unlocked: ARCHAEOMANCER',
      message: 'Three hundred instants and sorceries, dug up and kept. Every spell you ever cast could come back now. The icon is yours alone. Choose it on your account page.',
    },
  },
  // LANDFALL: 16 lands under the player's control on the battlefield at once; handed out right
  // away (server/utils/boardUnlocks, IMMEDIATE_TABLE_UNLOCKS).
  taty: {
    id: 'taty',
    label: 'LANDFALL',
    file: 'taty.webp',
    how: 'First to control sixteen lands on the battlefield in a game.',
    missive: {
      title: 'Unlocked: LANDFALL',
      message: 'Sixteen lands on your battlefield, and every one of them a trigger waiting to happen. The icon is yours alone. Choose it on your account page.',
    },
  },
  // SOLEMN SIMULACRUM: last place in 30 league games (game rule in server/utils/gameUnlocks).
  sadrobot: {
    id: 'sadrobot',
    label: 'SOLEMN SIMULACRUM',
    file: 'sadrobot.webp',
    how: 'First to finish last in thirty league games.',
    missive: {
      title: 'Unlocked: SOLEMN SIMULACRUM',
      message: 'Thirty games in last place. You kept showing up anyway, ramping everyone else and drawing a card on your way out. The icon is yours alone. Choose it on your account page.',
    },
  },
  // I KNOW HOW IT ENDS: 5 cards or fewer left in the library during a game; handed out right away
  // (server/utils/boardUnlocks, IMMEDIATE_TABLE_UNLOCKS).
  thassa: {
    id: 'thassa',
    label: 'I KNOW HOW IT ENDS',
    file: 'thassa.webp',
    how: 'First to be down to five cards in their library during a game.',
    missive: {
      title: 'Unlocked: I KNOW HOW IT ENDS',
      message: 'Five cards left in your library, and you could see the bottom of it. Some call that losing, others call it a win condition. The icon is yours alone. Choose it on your account page.',
    },
  },
  // PLANESWALKING: cards from 12 different sets in the cardpool (server/utils/urza.ts checkPool).
  wanderer_2: {
    id: 'wanderer_2',
    label: 'PLANESWALKING',
    file: 'wanderer_2.webp',
    how: 'First to own cards from twelve different sets in their cardpool.',
    missive: {
      title: 'Unlocked: PLANESWALKING',
      message: 'Twelve sets, twelve planes, one cardpool. You have been around. The icon is yours alone. Choose it on your account page.',
    },
  },
  // THE UR-DRAGON: the colour rule fulfilled, all five colours across the commanders with enough
  // games (game rule in server/utils/gameUnlocks, `fiveColorPlayers`).
  urdragon: {
    id: 'urdragon',
    label: 'THE UR-DRAGON',
    file: 'urdragon.webp',
    how: 'First to cover all five colours with their commanders, as the colour rule asks.',
    missive: {
      title: 'Unlocked: THE UR-DRAGON',
      message: 'White, blue, black, red and green: your commanders have walked every colour of Magic. The first of all dragons approves. The icon is yours alone. Choose it on your account page.',
    },
  },
  // DEATH IS AN ART: present (seated or watching) at the game with the league's 111th elimination,
  // when it is recorded (game rule in server/utils/gameUnlocks; spectators from server/utils/jackson).
  bloodartist: {
    id: 'bloodartist',
    label: 'DEATH IS AN ART',
    file: 'bloodartist.webp',
    how: "First to witness the league's hundred-and-eleventh elimination.",
    missive: {
      title: 'Unlocked: DEATH IS AN ART',
      message: 'One hundred and eleven players have fallen in this league, and you were there to see the last of them go. A true connoisseur. The icon is yours alone. Choose it on your account page.',
    },
  },
  // DENIED: calling off a trade with cards on both sides (server/utils/denied, from the cancel endpoint).
  counterspell: {
    id: 'counterspell',
    label: 'DENIED',
    file: 'counterspell.webp',
    how: 'First to call off a trade in which both sides had cards.',
    missive: {
      title: 'Unlocked: DENIED',
      message: 'Cards on both sides of the table, a deal almost done, and you said no. Counterspell. The icon is yours alone. Choose it on your account page.',
    },
  },
  // I REMEMBER YOU: a card (by name) received in a trade that the player gave away in an earlier
  // one (server/utils/tradeUnlocks.ts firstReturnedCard).
  witness: {
    id: 'witness',
    label: 'I REMEMBER YOU',
    file: 'witness.webp',
    how: 'First to get a card back in a trade that they once traded away.',
    missive: {
      title: 'Unlocked: I REMEMBER YOU',
      message: 'You traded it away, and it found its way back to you. Some cards just know where they belong. The icon is yours alone. Choose it on your account page.',
    },
  },
  // DARK RITUAL: 400 basic Swamps tapped over the league's table games, read live
  // (server/utils/tallyUnlocks, `swampsTapped` from playTally tallyLandTap; game rule as fallback).
  darkritual: {
    id: 'darkritual',
    label: 'DARK RITUAL',
    file: 'darkritual.webp',
    how: 'First to tap 400 basic Swamps over the league\'s games.',
    missive: {
      title: 'Unlocked: DARK RITUAL',
      message: 'Four hundred Swamps tapped, and every drop of that black mana went somewhere dark. The icon is yours alone. Choose it on your account page.',
    },
  },
  // SKULLCLAMP: 444 creature tokens removed from the battlefield (deleted, or moved off it) over the
  // league's table games, read live (server/utils/tallyUnlocks, `tokensDeleted` from playTally).
  skullclamp: {
    id: 'skullclamp',
    label: 'SKULLCLAMP',
    file: 'skullclamp.webp',
    how: 'First to get rid of 444 creature tokens over the league\'s games.',
    missive: {
      title: 'Unlocked: SKULLCLAMP',
      message: 'Four hundred and forty-four creature tokens, gone. Hopefully you drew a card for each of them. The icon is yours alone. Choose it on your account page.',
    },
  },
  // DISPLACER KITTEN: one card from the battlefield into exile and back onto it, the third time in
  // one table game (server/utils/kitten, from moveCard; handed out at once).
  kitten: {
    id: 'kitten',
    label: 'DISPLACER KITTEN',
    file: 'kitten.webp',
    how: 'First to exile one card from the battlefield and bring it back three times in one game.',
    missive: {
      title: 'Unlocked: DISPLACER KITTEN',
      message: 'Now you see it, now you don\'t, now you see it again. Three times. The kitten approves. The icon is yours alone. Choose it on your account page.',
    },
  },
  // GODO, BANDIT WARLORD: a pile on the player's battlefield with a creature card and three
  // Equipment (server/utils/godo, after every table action; handed out at once).
  godo: {
    id: 'godo',
    label: 'GODO, BANDIT WARLORD',
    file: 'godo.webp',
    how: 'First to pile three Equipment together with a creature on their battlefield.',
    missive: {
      title: 'Unlocked: GODO, BANDIT WARLORD',
      message: 'One creature, three pieces of gear, all in one heap. Armed to the teeth and then some. The icon is yours alone. Choose it on your account page.',
    },
  },
  // CONSECRATED SPHINX: in a recorded four-player table game, more cards drawn than the three
  // opponents together (game rule, server/utils/gameUnlocks).
  sphinx: {
    id: 'sphinx',
    label: 'CONSECRATED SPHINX',
    file: 'sphinx.webp',
    how: 'First to draw more cards in a four-player game than their three opponents together.',
    missive: {
      title: 'Unlocked: CONSECRATED SPHINX',
      message: 'Your opponents drew a card, and you drew two. Then again. And again. More than the three of them together. The icon is yours alone. Choose it on your account page.',
    },
  },
  // CRATERHOOF BEHEMOTH: 10 creatures with power 5 or more under the player's control at once
  // (server/utils/boardUnlocks `creaturePower`; handed out at once).
  crater: {
    id: 'crater',
    label: 'CRATERHOOF BEHEMOTH',
    file: 'crater.webp',
    how: 'First to control ten creatures with power 5 or more at once.',
    missive: {
      title: 'Unlocked: CRATERHOOF BEHEMOTH',
      message: 'Ten creatures, each hitting for five or more. Nobody at that table is surviving the next attack. The icon is yours alone. Choose it on your account page.',
    },
  },
  // WHO THREW DAT POOP ON MAY?!: the first tomato (quick emote) thrown at another player at a
  // running table (server/utils/joff, from the play socket; handed out at once).
  joff: {
    id: 'joff',
    label: 'WHO THREW DAT POOP ON MAY?!',
    file: 'joff.webp',
    how: 'First to throw a tomato at another player during a game.',
    missive: {
      title: 'Unlocked: WHO THREW DAT POOP ON MAY?!',
      message: 'A tomato, straight at another player, in the middle of a game. Somewhere a little king is very upset. The icon is yours alone. Choose it on your account page.',
    },
  },
  // HIVEMIND: a game night the player proposed got two other players registered
  // (server/utils/hivemind, from the attendance endpoint).
  sliver: {
    id: 'sliver',
    label: 'HIVEMIND',
    file: 'sliver.webp',
    how: 'First to propose a game night that at least two other players signed up for.',
    missive: {
      title: 'Unlocked: HIVEMIND',
      message: 'You called, and the hive answered: two players and counting signed up for your game night. The icon is yours alone. Choose it on your account page.',
    },
  },
  // THE COLLECTOR: 1000 different cards (by name) in the player's cardpool (server/utils/urza.ts
  // `checkPool`, whenever the pool gains cards).
  ouphe: {
    id: 'ouphe',
    label: 'THE COLLECTOR',
    file: 'ouphe.webp',
    how: 'First to own 1000 different cards in their cardpool.',
    missive: {
      title: 'Unlocked: THE COLLECTOR',
      message: 'One thousand different cards, and not a single one you would part with. Probably. The icon is yours alone. Choose it on your account page.',
    },
  },
  // THE UNTOUCHABLE: life locked before anyone else changed it, and 20 life lost in that game
  // anyway (game rule, server/utils/gameUnlocks; `lifeLockedFirst` from playTally).
  phage: {
    id: 'phage',
    label: 'THE UNTOUCHABLE',
    file: 'phage.webp',
    how: 'First to lock their life before anyone else touched it, and still lose 20 life in that game.',
    missive: {
      title: 'Unlocked: THE UNTOUCHABLE',
      message: 'Nobody else was allowed near your life total, and still twenty points of it are gone. Untouchable, and yet. The icon is yours alone. Choose it on your account page.',
    },
  },
  // THE MANIAC: sole winner of a recorded table game with an empty library at its end
  // (end-board note, server/utils/boardUnlocks `endBoardNotes`).
  maniac: {
    id: 'maniac',
    label: 'THE MANIAC',
    file: 'themaniac.webp',
    how: 'First to win a game with no cards left in their library at the end.',
    missive: {
      title: 'Unlocked: THE MANIAC',
      message: 'Not a single card left to draw, and you won anyway. Absolutely unhinged. The icon is yours alone. Choose it on your account page.',
    },
  },
  // MAZE OF ITH: 500 turns taken over the league's table games (game rule, server/utils/gameUnlocks).
  maze: {
    id: 'maze',
    label: 'MAZE OF ITH',
    file: 'maze.webp',
    how: 'First to take 500 turns over the league\'s table games.',
    missive: {
      title: 'Unlocked: MAZE OF ITH',
      message: 'Five hundred turns, and you are still wandering these halls. Is there even a way out? The icon is yours alone. Choose it on your account page.',
    },
  },
  // YOU DIGGED TOO DEEP: the 50th Looster opened in the league (server/utils/balrog, after a
  // Looster is recorded or imported).
  balrog: {
    id: 'balrog',
    label: 'YOU DIGGED TOO DEEP',
    file: 'balrog.webp',
    how: 'First to open 50 Loosters.',
    missive: {
      title: 'Unlocked: YOU DIGGED TOO DEEP',
      message: 'Fifty Loosters opened. You dug and dug, and something down there woke up. The icon is yours alone. Choose it on your account page.',
    },
  },
  // YOU HAVE NO POWER HERE: "@sudo" sent in a chat window (components/UI/ChatWindow →
  // server/api/unlocks/theoden.post.ts).
  theoden: {
    id: 'theoden',
    label: 'YOU HAVE NO POWER HERE',
    file: 'theoden.webp',
    how: 'First to try @sudo in a chat.',
    missive: {
      title: 'Unlocked: YOU HAVE NO POWER HERE',
      message: 'You reached for root, and the chat said no. Nice try, though. The icon is yours alone. Choose it on your account page.',
    },
  },
  // ONE WITH NOTHING: 0 L-Points, an empty wantlist and no open trade, after a Looster and a
  // completed trade in the league (server/utils/nothing, from GET /api/l-points).
  nothing: {
    id: 'nothing',
    label: 'ONE WITH NOTHING',
    file: 'nothing.webp',
    how: 'First to be left with no L-Points, no wishes and no open trades after their first Looster and trade.',
    missive: {
      title: 'Unlocked: ONE WITH NOTHING',
      message: 'No L-Points, no wishes, no deals on the table. You have nothing, and nothing has you. The icon is yours alone. Choose it on your account page.',
    },
  },
  // TAKING A BREAK: AWAY for 7 minutes straight while seated at a running table
  // (server/utils/takingBreak, from the table's ping; handed out at once).
  break: {
    id: 'break',
    label: 'TAKING A BREAK',
    file: 'break.webp',
    how: 'First to step away for seven minutes straight in the middle of a game.',
    missive: {
      title: 'Unlocked: TAKING A BREAK',
      message: 'Seven minutes away from a running game. The others waited. Hopefully the snacks were worth it. The icon is yours alone. Choose it on your account page.',
    },
  },
  // SON OF ECTHELION: the league's 50th tomato thrown at a table (server/utils/denethor, counted
  // in the unlock's state).
  denethor: {
    id: 'denethor',
    label: 'SON OF ECTHELION',
    file: 'denethor.webp',
    how: 'First to throw the league\'s fiftieth tomato.',
    missive: {
      title: 'Unlocked: SON OF ECTHELION',
      message: 'Fifty tomatoes have flown across the league\'s tables, and yours was the fiftieth. Messy, but memorable. The icon is yours alone. Choose it on your account page.',
    },
  },
  // A NEW POWER IS RISING: three places up in the standings within one league day (game rule,
  // server/utils/gameUnlocks `risingPlayers`).
  saruman: {
    id: 'saruman',
    label: 'A NEW POWER IS RISING',
    file: 'saruman.webp',
    how: 'First to climb three places in the standings in a single day.',
    missive: {
      title: 'Unlocked: A NEW POWER IS RISING',
      message: 'Three places up the standings in a single day. The others will have to deal with you now. The icon is yours alone. Choose it on your account page.',
    },
  },
  // SO IT BEGINS: the first starting display chosen from the opening day (2027-01-09) on
  // (server/utils/soItBegins, from the initial-set choose endpoint).
  begins: {
    id: 'begins',
    label: 'SO IT BEGINS',
    file: 'theoden_2.webp',
    how: 'First to choose their starting display once the league\'s opening day had come.',
    missive: {
      title: 'Unlocked: SO IT BEGINS',
      message: 'The opening day has come, and you were the first to choose your display. The league is on. The icon is yours alone. Choose it on your account page.',
    },
  },
  // TIS BUT A SCRATCH: pressed "Finish game" for a table game recorded as a draw (shared 1st)
  // (server/utils/scratch, read off the table at recording).
  draw: {
    id: 'draw',
    label: 'TIS BUT A SCRATCH',
    file: 'draw.webp',
    how: 'First to finish a game at the table as a draw.',
    missive: {
      title: 'Unlocked: TIS BUT A SCRATCH',
      message: 'Nobody won, nobody lost, and you were the one to call it. Let\'s call it a draw. The icon is yours alone. Choose it on your account page.',
    },
  },
  // THE NEVERENDING STORY: a sole table win in a game that reached round 20 (game rule,
  // server/utils/gameUnlocks).
  fuchur: {
    id: 'fuchur',
    label: 'THE NEVERENDING STORY',
    file: 'fuchur.webp',
    how: 'First to win a game that went on for 20 turns or more.',
    missive: {
      title: 'Unlocked: THE NEVERENDING STORY',
      message: 'Twenty turns and more, and at the end of it all, the story was yours. The icon is yours alone. Choose it on your account page.',
    },
  },
  // WHAT ARE WE IF NOT SLAVES TO THIS TORMENT?: sitting down at a new table game after eight last
  // places in a row (server/utils/torment, from the play socket's launch).
  sylvanas_2: {
    id: 'sylvanas_2',
    label: 'WHAT ARE WE IF NOT SLAVES TO THIS TORMENT?',
    file: 'sylvanas_2.webp',
    how: 'First to sit down for another game after finishing last eight times in a row.',
    missive: {
      title: 'Unlocked: WHAT ARE WE IF NOT SLAVES TO THIS TORMENT?',
      message: 'Eight last places in a row, and still you sat down for another game. That is dedication. The icon is yours alone. Choose it on your account page.',
    },
  },
  // WOLOLO: a player takes commander damage from their own commander while you control it on your
  // battlefield (server/utils/wololo, from the damage action; handed out when the game is recorded).
  wololo: {
    id: 'wololo',
    label: 'WOLOLO',
    file: 'wololo.webp',
    how: 'First to hit a player with their own commander while it fights on your side.',
    missive: {
      title: 'Unlocked: WOLOLO',
      message: 'Their own commander, converted to your side, and turned against them. Wololo. The icon is yours alone. Choose it on your account page.',
    },
  },
  // BLOODY MARY!: "bloody mary" three times in a mirror match's public table chat, in one message or
  // the writer's messages in a row (server/utils/bloodyMary, from the play socket; handed out when
  // the game is recorded).
  mary: {
    id: 'mary',
    label: 'BLOODY MARY!',
    file: 'mary.webp',
    how: 'First to say "Bloody Mary" three times in a game\'s public chat while another player plays the same commander.',
    missive: {
      title: 'Unlocked: BLOODY MARY!',
      message: 'Facing your own commander across the table, you said her name three times. Bloody Mary answered. The icon is yours alone. Choose it on your account page.',
    },
  },
  // SALTY AS FUCK: the sole winner writes "ez" / "gg ez" in their comment on the game (GAME_RULES in
  // server/utils/gameUnlocks; handed out when the game is recorded).
  tergrid: {
    id: 'tergrid',
    label: 'SALTY AS FUCK',
    file: 'tergrid.webp',
    how: 'First to win a game alone and write "gg ez" (or just "ez") in its comment.',
    missive: {
      title: 'Unlocked: SALTY AS FUCK',
      message: 'You won, and then you wrote "ez" in the comment. Everyone at that table felt it. The icon is yours alone. Choose it on your account page.',
    },
  },
  // FIND YOUR 7 DRAGONBALLS: 7 different legendary Dragon creatures in the cardpool, each with a mythic
  // copy (server/utils/urza checkPool, whenever the pool gains cards).
  shenlong: {
    id: 'shenlong',
    label: 'FIND YOUR 7 DRAGONBALLS',
    file: 'shenlong.webp',
    how: 'First to own 7 different legendary Dragons as mythic rares.',
    missive: {
      title: 'Unlocked: FIND YOUR 7 DRAGONBALLS',
      message: 'Seven legendary Dragons, all mythic, all yours. The sky goes dark and Shenlong rises to grant your wish: this icon, yours alone. Choose it on your account page.',
    },
  },
  // OH MY GOD THEY KILLED KENNY: eliminated in five league games in a row, by five different players
  // (GAME_RULES in server/utils/gameUnlocks; handed out when the game is recorded).
  kenny: {
    id: 'kenny',
    label: 'OH MY GOD THEY KILLED KENNY',
    file: 'kenny.webp',
    how: 'First to be eliminated in five games in a row, each time by a different player.',
    missive: {
      title: 'Unlocked: OH MY GOD THEY KILLED KENNY',
      message: 'Five games, five different killers. You bastards! At least you came back every time. The icon is yours alone. Choose it on your account page.',
    },
  },
  // NO SECRET INGREDIENT: a sole table win without a rare or mythic ever on the stack or battlefield
  // (GAME_RULES in server/utils/gameUnlocks, from the `raresPlayed` tally; handed out when the game is recorded).
  panda: {
    id: 'panda',
    label: 'NO SECRET INGREDIENT',
    file: 'panda.webp',
    how: 'First to win a table game without ever playing a rare or mythic card.',
    missive: {
      title: 'Unlocked: NO SECRET INGREDIENT',
      message: 'Not one rare, not one mythic, and you still won. There is no secret ingredient. It\'s just you. The icon is yours alone. Choose it on your account page.',
    },
  },
  // IS MAYONNAISE AN INSTRUMENT?: three turns passed in a row having done nothing but draw (server/utils/mayonnaise,
  // from playTable applyTableAction; handed out at once).
  patrick: {
    id: 'patrick',
    label: 'IS MAYONNAISE AN INSTRUMENT?',
    file: 'patrick.webp',
    how: 'First to pass three turns in a row at the table having done nothing but draw cards.',
    missive: {
      title: 'Unlocked: IS MAYONNAISE AN INSTRUMENT?',
      message: 'Three turns. You drew, you passed, you drew, you passed. No, Patrick, mayonnaise is not an instrument. The icon is yours alone. Choose it on your account page.',
    },
  },
  // NOW WE SHALL HAVE PEACE: in a four-player table game, attack each of the three others in three of your
  // turns in a row, one per turn, and win alone (server/utils/napoleon marks the tally; GAME_RULES in
  // server/utils/gameUnlocks hands it out when the game is recorded).
  napoleon: {
    id: 'napoleon',
    label: 'NOW WE SHALL HAVE PEACE',
    file: 'napoleon.webp',
    how: 'First to attack each of the other three players of a four-player game in three turns in a row, one per turn, and win it.',
    missive: {
      title: 'Unlocked: NOW WE SHALL HAVE PEACE',
      message: 'One campaign a turn, three opponents, three turns, and the whole table conquered. Now you shall have peace. The icon is yours alone. Choose it on your account page.',
    },
  },
  // PEACE WAS NEVER AN OPTION: in a four-player table game, attack all three others in one turn and win alone
  // before that turn is passed (server/utils/napoleon marks the tally; GAME_RULES in server/utils/gameUnlocks).
  goose: {
    id: 'goose',
    label: 'PEACE WAS NEVER AN OPTION',
    file: 'goose.webp',
    how: 'First to attack all three other players of a four-player game in one turn and win the game in that same turn.',
    missive: {
      title: 'Unlocked: PEACE WAS NEVER AN OPTION',
      message: 'Everyone at once, in one turn, and nobody got another. Honk. The icon is yours alone. Choose it on your account page.',
    },
  },
  // TRAININGS DUMMY: at a four-player table, attacked by each of the three others (and only you) in their turns
  // between two of yours (server/utils/dummy, from playTally; handed out at once).
  dummy: {
    id: 'dummy',
    label: 'TRAININGS DUMMY',
    file: 'dummy.webp',
    how: 'First to be attacked by each of the three other players of a four-player game, one after another, in one round, and by nobody else.',
    missive: {
      title: 'Unlocked: TRAININGS DUMMY',
      message: 'One round, three opponents, and every single one of them came for you alone. You took it like a true dummy. The icon is yours alone. Choose it on your account page.',
    },
  },
  // ONE PUNCH MEN: a creature with 40 power on the battlefield, counters, piled Equipment and areas
  // included (server/utils/saitama, after every table action; handed out at once).
  saitama: {
    id: 'saitama',
    label: 'ONE PUNCH MEN',
    file: 'saitama.webp',
    how: 'First to have a creature with 40 power on the battlefield.',
    missive: {
      title: 'Unlocked: ONE PUNCH MEN',
      message: 'Forty power. One punch is all it takes. OK. The icon is yours alone. Choose it on your account page.',
    },
  },
  // OKO, THIEF OF CROWNS: control an Elk creature on the battlefield, tokens included (server/utils/boardUnlocks,
  // noted at the table, handed out when the game is recorded).
  oko: {
    id: 'oko',
    label: 'OKO, THIEF OF CROWNS',
    file: 'oko.webp',
    how: 'First to control an Elk creature on the battlefield, tokens included.',
    missive: {
      title: 'Unlocked: OKO, THIEF OF CROWNS',
      message: 'Whatever it was before, it is an Elk now, and it is yours. Oko would be proud. The icon is yours alone. Choose it on your account page.',
    },
  },
  // SOVEREIGN OF THE SEAS: a Kraken, a Leviathan and a Serpent creature on your battlefield at once
  // (server/utils/boardUnlocks `coversSeas`; handed out at once).
  kiora: {
    id: 'kiora',
    label: 'SOVEREIGN OF THE SEAS',
    file: 'kiora.webp',
    how: 'First to control a Kraken, a Leviathan and a Serpent creature on the battlefield at the same time.',
    missive: {
      title: 'Unlocked: SOVEREIGN OF THE SEAS',
      message: 'Kraken, Leviathan and Serpent, all answering to you at once. The seas are yours to command. The icon is yours alone. Choose it on your account page.',
    },
  },
  // STATISTICALLY IMPROBABLE: five coin flips in a row at the table with the same result, within an hour
  // (server/utils/improbable, from the `roll` action; handed out at once).
  zarek: {
    id: 'zarek',
    label: 'STATISTICALLY IMPROBABLE',
    file: 'zarek.webp',
    how: 'First to flip a coin at the table five times in a row within an hour and get the same result every time.',
    missive: {
      title: 'Unlocked: STATISTICALLY IMPROBABLE',
      message: 'Five flips, five times the same side. One in sixteen, and it happened to you. The icon is yours alone. Choose it on your account page.',
    },
  },
  // GONTI, LORD OF LUXURY: at a four-player table, a card of each of the three others on your battlefield under
  // your control (server/utils/boardUnlocks; noted at the table, handed out when the game is recorded).
  gonti: {
    id: 'gonti',
    label: 'GONTI, LORD OF LUXURY',
    file: 'gonti.webp',
    how: 'First to control a permanent card of each of the three other players of a four-player game at the same time.',
    missive: {
      title: 'Unlocked: GONTI, LORD OF LUXURY',
      message: 'Something from every one of them, all on your side of the table. Gonti approves of your taste. The icon is yours alone. Choose it on your account page.',
    },
  },
  // DUNGEONS AND DRAGONS: the first d20 rolled at a table while the game runs (server/utils/manacrypt, from the
  // `roll` action; handed out at once).
  dnd: {
    id: 'dnd',
    label: 'DUNGEONS AND DRAGONS',
    file: 'dnd.webp',
    how: 'First to roll a d20 at the table during a game.',
    missive: {
      title: 'Unlocked: DUNGEONS AND DRAGONS',
      message: 'You rolled the d20 before anyone else did. Roll for initiative! The icon is yours alone. Choose it on your account page.',
    },
  },
  // SCHMENDRICK, THE WIZARD: control a Unicorn creature on the battlefield, tokens included (server/utils/boardUnlocks,
  // noted at the table, handed out when the game is recorded).
  schmendrick: {
    id: 'schmendrick',
    label: 'SCHMENDRICK, THE WIZARD',
    file: 'schmendrick.webp',
    how: 'First to control a Unicorn creature on the battlefield, tokens included.',
    missive: {
      title: 'Unlocked: SCHMENDRICK, THE WIZARD',
      message: 'A unicorn, on your battlefield, under your control. Most magicians never even see one. The icon is yours alone. Choose it on your account page.',
    },
  },
  // RED BULL: finish last in a game won by a player with a Unicorn commander (GAME_RULES in server/utils/gameUnlocks;
  // handed out when the game is recorded).
  redbull: {
    id: 'redbull',
    label: 'RED BULL',
    file: 'redbull.webp',
    how: 'First to finish last in a game won by a player whose commander is a Unicorn.',
    missive: {
      title: 'Unlocked: RED BULL',
      message: 'A unicorn won, and you came in last. The Red Bull got you. The icon is yours alone. Choose it on your account page.',
    },
  },
  // NARSET, ENLIGHTENED MASTER: 15 different instant or sorcery cards put onto the stack in one table game
  // (server/utils/narset, from moveCard; handed out at once).
  narset: {
    id: 'narset',
    label: 'NARSET, ENLIGHTENED MASTER',
    file: 'narset.webp',
    how: 'First to put 15 different instant or sorcery cards onto the stack in one game.',
    missive: {
      title: 'Unlocked: NARSET, ENLIGHTENED MASTER',
      message: 'Fifteen instants and sorceries on the stack in a single game. Enlightenment comes one spell at a time. The icon is yours alone. Choose it on your account page.',
    },
  },
  // WELCOME TO THE FAMILY: control another player's Vampire creature while your commander is a Vampire creature
  // (server/utils/boardUnlocks; noted at the table, handed out when the game is recorded).
  olivia: {
    id: 'olivia',
    label: 'WELCOME TO THE FAMILY',
    file: 'olivia.webp',
    how: 'First to control another player\'s Vampire creature while playing a Vampire commander.',
    missive: {
      title: 'Unlocked: WELCOME TO THE FAMILY',
      message: 'One of their Vampires now answers to yours. Blood is thicker than loyalty. Welcome to the family. The icon is yours alone. Choose it on your account page.',
    },
  },
  // LORD SKITTER: 20 Rat creatures on your battlefield at once, tokens included (server/utils/boardUnlocks;
  // noted at the table, handed out when the game is recorded).
  skitter: {
    id: 'skitter',
    label: 'LORD SKITTER',
    file: 'skitter.webp',
    how: 'First to control 20 Rat creatures on the battlefield at the same time, tokens included.',
    missive: {
      title: 'Unlocked: LORD SKITTER',
      message: 'Twenty rats and counting, all of them yours. The sewers have a new lord. The icon is yours alone. Choose it on your account page.',
    },
  },
  // Numbers 188 to 195 were held free on the user's word so YARGLE AND MUTANI is 196; 188 to 192 are filled now.
  // YOUR BODY IS BROKEN (number 188, was placeholder slot_188): eliminated by another player 60 times over the
  // league's games (server/utils/gameUnlocks, handed out when the game is recorded).
  broken: {
    id: 'broken',
    label: 'YOUR BODY IS BROKEN',
    file: 'broken.webp',
    how: 'First to be eliminated by an opponent 60 times.',
    missive: {
      title: 'Unlocked: YOUR BODY IS BROKEN',
      message: 'Sixty times knocked out by someone else, and you still sit down for the next game. Your body is broken, your spirit is not. The icon is yours alone. Choose it on your account page.',
    },
  },
  // SHELOB (number 189, was placeholder slot_189): a Spider creature card (no token) on the battlefield, for its
  // owner (server/utils/boardUnlocks; handed out at once).
  shelob: {
    id: 'shelob',
    label: 'SHELOB',
    file: 'shelob.webp',
    how: 'First to put a Spider creature card onto the battlefield.',
    missive: {
      title: 'Unlocked: SHELOB',
      message: 'Eight legs, many eyes, and it is yours. Something old and hungry has crawled out of the dark onto your battlefield. The icon is yours alone. Choose it on your account page.',
    },
  },
  // HARMLESS OFFERING (number 190, was placeholder slot_190): the card scanner is sure of a card whose front face
  // is a Cat creature (server/api/unlocks/scanned.post.ts).
  kitten_2: {
    id: 'kitten_2',
    label: 'HARMLESS OFFERING',
    file: 'kitten_2.webp',
    how: 'First to scan a Cat creature card with the card scanner.',
    missive: {
      title: 'Unlocked: HARMLESS OFFERING',
      message: 'You scanned a cat. It looked harmless. It always does. The icon is yours alone. Choose it on your account page.',
    },
  },
  // ROAR OF THE WORLD (number 191, was placeholder slot_191): one of the player's own commanders on the
  // battlefield as a Cat creature (server/utils/boardUnlocks; noted at the table, handed out when the game is recorded).
  arahbo: {
    id: 'arahbo',
    label: 'ROAR OF THE WORLD',
    file: 'ahrabo.webp',
    how: 'First to put a Cat commander onto the battlefield.',
    missive: {
      title: 'Unlocked: ROAR OF THE WORLD',
      message: 'Your Cat commander stepped onto the battlefield and the whole table heard it roar. The icon is yours alone. Choose it on your account page.',
    },
  },
  // THE EYE UPON YOU (number 192, was placeholder slot_192): the player's profile opened by every other active
  // player, across visits; goes to the profile's owner (composables/unlocks/useSauron → server/api/unlocks/spotted.post.ts,
  // kept in state.viewedBy.<profile's nameKey>).
  spotted: {
    id: 'spotted',
    label: 'THE EYE UPON YOU',
    file: 'spotted.webp',
    how: 'First whose profile every other active player has looked at.',
    missive: {
      title: 'Unlocked: THE EYE UPON YOU',
      message: 'Every single one of them has come by to look at your profile. You felt their eyes, one after another. The icon is yours alone. Choose it on your account page.',
    },
  },
  // THE SPIRIT DRAGON (number 193, was placeholder slot_193): a sole win with a colorless commander against
  // opponents whose commanders together hold all five colours (server/utils/gameUnlocks, at recording).
  ugin: {
    id: 'ugin',
    label: 'THE SPIRIT DRAGON',
    file: 'ugin.webp',
    how: 'First to win with a colorless commander against opponents whose commanders hold all five colors together.',
    missive: {
      title: 'Unlocked: THE SPIRIT DRAGON',
      message: 'All five colours stood against you, and your colorless commander won anyway. Ugin sees no colour, only power. The icon is yours alone. Choose it on your account page.',
    },
  },
  // NIGHTMARE WEAVER (number 194, was placeholder slot_194): at night, now and then one game of the game list shows
  // Ashiok instead of its winning commander; clicking it (composables/unlocks/useNightmare, server/utils/ashiok).
  ashiok: {
    id: 'ashiok',
    label: 'NIGHTMARE WEAVER',
    file: 'ashiok.webp',
    how: 'First to open a game whose winner wore a stranger\'s face in the middle of the night.',
    missive: {
      title: 'Unlocked: NIGHTMARE WEAVER',
      message: 'You looked closer at a face that did not belong there, and the dark looked back. Sweet dreams. The icon is yours alone. Choose it on your account page.',
    },
  },
  // WHAT COULD POSSIBLY GO WRONG? (number 195, was placeholder slot_195, the last one): a sole table win after
  // 3 mulligans or more (server/utils/gameUnlocks, the saved `mulligans`; handed out when the game is recorded).
  tibalt: {
    id: 'tibalt',
    label: 'WHAT COULD POSSIBLY GO WRONG?',
    file: 'tibalt.webp',
    how: 'First to win a game after taking three mulligans.',
    missive: {
      title: 'Unlocked: WHAT COULD POSSIBLY GO WRONG?',
      message: 'Three mulligans, four shuffled hands, and you won anyway. Tibalt is grinning. The icon is yours alone. Choose it on your account page.',
    },
  },
  // YARGLE AND MUTANI (number 196): a creature you control at exactly 19/6 (base, counters, areas; server/utils/yargle,
  // after every table action; noted at the table, handed out when the game is recorded).
  yargle: {
    id: 'yargle',
    label: 'YARGLE AND MUTANI',
    file: 'yargl.webp',
    how: 'First to control a creature that is exactly 19/6.',
    missive: {
      title: 'Unlocked: YARGLE AND MUTANI',
      message: 'Exactly 19/6. Not 20, not 18. Yargle would be proud of you, and Mutani too. The icon is yours alone. Choose it on your account page.',
    },
  },
  // SURVIVAL OF THE FITTEST (number 197, at the end: no placeholder left): creatures you control with 100 power
  // together (base, counters, areas; server/utils/vorinclex, after every table action; noted at the table, handed
  // out when the game is recorded).
  vorinclex: {
    id: 'vorinclex',
    label: 'SURVIVAL OF THE FITTEST',
    file: 'vorinclex.webp',
    how: 'First to control creatures with a total power of 100.',
    missive: {
      title: 'Unlocked: SURVIVAL OF THE FITTEST',
      message: 'A hundred power on your side of the table at once. Only the strongest survive, and right now that is you. The icon is yours alone. Choose it on your account page.',
    },
  },
  // HEAVEN IS A PLACE ON EARTH (number 198): 7 Angel creatures on your battlefield at once, tokens included
  // (server/utils/boardUnlocks; handed out at once).
  serra: {
    id: 'serra',
    label: 'HEAVEN IS A PLACE ON EARTH',
    file: 'serra.webp',
    how: 'First to control 7 Angel creatures at the same time.',
    missive: {
      title: 'Unlocked: HEAVEN IS A PLACE ON EARTH',
      message: 'Seven angels on your side of the table at once. Heaven has come down to earth, and it answers to you. The icon is yours alone. Choose it on your account page.',
    },
  },
  // NOTHING GOES TO WASTE (number 199): a creature, an artifact, an enchantment and a land card brought from your own
  // graveyard onto the battlefield in one table game (server/utils/muldrotha, from moveCard; handed out at once).
  muldrotha: {
    id: 'muldrotha',
    label: 'NOTHING GOES TO WASTE',
    file: 'muldrotha.webp',
    how: 'First to bring a creature, an artifact, an enchantment and a land from their graveyard onto the battlefield in one game.',
    missive: {
      title: 'Unlocked: NOTHING GOES TO WASTE',
      message: 'A creature, an artifact, an enchantment and a land, all back from your graveyard in one game. Muldrotha would be proud. The icon is yours alone. Choose it on your account page.',
    },
  },  // CLEVER GIRL (number 200): eliminate a player whose commander is a Human creature while your commander is a
  // Dinosaur creature (server/utils/gameUnlocks, at recording).
  clevergirl: {
    id: 'clevergirl',
    label: 'CLEVER GIRL',
    file: 'clevergirl.webp',
    how: 'First to eliminate a player with a Human commander while playing a Dinosaur commander.',
    missive: {
      title: 'Unlocked: CLEVER GIRL',
      message: 'They never saw it coming from the side. Your Dinosaur hunted down their Human. Clever girl. The icon is yours alone. Choose it on your account page.',
    },
  },
  // THIS ISN'T EVEN MY FINAL FORM (number 201): your commander arriving on the battlefield for the sixth time in one
  // table game, from any zone (server/utils/goku, from moveCard; noted at the table, handed out when the game is recorded).
  goku: {
    id: 'goku',
    label: 'THIS ISN\'T EVEN MY FINAL FORM',
    file: 'goku.webp',
    how: 'First to see their commander enter the battlefield for the sixth time in one game.',
    missive: {
      title: 'Unlocked: THIS ISN\'T EVEN MY FINAL FORM',
      message: 'Six times onto the battlefield in one game, and it keeps coming back stronger. This isn\'t even its final form. The icon is yours alone. Choose it on your account page.',
    },
  },
  // IT BELONGS IN A MUSEUM (number 202): the card scanner is sure of a printing released before 2010
  // (server/api/unlocks/scanned.post.ts).
  indy: {
    id: 'indy',
    label: 'IT BELONGS IN A MUSEUM',
    file: 'indy.webp',
    how: 'First to scan a card printed before 2010 with the card scanner.',
    missive: {
      title: 'Unlocked: IT BELONGS IN A MUSEUM',
      message: 'You dug up a card older than 2010 and put it under the scanner. That belongs in a museum. The icon is yours alone. Choose it on your account page.',
    },
  },
  // THE RACE (number 203): a Vehicle among the cards you attack an opponent with (the attack action, A;
  // server/utils/playTable; handed out at once).
  anakin: {
    id: 'anakin',
    label: 'THE RACE',
    file: 'anakin.webp',
    how: 'First to attack an opponent with a Vehicle.',
    missive: {
      title: 'Unlocked: THE RACE',
      message: 'You climbed into a Vehicle and went straight for an opponent. Now this is podracing. The icon is yours alone. Choose it on your account page.',
    },
  },
  // TASK FAILED SUCCESSFULLY (number 204): a sole table win with the fewest cards drawn, lands played and life
  // gained of the game, ties included (server/utils/gameUnlocks, at recording).
  bean: {
    id: 'bean',
    label: 'TASK FAILED SUCCESSFULLY',
    file: 'bean.webp',
    how: 'First to win a game having drawn the fewest cards, played the fewest lands and gained the least life.',
    missive: {
      title: 'Unlocked: TASK FAILED SUCCESSFULLY',
      message: 'Fewest cards drawn, fewest lands played, least life gained, and somehow you won. Task failed successfully. The icon is yours alone. Choose it on your account page.',
    },
  },  // THE DAVINCI CODE (number 205): decks in your cardpool with 1, 2, 3, 4, 5, 8, 13, 21 and 34 cards besides the
  // commanders (the deck builder's "n / 99"), checked when a deck is saved (server/utils/davinci).
  davinci: {
    id: 'davinci',
    label: 'THE DAVINCI CODE',
    file: 'fibonacci.webp',
    how: 'First to have decks with 1, 2, 3, 4, 5, 8, 13, 21 and 34 cards of 99 in their cardpool.',
    missive: {
      title: 'Unlocked: THE DAVINCI CODE',
      message: 'One, two, three … thirty-four. Your decks spell out a code only the chosen few can read. The icon is yours alone. Choose it on your account page.',
    },
  },
  // THE KONAMI CODE (number 206): up up down down left right left right B A typed on the dashboard within a minute
  // (composables/unlocks/useKonami → server/api/unlocks/konami.post.ts).
  konami: {
    id: 'konami',
    label: 'THE KONAMI CODE',
    file: 'contra.webp',
    how: 'First to enter an old, secret code on the dashboard.',
    missive: {
      title: 'Unlocked: THE KONAMI CODE',
      message: 'Up, up, down, down, left, right, left, right, B, A. Thirty extra lives granted. The icon is yours alone. Choose it on your account page.',
    },
  },
  // CORRUPTED DATA (number 207): /cardpool scrolled to the bottom and back to the top, unfiltered, while the league's
  // cards number 600 different ones or more (pages/cardpool → server/api/unlocks/missingno.post.ts).
  missingno: {
    id: 'missingno',
    label: 'CORRUPTED DATA',
    file: 'missingno.webp',
    how: 'First to scroll all the way through the league\'s cards and back, once there are 600 different ones.',
    missive: {
      title: 'Unlocked: CORRUPTED DATA',
      message: 'Down to the last card and all the way back up. Somewhere in between, something glitched into your collection. The icon is yours alone. Choose it on your account page.',
    },
  },
  // DIRECTIVE? (number 208): filters on your own cardpool that leave no card (components/players/CardpoolPanel →
  // server/api/unlocks/walle.post.ts).
  walle: {
    id: 'walle',
    label: 'DIRECTIVE?',
    file: 'walle.webp',
    how: 'First to filter their own cardpool down to nothing.',
    missive: {
      title: 'Unlocked: DIRECTIVE?',
      message: 'You searched your cardpool and found nothing at all. An empty world, waiting for a little robot to clean it up. The icon is yours alone. Choose it on your account page.',
    },
  },
  // RIDDLES IN THE DARK (number 209): a riddle missive, now and then on the rules pages; clicking it, the answer
  // typed in (composables/unlocks/useRiddle, components/UI/Notifications → server/utils/riddles).
  riddles: {
    id: 'riddles',
    label: 'RIDDLES IN THE DARK',
    file: 'riddles.webp',
    how: 'First to answer the riddle in the dark.',
    missive: {
      title: 'Unlocked: RIDDLES IN THE DARK',
      message: 'Teeth! Of course. You answered the riddle in the dark, and you keep your precious. The icon is yours alone. Choose it on your account page.',
    },
  },
  // LAVA AXE (number 210): "lava axe" searched in your own cardpool (composables/unlocks/useCardSearchUnlocks →
  // server/api/unlocks/cardsearch.post.ts).
  lava: {
    id: 'lava',
    label: 'LAVA AXE',
    file: 'lava.webp',
    how: 'First to search their own cardpool for the most famous five damage in the game.',
    missive: {
      title: 'Unlocked: LAVA AXE',
      message: 'Five damage to the face, the good old way. You went looking for a Lava Axe in your own cardpool. The icon is yours alone. Choose it on your account page.',
    },
  },
  // THE KILLING JOKE (number 211): @rofl in Fblthp's chat, the chat kept open through 10 of his laughs
  // (composables/useChat `laughWithFblthp` → server/api/unlocks/joker.post.ts).
  joker: {
    id: 'joker',
    label: 'THE KILLING JOKE',
    file: 'joker.webp',
    how: 'First to make Fblthp laugh until he can\'t stop.',
    missive: {
      title: 'Unlocked: THE KILLING JOKE',
      message: 'You told Fblthp a joke and stayed while he laughed and laughed. Why so serious? The icon is yours alone. Choose it on your account page.',
    },
  },
  // OPPOSITION AGENT (number 212): 41 library searches over the league's table games (server/utils/tallyUnlocks,
  // read live; the game rule in server/utils/gameUnlocks as the fallback; handed out at once).
  opposition: {
    id: 'opposition',
    label: 'OPPOSITION AGENT',
    file: 'opposition.webp',
    how: 'First to search their library 41 times over the league\'s games.',
    missive: {
      title: 'Unlocked: OPPOSITION AGENT',
      message: 'Forty-one times through your library. By now you know every card in there, and so does the Opposition Agent. The icon is yours alone. Choose it on your account page.',
    },
  },
  // THE IDIOT SANDWICH (number 213): "toast" or "bread" searched in a cardpool (composables/unlocks/useCardSearchUnlocks →
  // server/api/unlocks/cardsearch.post.ts).
  idiot: {
    id: 'idiot',
    label: 'THE IDIOT SANDWICH',
    file: 'idiot.webp',
    how: 'First to look for something to eat in the cardpool.',
    missive: {
      title: 'Unlocked: THE IDIOT SANDWICH',
      message: 'You searched a cardpool for bread. What are you? An idiot sandwich. The icon is yours alone. Choose it on your account page.',
    },
  },
  // THE STANLEY PARABLE (number 214): 1 in 100 app loads, the Narrator's chat leads the player to the statistics,
  // their profile and their cardpool, where a yellow line through the cards has to be followed
  // (composables/unlocks/useStanley, components/UI/StanleyTrail → server/utils/stanley).
  stanley: {
    id: 'stanley',
    label: 'THE STANLEY PARABLE',
    file: 'stanley.webp',
    how: 'First to do exactly what the Narrator said, all the way to the end of the line.',
    missive: {
      title: 'Unlocked: THE STANLEY PARABLE',
      message: 'You went where you were told, admired yourself and followed the line without a single wrong step. The Narrator is almost proud of you. The icon is yours alone. Choose it on your account page.',
    },
  },
  // MUST BE NICE (number 215): every other active player owns an unlock, this player none; checked after
  // every unlock handed out (server/utils/unlocks `checkSquidward`).
  squidward: {
    id: 'squidward',
    label: 'MUST BE NICE',
    file: 'squidward.webp',
    how: 'The last player without an unlock, once everyone else has one.',
    missive: {
      title: 'Unlocked: MUST BE NICE',
      message: 'Everybody else found something. Everybody. Must be nice. Well, now you have one too, and nobody else ever will. The icon is yours alone. Choose it on your account page.',
    },
  },
  // LET THE RIGHT ONE IN (number 216): at night Vlad asks for an invitation in the chat; on his fake profile,
  // Thirst for Discovery in his cardpool (composables/unlocks/useVlad, utils/vlad → server/utils/vlad).
  dracula: {
    id: 'dracula',
    label: 'LET THE RIGHT ONE IN',
    file: 'dracula.webp',
    how: 'First to check out the new player before letting him in.',
    missive: {
      title: 'Unlocked: LET THE RIGHT ONE IN',
      message: 'A new player at night, asking to be invited? You looked him up first, found what he thirsts for and kept the door shut. The icon is yours alone. Choose it on your account page.',
    },
  },
  // THE GREAT DISTORTION (number 217): 1 app load in 100, letters of KOZILEK go missing from the app, one more
  // per page change; "kozilek" typed into the black box (composables/unlocks/useKozilek, components/UI/KozilekDistortion
  // → server/utils/kozilek).
  kozilek: {
    id: 'kozilek',
    label: 'THE GREAT DISTORTION',
    file: 'kozilek.webp',
    how: 'First to name what was eating the letters.',
    missive: {
      title: 'Unlocked: THE GREAT DISTORTION',
      message: 'Letter after letter vanished, and you spoke the name of what took them. Reality is whole again. Mostly. The icon is yours alone. Choose it on your account page.',
    },
  },
  // WHY CAN'T YOU BE NORMAL?! (number 218): 1 app load in 100, his verses fill text fields; focusing one brings
  // him, and three minutes of not clicking him claim it (composables/unlocks/useBabadook, components/UI/Babadook →
  // server/utils/babadook).
  babadook: {
    id: 'babadook',
    label: 'WHY CAN\'T YOU BE NORMAL?!',
    file: 'babadook.webp',
    how: 'First to let the Babadook follow them around without giving in.',
    missive: {
      title: 'Unlocked: WHY CAN\'T YOU BE NORMAL?!',
      message: 'He knocked, he followed, he waited for you to look at him. You did not. The more you deny, the stronger... well, not this time. The icon is yours alone. Choose it on your account page.',
    },
  },
  // THE QUIET PLACE (number 219): 1 in 100 on an app load or page change with another player online, their chat
  // seemingly asks not to be answered, then begs for an answer; none at all claims it (composables/unlocks/useQuiet →
  // server/utils/quiet).
  quiet: {
    id: 'quiet',
    label: 'THE QUIET PLACE',
    file: 'quiet.webp',
    how: 'First to keep quiet when it mattered.',
    missive: {
      title: 'Unlocked: THE QUIET PLACE',
      message: 'It asked, it begged, it wanted a single dot. You did not make a sound. Whatever it was, it is still out there. The icon is yours alone. Choose it on your account page.',
    },
  },
}

export const UNLOCK_IDS = Object.keys(UNLOCKS) as UnlockId[]
/** Every unlock that can be found: the registry without its placeholders. For counts and lists (picker, /unlocks). */
export const FINDABLE_IDS = UNLOCK_IDS.filter(id => !UNLOCKS[id].placeholder)

/**
 * Unlocks with a number of their own (the user's choice), though they keep their place in the
 * priority order: IN THE BEGINNING... is 0, SOLEMN SIMULACRUM is 301.
 */
const FIXED_NUMBERS: Partial<Record<UnlockId, number>> = { richard: 0, sadrobot: 301 }

/** The registry without them: an unlock's number is its place in this, from 1. */
const NUMBERED_IDS = UNLOCK_IDS.filter(id => FIXED_NUMBERS[id] === undefined)

/**
 * An unlock's number as players see it (picker, Alt hover card): its place in the registry from 1,
 * skipping those with a fixed number. So nothing before them changes, and the unlock added after
 * one is the next number, without a gap.
 */
export function unlockNumber(id: UnlockId) {
  return FIXED_NUMBERS[id] ?? NUMBERED_IDS.indexOf(id) + 1
}

export function isUnlockId(value: unknown): value is UnlockId {
  return typeof value === 'string' && Object.hasOwn(UNLOCKS, value)
}

/** The one login that may open /admin/unlocks and edit the unlocks' texts (the user's choice). */
export const UNLOCK_EDITOR = 'birt'
export const isUnlockEditor = (user: string | null | undefined) => (user ?? '').trim().toLowerCase() === UNLOCK_EDITOR

/** The texts of an unlock the editor can change on /admin/unlocks (stored as overrides of the registry, server/utils/unlockTexts). */
export const UNLOCK_TEXT_FIELDS = ['label', 'how', 'missiveTitle', 'missiveMessage', 'testNote'] as const
export type UnlockTextField = typeof UNLOCK_TEXT_FIELDS[number]
export type UnlockTexts = Record<UnlockTextField, string>
/** Longest text each field takes. */
export const UNLOCK_TEXT_MAX: Record<UnlockTextField, number> = { label: 80, how: 300, missiveTitle: 120, missiveMessage: 1000, testNote: 2000 }

/**
 * One unlock on /admin/unlocks (GET /api/admin/unlocks; PUT /api/admin/unlocks/:id answers with it too).
 * The texts as they are now (edited, or the registry's), `defaults` as the registry has them; `testNote`
 * is the German test description (server/utils/unlockTestNotes), `group` its area (a key of `groups`).
 */
export interface AdminUnlockEntry extends UnlockTexts {
  id: UnlockId
  number: number
  file: string
  group: string
  /** Quick to test (from the test list). */
  quick: boolean
  /** Ticked as tested by the editor. */
  tested: boolean
  defaults: UnlockTexts
  /** Who found it (internal name) and when (ISO); null while nobody has. */
  ownerName: string | null
  unlockedAt: string | null
}
export interface AdminUnlockList { groups: Record<string, string>, entries: AdminUnlockEntry[] }
/** PUT /api/admin/unlocks/:id: the fields to change; an empty text (or the default) goes back to the registry's. */
export type AdminUnlockUpdate = Partial<UnlockTexts> & { tested?: boolean }

/** An unlock somebody found (GET /api/unlocks/found, the /unlocks page). Unfound ones are never sent. */
export interface FoundUnlock {
  id: UnlockId
  /** The finder, as the league spells their name (internal name). */
  ownerName: string
  /** ISO time; null for unlocks found before the time was kept. */
  unlockedAt: string | null
}

/** The signed-in player's unlocks (GET /api/unlocks). */
export interface UnlockStatus {
  /** Unlocks they own. */
  owned: UnlockId[]
  /** Unlocks anybody owns: gone for everyone else. Kept current by the `unlock.found` event. */
  found: UnlockId[]
  /** The icon they show, '' for their own portrait. */
  icon: UnlockId | ''
  /** Tom: 'host' while he waits for them tonight, 'friend' once they accepted him. */
  tom: 'host' | 'friend' | null
  /** Until when (ms) their icon cannot be changed (NAZGUL); missing when it can. */
  iconLockedUntil?: number
  /** Who kept the One Ring (NAZGUL's owner, internal name): a ring after their name on player cards. */
  ringBearer?: string | null
  /** THE FORGOTTEN KING: the player the app has forgotten right now (internal name), if any. */
  forgottenKing?: string | null
}
