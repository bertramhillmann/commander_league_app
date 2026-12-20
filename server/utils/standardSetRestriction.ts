import { createError } from 'h3'
import { Settings } from '../models/Settings'
import { isStandardSet } from '~/utils/standardSets'
import { draftLockedSets, draftLockMessage, findDraftLockedSet, normalizeLeagueEvents, type DraftLockedSet } from '~/utils/leagueEvents'

/** Sets that wait for the league's draft of them (utils/leagueEvents: draftLockedSets). */
export async function loadDraftLockedSets(now = Date.now()) {
  const doc = await Settings.findOne({ key: 'league' }).select('dates').lean()
  return draftLockedSets(normalizeLeagueEvents(doc?.dates), now)
}

/** Throws if `code` names a set whose draft the league has not played yet. */
export function assertNotDraftLocked(code: string | null | undefined, locked: DraftLockedSet[]) {
  const hit = findDraftLockedSet(locked, code)
  if (hit) throw createError({ statusCode: 400, statusMessage: draftLockMessage(hit) })
}

/** The shop setting: Loosters, drafts and starting sets only from sets that were once Standard legal. */
export async function standardSetsOnly() {
  const doc = await Settings.findOne({ key: 'league' }).select('shop').lean()
  return doc?.shop?.standardSetsOnly === true
}

/**
 * Throws unless `code` names a set that was once Standard legal.
 * `what` names the thing for the message, e.g. "Looster" or "draft".
 */
export function assertStandardSet(code: string | null | undefined, what: string) {
  const set = (code ?? '').trim()
  if (!set) {
    throw createError({
      statusCode: 400,
      statusMessage: `Name the set of the ${what}: only sets that were once Standard legal are allowed.`,
    })
  }
  if (!isStandardSet(set)) {
    throw createError({
      statusCode: 400,
      statusMessage: `${set.toUpperCase()} was never Standard legal: a ${what} has to come from a core set or Standard expansion.`,
    })
  }
}
