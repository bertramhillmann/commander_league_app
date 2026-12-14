import { noStore, requireAdminSession } from '../../../../utils/playerAuth'
import { setPlayerDisplayName } from '../../../../utils/playerAccounts'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'

/** Clears a player's display name, e.g. after abuse. Admins only. */
export default defineEventHandler(async (event) => {
  noStore(event)
  requireAdminSession(event)
  const nameKey = normalizeDeckIdentityKey(getRouterParam(event, 'playerName', { decode: true }) ?? '')
  if (!nameKey) throw createError({ statusCode: 404, statusMessage: 'Player not found' })
  await setPlayerDisplayName(nameKey, '', useRuntimeConfig(event).playerLogins)
  return { ok: true }
})
