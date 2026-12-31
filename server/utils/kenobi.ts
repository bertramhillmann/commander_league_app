import { grantUnlock } from './unlocks'

/**
 * HELLO THERE, GENERAL KENOBI ('grievous'): the first player to answer "general kenobi" (anywhere
 * in the message, any case) to another player whose message just before, in the same chat,
 * opened with "hello there". Chats are not stored, so "just before" is the last message the
 * server passed on in that chat (kept in memory). Counted as sent, delivered or not. Hooked in
 * server/utils/chat relayChat, which every typed chat message passes.
 */

export const opensWithHelloThere = (text: string) => /^\W*hello there\b/i.test(text)
export const saysGeneralKenobi = (text: string) => /\bgeneral kenobi\b/i.test(text)

// Per chat: who wrote the last message, and whether it opened with "hello there".
const last = new Map<string, { from: string, hello: boolean }>()
let settled = false
let claiming = false

export function noteKenobi(player: { name: string, nameKey: string }, to: string, text: string) {
  if (settled) return
  const chat = [player.nameKey, to].sort().join('|')
  const before = last.get(chat)
  // Kept small: chats long quiet leave their last message behind only until this clears.
  if (last.size > 1000) last.clear()
  last.set(chat, { from: player.nameKey, hello: opensWithHelloThere(text) })
  if (!before?.hello || before.from === player.nameKey || !saysGeneralKenobi(text) || claiming) return
  claiming = true
  grantUnlock('grievous', player)
    // Theirs now, or someone's already: either way nothing more to do.
    .then(() => {
      settled = true
      last.clear()
    })
    .catch(error => console.error('[unlocks] Could not hand out grievous', error))
    .finally(() => { claiming = false })
}
