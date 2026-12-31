/**
 * IS THIS A MAGIC CARD? (unlock 'gavin', server/api/unlocks/gavin.post.ts): in sweep mode the
 * scanner sees exactly one card's outline (`SweepBox.state === 'card'`: found, name not read) for
 * UNREAD_MS without a break. A frame without any card is forgiven for up to UNREAD_GAP_MS (the
 * outline flickers); a second card, or the name being read, starts over.
 */

export const UNREAD_MS = 7000
export const UNREAD_GAP_MS = 1000

export function createUnreadCardWatch(onUnread: () => void) {
  let since: number | null = null
  let lastSeen = 0
  let fired = false
  return function note(boxes: ReadonlyArray<{ state: string }>, now = Date.now()) {
    if (fired) return
    if (boxes.length !== 1 || boxes[0]!.state !== 'card') {
      if (boxes.length) since = null
      return
    }
    if (since === null || now - lastSeen > UNREAD_GAP_MS) since = now
    lastSeen = now
    if (now - since < UNREAD_MS) return
    fired = true
    onUnread()
  }
}
