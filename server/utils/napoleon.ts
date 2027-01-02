import type { PlayerTally, TallyState } from './playTally'

/**
 * NOW WE SHALL HAVE PEACE (unlock 'napoleon', utils/unlocks): in a four-player game, a player
 * attacks (the table's attack action, A) in PEACE_TURNS of their own turns in a row, exactly one
 * player each turn, a different one each time, and wins the game alone. Attacks in other players'
 * turns don't count; a turn of theirs without an attack, or with attacks on two players, starts over.
 * The table marks the player's tally (`peaceMarch` = 1, saved with the game) as soon as the third
 * turn's attack is declared (the game may end in that turn), and takes the mark back if that turn
 * attacks a second player after all. The game rule (server/utils/gameUnlocks) asks for the sole win
 * and four players. Called from server/utils/playTally: `notePeaceAttack` in tallyAction,
 * `notePeaceTurnEnded` where a turn ends.
 *
 * PEACE WAS NEVER AN OPTION (unlock 'goose', utils/unlocks), from the same attacks: in a four-player
 * game the player on turn attacks all three others in one turn (WAR_TARGETS different players) and the
 * game ends in that turn with their sole win. The tally's `warMarch` = 1 is set at the attack that
 * reaches the third player and taken back when that turn is passed while the game still runs.
 */

export const PEACE_TURNS = 3
export const WAR_TARGETS = 3

type Peace = NonNullable<TallyState['peace']>

const peaceOf = (state: TallyState): Peace => state.peace ??= { targets: [], runs: {} }

/** The player on turn attacked `target`. */
export function notePeaceAttack(state: TallyState, key: string, target: string, tally: PlayerTally) {
  const peace = peaceOf(state)
  if (!peace.targets.includes(target)) peace.targets.push(target)
  if (peace.targets.length >= WAR_TARGETS && tally.warMarch !== 1) {
    tally.warMarch = 1
    peace.war = true
  }
  if (peace.targets.length > 1) {
    // Two players in one turn: not this turn's mark after all.
    if (peace.marked) {
      delete tally.peaceMarch
      peace.marked = false
    }
    return
  }
  const run = [...peace.runs[key] ?? [], target].slice(-PEACE_TURNS)
  if (tally.peaceMarch !== 1 && run.length === PEACE_TURNS && new Set(run).size === PEACE_TURNS) {
    tally.peaceMarch = 1
    peace.marked = true
  }
}

/**
 * A turn of `key` ended: it continues their run (one player attacked) or ends it. `running`: play
 * passed on (false: the game is over, so the turn's war mark stays).
 */
export function notePeaceTurnEnded(state: TallyState, key: string, running: boolean, tally: PlayerTally) {
  const peace = peaceOf(state)
  if (peace.war && running) delete tally.warMarch
  peace.war = false
  // The last turns, for TRAININGS DUMMY (server/utils/dummy).
  peace.turns = [...peace.turns ?? [], { key, targets: peace.targets }].slice(-4)
  const [target] = peace.targets
  peace.runs[key] = peace.targets.length === 1 && target ? [...peace.runs[key] ?? [], target].slice(-(PEACE_TURNS - 1)) : []
  peace.targets = []
  peace.marked = false
}
