import { Notification } from '../models/Notification'
import { Unlock } from '../models/Unlock'
import { ensureUnlockDocument, grantUnlock } from './unlocks'
import { leagueToday } from '~/utils/timeZone'

/**
 * RIDDLES IN THE DARK ('riddles', utils/unlocks): now and then (1 in 10, rolled in the browser by
 * composables/useRiddle on the rules pages) the player gets a missive with a riddle (type
 * `unlock.riddle`), at most one a day (German day) per player, while the icon is free. Clicking it
 * (components/UI/Notifications) opens a field; the right answer (`RIDDLE_ANSWERS`, any case, letters
 * only) unlocks it, for a player who got the riddle (the day is kept in the unlock's
 * `state.riddled.<nameKey>`).
 */
export const RIDDLE = {
  title: 'A riddle in the dark',
  message: 'Thirty white horses on a red hill.\nFirst they champ.\nThen they stamp.\nThen they stay still.',
}
export const RIDDLE_ANSWERS = ['teeth', 'zähne', 'zaehne']

let settled = false

/** The answer as compared: lower case, letters only ("Teeth!" is teeth). */
export const riddleAnswer = (text: string) => text.normalize('NFC').toLowerCase().replace(/[^\p{L}]/gu, '')
export const isRiddleSolved = (text: string) => RIDDLE_ANSWERS.includes(riddleAnswer(text))

/** Sends the riddle, unless the icon is owned or the player got one today. True when it went out. */
export async function askRiddle(player: { nameKey: string }) {
  if (settled || !player.nameKey || /[.$]/.test(player.nameKey)) return false
  await ensureUnlockDocument('riddles')
  const today = leagueToday()
  const path = `state.riddled.${player.nameKey}`
  const noted = await Unlock.updateOne({ key: 'riddles', ownerKey: null, [path]: { $ne: today } }, { $set: { [path]: today } })
  if (!noted.modifiedCount) {
    if (!await Unlock.exists({ key: 'riddles', ownerKey: null })) settled = true
    return false
  }
  await Notification.create({
    recipientKey: player.nameKey,
    sourceEventId: `riddle:${today}`,
    type: 'unlock.riddle',
    title: RIDDLE.title,
    message: RIDDLE.message,
  }).catch((error) => {
    // Already sent today (a second server, a retry): nothing more to send.
    if ((error as { code?: number })?.code !== 11000) console.error('[unlocks] RIDDLES IN THE DARK: the riddle missive failed', error)
  })
  return true
}

/** An answer typed into the riddle's missive: `solved` when it is right, `unlocked` when that won the icon. */
export async function answerRiddle(player: { name: string, nameKey: string }, text: string) {
  if (!isRiddleSolved(text)) return { solved: false, unlocked: false }
  if (settled || !player.nameKey || /[.$]/.test(player.nameKey)) return { solved: true, unlocked: false }
  const unlocked = await grantUnlock('riddles', player, { [`state.riddled.${player.nameKey}`]: { $exists: true } })
  if (unlocked) settled = true
  return { solved: true, unlocked }
}
