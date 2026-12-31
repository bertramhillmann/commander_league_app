import { Unlock } from '../../models/Unlock'
import { connectToDatabase } from '../../utils/mongoose'
import { noStore, requirePlayerSession } from '../../utils/playerAuth'
import { grantUnlock, unlockPlayerOf } from '../../utils/unlocks'
import { isSubPage, SUB_PAGES } from '~/utils/subPages'

// Once it was handed out (here or before this process started), nothing more to do.
let settled = false

/**
 * SUB PAGE RAIDER: a page the player opened (composables/useSubPageRaider). The pages each
 * player has seen are kept on the unlock itself (state.visits.<nameKey>) until someone has
 * seen them all.
 */
export default defineEventHandler(async (event) => {
  noStore(event)
  const session = requirePlayerSession(event)
  const body = await readBody<{ page?: unknown }>(event).catch(() => null)
  if (!isSubPage(body?.page)) throw createError({ statusCode: 400, statusMessage: 'Not a page of the app.' })
  const playerKey = session.userKey
  if (settled || !playerKey || /[.$]/.test(playerKey)) return { ok: true, unlocked: false }
  await connectToDatabase()
  const path = `state.visits.${playerKey}`
  try {
    await Unlock.updateOne({ key: 'laura', ownerKey: null }, { $addToSet: { [path]: body.page } }, { upsert: true })
  } catch (error) {
    // Owned already: no unowned document to add to, and the upsert met the unique key.
    if ((error as { code?: number }).code === 11000) {
      settled = true
      return { ok: true, unlocked: false }
    }
    throw error
  }
  const current = await Unlock.findOne({ key: 'laura', ownerKey: null }).select(path).lean()
  const visits = (current?.state as { visits?: Record<string, string[]> } | undefined)?.visits?.[playerKey] ?? []
  if (!SUB_PAGES.every(page => visits.includes(page))) return { ok: true, unlocked: false, missing: SUB_PAGES.length - new Set(visits).size }
  const unlocked = await grantUnlock('laura', await unlockPlayerOf(session))
  settled = true
  return { ok: true, unlocked }
})
