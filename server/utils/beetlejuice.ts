import { grantUnlock } from './unlocks'

/**
 * BEETLEJUICE, BEETLEJUICE, BEETLEJUICE ('beetlejuice'): the first player to say it in three
 * messages in a row in one chat ("beetlejuice" or "beetle juice", any case, anywhere in the
 * message). Any other message in that chat, by either of the two, starts the count over; three
 * times in one message is one. Counted as sent, delivered or not. Kept in memory; hooked in
 * server/utils/chat relayChat, which every typed chat message passes.
 */

export const BEETLEJUICE_TIMES = 3
export const saysBeetlejuice = (text: string) => /\bbeetle\s?juice\b/i.test(text)

const streaks = new Map<string, { from: string, count: number }>()
let settled = false
let claiming = false

export function noteChatMessage(player: { name: string, nameKey: string }, to: string, text: string) {
  if (settled) return
  const chat = [player.nameKey, to].sort().join('|')
  const previous = streaks.get(chat)
  if (!saysBeetlejuice(text)) {
    streaks.delete(chat)
    return
  }
  const count = previous?.from === player.nameKey ? previous.count + 1 : 1
  // Kept small: chats long quiet leave their streak behind only until this clears.
  if (streaks.size > 1000) streaks.clear()
  streaks.set(chat, { from: player.nameKey, count })
  if (count < BEETLEJUICE_TIMES || claiming) return
  claiming = true
  grantUnlock('beetlejuice', player)
    // Theirs now, or someone's already: either way nothing more to do.
    .then(() => {
      settled = true
      streaks.clear()
    })
    .catch(error => console.error('[unlocks] Could not hand out beetlejuice', error))
    .finally(() => { claiming = false })
}
