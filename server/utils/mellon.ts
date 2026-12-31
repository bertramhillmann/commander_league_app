import { grantUnlock } from './unlocks'

/**
 * SPEAK FRIEND AND ENTER ('mellon'): the first player to send "mellon" in a chat (the word on its
 * own or within a message, any case). Counted as it is sent, delivered or not (the other player
 * may be offline). Hooked in server/utils/chat relayChat, which every typed chat message passes.
 */

let settled = false
let claiming = false

export const saysMellon = (text: string) => /\bmellon\b/i.test(text)

export function noteChatText(player: { name: string, nameKey: string }, text: string) {
  if (settled || claiming || !player.nameKey || !saysMellon(text)) return
  claiming = true
  grantUnlock('mellon', player)
    // Theirs now, or someone's already: either way nothing more to do.
    .then(() => { settled = true })
    .catch(error => console.error('[unlocks] Could not hand out mellon', error))
    .finally(() => { claiming = false })
}
