import { Unlock } from '../models/Unlock'
import { onlinePlayers, type OnlinePlayer } from './onlinePlayers'
import { ensureUnlockDocument, grantUnlock } from './unlocks'
import { leagueTimeOf } from '~/utils/timeZone'

/**
 * YOU ARE DEAD ('samara'). The browser plays it (composables/useSamara, components/UI/SamaraCurse);
 * every step is asked here, and only the last one hands out the unlock.
 * 1. `tape`: on a page change, 1 in 100 (rolled by the browser), late at night (`NIGHT_FROM` to
 *    `NIGHT_TO`, German time) with at least `OTHERS_ONLINE` other players online: one of them,
 *    chosen here, seemingly sends "Das musst du dir ansehen!". Only that browser shows it; the
 *    offer is kept in memory for `OFFER_MS`.
 * 2. `watch`: the link was clicked, the tape plays. From now on the phone rings (stage 'ringing'),
 *    also after a reload.
 * 3. `answer`: the phone was picked up, Samara said it (stage 'cursed', `at` = then).
 * 4. `finale`: the first time back in the app `CURSE_MS` (7 days) later, the second tape plays
 *    (stage 'finale').
 * 5. `claim`: it played through, or the page was reloaded while it ran: the unlock.
 * Each player's progress is kept on the unlock's document, `state.curses.<nameKey>` = {stage, at};
 * several players can be cursed at once, the first through wins.
 */

export const NIGHT_FROM = '23:00'
export const NIGHT_TO = '05:00'
export const OTHERS_ONLINE = 2
export const CURSE_MS = 7 * 24 * 60 * 60_000
const OFFER_MS = 2 * 60 * 60_000

export type CurseStage = 'ringing' | 'cursed' | 'finale'
type Curse = { stage: CurseStage, at: number }

// Tapes offered and not yet watched, by nameKey.
const offers = new Map<string, number>()
// Once someone owns it, nothing more to do.
let settled = false

const safeKey = (key: string) => Boolean(key) && !/[.$]/.test(key)
const curseFilter = (key: string, stage?: CurseStage) => ({
  key: 'samara', ownerKey: null,
  ...(stage ? { [`state.curses.${key}.stage`]: stage } : { [`state.curses.${key}`]: { $exists: false } }),
})

export function isNightNow(now = Date.now()) {
  const time = leagueTimeOf(now)
  return Boolean(time) && (time >= NIGHT_FROM || time < NIGHT_TO)
}

async function curseOf(key: string): Promise<{ owned: boolean, curse: Curse | null }> {
  await ensureUnlockDocument('samara')
  const doc = await Unlock.findOne({ key: 'samara' }).select(`ownerKey state.curses.${key}`).lean()
  const curse = (doc?.state as { curses?: Record<string, Curse> } | undefined)?.curses?.[key] ?? null
  return { owned: Boolean(doc?.ownerKey), curse }
}

/** What the browser shows on entering the app. `dueInMs` counts down to the second tape. */
export async function curseStatus(key: string, now = Date.now()) {
  if (settled || !safeKey(key)) return { stage: null }
  const { owned, curse } = await curseOf(key)
  if (owned) {
    settled = true
    return { stage: null }
  }
  if (!curse) return { stage: null }
  return { stage: curse.stage, ...(curse.stage === 'cursed' ? { dueInMs: Math.max(0, curse.at + CURSE_MS - now) } : {}) }
}

/** Step 1: whether a tape arrives now, and from whom. */
export async function offerTape(player: OnlinePlayer, now = Date.now()): Promise<{ from: string } | null> {
  if (settled || !safeKey(player.key) || !isNightNow(now)) return null
  const others = onlinePlayers().filter(other => other.key !== player.key)
  if (others.length < OTHERS_ONLINE) return null
  const { owned, curse } = await curseOf(player.key)
  if (owned) settled = true
  if (owned || curse) return null
  offers.set(player.key, now)
  return { from: others[Math.floor(Math.random() * others.length)]!.name }
}

/** Steps 2 to 4: the next stage, only from the stage before it. True if it moved on. */
export async function advanceCurse(key: string, step: 'watch' | 'answer' | 'finale', now = Date.now()) {
  if (settled || !safeKey(key)) return false
  await ensureUnlockDocument('samara')
  if (step === 'watch') {
    const offered = offers.get(key)
    if (!offered || now - offered > OFFER_MS) return false
    offers.delete(key)
    return await setCurse(key, undefined, { stage: 'ringing', at: now })
  }
  if (step === 'answer') return await setCurse(key, 'ringing', { stage: 'cursed', at: now })
  // Seven days after the call, not a moment sooner.
  const { curse } = await curseOf(key)
  if (curse?.stage !== 'cursed' || now < curse.at + CURSE_MS) return false
  return await setCurse(key, 'cursed', { stage: 'finale', at: now })
}

async function setCurse(key: string, from: CurseStage | undefined, next: Curse) {
  const result = await Unlock.updateOne(curseFilter(key, from), { $set: { [`state.curses.${key}`]: next } })
  return result.modifiedCount === 1
}

/** Step 5: the second tape is over. */
export async function claimCurse(player: { name: string, nameKey: string }) {
  if (settled || !safeKey(player.nameKey)) return false
  const unlocked = await grantUnlock('samara', player, { [`state.curses.${player.nameKey}.stage`]: 'finale' })
  if (unlocked) settled = true
  return unlocked
}
