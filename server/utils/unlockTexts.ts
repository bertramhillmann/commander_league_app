import { createError, type H3Event } from 'h3'
import { Unlock } from '../models/Unlock'
import { UnlockText, type IUnlockText } from '../models/UnlockText'
import { connectToDatabase } from './mongoose'
import { requirePlayerSession } from './playerAuth'
import { UNLOCK_TEST_GROUPS, UNLOCK_TEST_NOTES } from './unlockTestNotes'
import {
  FINDABLE_IDS, isUnlockEditor, UNLOCK_TEXT_FIELDS, UNLOCK_TEXT_MAX, UNLOCKS, unlockNumber,
  type AdminUnlockEntry, type AdminUnlockList, type AdminUnlockUpdate, type UnlockId, type UnlockTexts,
} from '~/utils/unlocks'

/**
 * The unlocks' texts as the editor (birt, /admin/unlocks) changed them: overrides of the registry
 * (utils/unlocks: label, how, missive) and of the test checklist (server/utils/unlockTestNotes), kept
 * in UnlockText. Read through here wherever a text is shown: the missive when an unlock is granted
 * (server/utils/unlocks grantUnlock), the titles and subtitles in the browser (GET /api/unlock-texts,
 * composables/unlocks/useUnlockTexts). Cached in memory, renewed on every save.
 */

let cache: Map<UnlockId, IUnlockText> | undefined
let loading: Promise<Map<UnlockId, IUnlockText>> | undefined

async function overrides() {
  if (cache) return cache
  loading ??= (async () => {
    await connectToDatabase()
    const docs = await UnlockText.find({}).lean()
    cache = new Map(docs.map(doc => [doc.key, doc]))
    return cache
  })().finally(() => { loading = undefined })
  return loading
}

/** An unlock's texts as the registry and the checklist have them. */
export function defaultTexts(id: UnlockId): UnlockTexts {
  const unlock = UNLOCKS[id]
  return { label: unlock.label, how: unlock.how, missiveTitle: unlock.missive.title, missiveMessage: unlock.missive.message, testNote: UNLOCK_TEST_NOTES[id]?.text ?? '' }
}

function textsOf(id: UnlockId, edited: IUnlockText | undefined): UnlockTexts {
  const texts = defaultTexts(id)
  for (const field of UNLOCK_TEXT_FIELDS) if (typeof edited?.[field] === 'string') texts[field] = edited[field]!
  return texts
}

/** An unlock's texts now, edits included. Never throws: the registry's if the database can't be read. */
export async function unlockTexts(id: UnlockId): Promise<UnlockTexts> {
  try {
    return textsOf(id, (await overrides()).get(id))
  } catch (error) {
    console.error('[unlocks] Edited texts could not be read', error)
    return defaultTexts(id)
  }
}

/** The edited titles and subtitles, for the browser (GET /api/unlock-texts): only those changed. */
export async function publicTextOverrides() {
  const result: Partial<Record<UnlockId, { label?: string, how?: string }>> = {}
  for (const [id, edited] of await overrides()) {
    if (UNLOCKS[id]?.placeholder || !UNLOCKS[id]) continue
    const entry = { ...(typeof edited.label === 'string' ? { label: edited.label } : {}), ...(typeof edited.how === 'string' ? { how: edited.how } : {}) }
    if (Object.keys(entry).length) result[id] = entry
  }
  return result
}

/** Only birt (UNLOCK_EDITOR) may read the checklist and edit the texts. */
export function requireUnlockEditor(event: H3Event) {
  const session = requirePlayerSession(event)
  if (!isUnlockEditor(session.user)) throw createError({ statusCode: 403, statusMessage: 'Only the unlock editor may do this' })
  return session
}

function entryOf(id: UnlockId, edited: IUnlockText | undefined, found: { ownerName?: string, ownerKey: string | null, unlockedAt?: Date } | undefined): AdminUnlockEntry {
  const note = UNLOCK_TEST_NOTES[id]
  return {
    id, number: unlockNumber(id), file: UNLOCKS[id].file,
    ...textsOf(id, edited),
    group: note?.group ?? '', quick: Boolean(note?.quick), tested: Boolean(edited?.tested),
    defaults: defaultTexts(id),
    ownerName: found?.ownerKey ? found.ownerName ?? found.ownerKey : null,
    unlockedAt: found?.ownerKey && found.unlockedAt ? new Date(found.unlockedAt).toISOString() : null,
  }
}

/** Every findable unlock by number, for /admin/unlocks. */
export async function listAdminUnlocks(): Promise<AdminUnlockList> {
  const edited = await overrides()
  const found = new Map((await Unlock.find({ ownerKey: { $ne: null } }).select('key ownerKey ownerName unlockedAt').lean()).map(doc => [doc.key, doc]))
  const entries = [...FINDABLE_IDS].sort((a, b) => unlockNumber(a) - unlockNumber(b)).map(id => entryOf(id, edited.get(id), found.get(id)))
  return { groups: UNLOCK_TEST_GROUPS, entries }
}

/** Saves the editor's change to one unlock: a text equal to the default, or empty, goes back to the default. */
export async function updateUnlockTexts(id: UnlockId, body: unknown): Promise<AdminUnlockEntry> {
  const update = (body ?? {}) as AdminUnlockUpdate
  const defaults = defaultTexts(id)
  const set: Record<string, unknown> = {}
  const unset: Record<string, 1> = {}
  for (const field of UNLOCK_TEXT_FIELDS) {
    const value = update[field]
    if (value === undefined) continue
    if (typeof value !== 'string') throw createError({ statusCode: 400, statusMessage: `${field} must be text` })
    const text = value.replace(/\r\n?/g, '\n').trim()
    if (text.length > UNLOCK_TEXT_MAX[field]) throw createError({ statusCode: 400, statusMessage: `${field} is longer than ${UNLOCK_TEXT_MAX[field]} characters` })
    if (!text || text === defaults[field]) unset[field] = 1
    else set[field] = text
  }
  if (update.tested !== undefined) {
    if (typeof update.tested !== 'boolean') throw createError({ statusCode: 400, statusMessage: 'tested must be true or false' })
    if (update.tested) set.tested = true
    else unset.tested = 1
  }
  await connectToDatabase()
  await UnlockText.updateOne(
    { key: id },
    { $set: { ...set, updatedAt: new Date() }, ...(Object.keys(unset).length ? { $unset: unset } : {}) },
    { upsert: true },
  )
  cache = undefined
  const edited = (await overrides()).get(id)
  const found = await Unlock.findOne({ key: id, ownerKey: { $ne: null } }).select('key ownerKey ownerName unlockedAt').lean()
  return entryOf(id, edited, found ?? undefined)
}
