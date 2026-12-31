import { grantUnlock, unlockPlayerOf } from './unlocks'

// Once it was handed out (here or before this process started), nothing more to do.
let settled = false

/**
 * LISTEN! ('navi'): the first player to allow push notifications. A phone (the Android app) or a
 * browser is registered (server/api/account/push/device.put, browser.put) only after the player
 * allowed them on it, so a registration is the proof. Never holds up the registration.
 */
export function notePushAllowed(session: { user: string, userKey: string }) {
  if (settled) return
  void unlockPlayerOf(session)
    .then(player => grantUnlock('navi', player))
    .then(() => { settled = true })
    .catch(error => console.error('[unlocks] Could not hand out navi', error))
}
