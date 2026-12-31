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

export type UnlockId = 'tom' | 'sniper' | 'gimli' | 'vegeta' | 'fuuu' | 'krabs' | 'trek_1' | 'trek_2' | 'data' | 'time' | 'brute' | 'ash' | 'mirror' | 'gollum' | 'forrest' | 'bugsbunny' | 'robinhood' | 'homer' | 'thisisfine' | 'gandalf' | 'spongebob' | 'rick' | 'shrek' | 'keanu' | 'rick_2' | 'jace' | 'liliana' | 'chandra' | 'nissa' | 'clippy' | 'gideon' | 'ajani' | 'teferi' | 'nicol' | 'emrakul' | 'garruk' | 'edgar' | 'sorin' | 'karn' | 'aminatou' | 'atraxa' | 'fortytwo' | 'elesh' | 'krenko' | 'squee' | 'sidisi' | 'gisa' | 'bria' | 'ygra' | 'sparkles' | 'pony' | 'jeff' | 'fullmoon' | 'gitrog' | 'colossal' | 'leo' | 'travolta' | 'chrome' | 'hackerman' | 'nedry' | 'glados' | 'sauron' | 'jackson' | 'leo_2' | 'el' | 'laura' | 'mellon'

export interface UnlockDefinition {
  id: UnlockId
  /** What the icon is called in the picker on /account. */
  label: string
  /** File name in assets/img/player_icons. */
  file: string
  /** The missive the finder gets. Players stay unaware of the mechanic until then. */
  missive: { title: string, message: string }
}

export const UNLOCKS: Record<UnlockId, UnlockDefinition> = {
  // Myspace Tom (utils/tom, server/utils/tom): the first player online after midnight finds him
  // in their players widget; accepting his friend request in the chat unlocks him.
  tom: {
    id: 'tom',
    label: 'Myspace Tom',
    file: 'tom.webp',
    missive: {
      title: 'Unlocked: Myspace Tom',
      message: 'You and Tom are friends now. His icon is yours alone, choose it on your account page. From now on Tom keeps you company in the chat.',
    },
  },
  // Sniper (server/utils/sniper): the first commander to deal 21 commander damage to one player
  // in a single burst (changes no more than 5 s apart) at the Commander table.
  sniper: {
    id: 'sniper',
    label: 'Sniper',
    file: 'sniper.webp',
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
    missive: {
      title: 'Unlocked: Mr. Krabs',
      message: '3000 L-Points and not a single one spent. Nobody hoarded like this before you, so the Mr. Krabs icon is yours alone. Choose it on your account page.',
    },
  },
  // To Boldly Go (server/utils/trek checkTrekBoosters): the first player to open a Star Trek
  // (TRK) booster, as a Looster or in their starting display.
  trek_1: {
    id: 'trek_1',
    label: 'To Boldly Go',
    file: 'trek_1.webp',
    missive: {
      title: 'Unlocked: To Boldly Go',
      message: 'You opened the league\'s first Star Trek booster, going where no player has gone before. This icon is yours alone. Choose it on your account page.',
    },
  },
  // Engage! (server/utils/trek noteTableCards): the first player to put one of their Star Trek
  // (TRK) cards onto the battlefield at the Commander table.
  trek_2: {
    id: 'trek_2',
    label: 'Engage!',
    file: 'trek_2.webp',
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
    missive: {
      title: 'Unlocked: NISSA REVANE',
      message: 'You have tapped 111 lands at the table. Nobody drew this much from the land before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // LOOKS LIKE YOU NEED HELP (composables/useClippy, server/api/unlocks/clippy.post.ts): the first
  // player to sit idle for 15 seconds in the deck builder over a deck of 66 to 93 cards. Its
  // missive shows Clippy with a speech bubble (components/UI/Notifications).
  clippy: {
    id: 'clippy',
    label: 'LOOKS LIKE YOU NEED HELP',
    file: 'clippy.webp',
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
    missive: {
      title: 'Unlocked: NO INTERNET',
      message: 'Your connection dropped mid-game, and you found your way back to the table. Nobody came back from the dinosaur screen before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // HACKERMAN (composables/useHackerman, server/api/unlocks/hackerman.post.ts): the first player to
  // open the browser's developer tools (by their keys) while in the app.
  hackerman: {
    id: 'hackerman',
    label: 'HACKERMAN',
    file: 'hackerman.webp',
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
    missive: {
      title: 'Unlocked: YOU DIDN\'T SAY THE MAGIC WORD',
      message: 'Ah ah ah! You reminded someone of the trade they still owe you. Nobody nagged like this before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // THERE IS NO CAKE (composables/useCake, server/api/unlocks/glados.*): the first player to click
  // the cake that turns up in the top menu on 1 page load in 200.
  glados: {
    id: 'glados',
    label: 'THERE IS NO CAKE',
    file: 'glados.webp',
    missive: {
      title: 'Unlocked: THERE IS NO CAKE',
      message: 'You found the cake. The cake was a lie, but this icon is not: nobody reached it before you, and it will never be served again. Choose it on your account page.',
    },
  },
  // ALWAYS WATCHING (composables/useSauron, server/api/unlocks/sauron.post.ts): the first player to
  // open every other player's profile in one session without going away in between.
  sauron: {
    id: 'sauron',
    label: 'ALWAYS WATCHING',
    file: 'sauron.webp',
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
    missive: {
      title: 'Unlocked: THAT\'S INTERESTING...',
      message: 'Four in the morning, and you are looking at the league. Nobody was up this early (or this late) before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
  // SUB PAGE RAIDER (utils/subPages, composables/useSubPageRaider, server/api/unlocks/laura.post.ts):
  // the first player to have opened every page of the app.
  laura: {
    id: 'laura',
    label: 'SUB PAGE RAIDER',
    file: 'laura.webp',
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
    missive: {
      title: 'Unlocked: SPEAK FRIEND AND ENTER',
      message: 'You said friend, and the doors opened. Nobody spoke the word before you, so this icon is yours alone. Choose it on your account page.',
    },
  },
}

export const UNLOCK_IDS = Object.keys(UNLOCKS) as UnlockId[]

export function isUnlockId(value: unknown): value is UnlockId {
  return typeof value === 'string' && Object.hasOwn(UNLOCKS, value)
}

/** The signed-in player's unlocks (GET /api/unlocks). */
export interface UnlockStatus {
  /** Unlocks they own. */
  owned: UnlockId[]
  /** The icon they show, '' for their own portrait. */
  icon: UnlockId | ''
  /** Tom: 'host' while he waits for them tonight, 'friend' once they accepted him. */
  tom: 'host' | 'friend' | null
}
