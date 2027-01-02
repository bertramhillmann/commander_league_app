/**
 * WHY CAN'T YOU BE NORMAL?! (unlock 'babadook', composables/unlocks/useBabadook): his verses, written into text
 * fields, and how long he has to be ignored.
 */

/** Of the app loads of a signed-in player, how many let him in. */
export const BABADOOK_CHANCE = 1 / 100
/** Ignored this long (not clicked), from when he first shows: he goes, and the icon is theirs. */
export const BABADOOK_IGNORE_MS = 3 * 60_000
/** Text fields he fills on a page, at most. */
export const BABADOOK_FIELDS = 2

export const BABADOOK_VERSES = [
  'If it\'s in a word\nor it\'s in a look\nyou can\'t get rid of\nthe Babadook.',
  'A little reply,\na word or two,\nand he will know\nthe way to you.',
  'The more you deny,\nthe stronger I get.',
  'The horror he brings will make you wish for death.',
]

/** A verse for a one-line field: its lines run on. */
export const oneLine = (verse: string) => verse.replace(/\n/g, ' ')
