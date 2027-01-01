import { connectToDatabase } from '../../utils/mongoose'
import { Settings } from '../../models/Settings'
import { Player } from '../../models/Player'
import mongoose from 'mongoose'
import { ensurePlayerExists } from '../../utils/playerData'
import { loosterCardPrinting, syncPurchaseCards } from '../../utils/cardpoolCards'
import { getPlayerSession, isAdminUser } from '../../utils/playerAuth'
import { normalizeEuroPrice, parsePurchaseDate, validateAndCanonicalizeOptionalCards } from '../../utils/purchases'
import { formatPlayerName } from '~/utils/playerNames'
import { assertStandardSet } from '../../utils/standardSetRestriction'
import { resolveLoosterCost } from '../../utils/loosterCost'
import { saveLoosterPullValue } from '../../utils/loosterValues'
import { checkTrekBoosters } from '../../utils/trek'
import { checkLoosterCount } from '../../utils/balrog'

type PurchaseImportEntry = {
  player?: string
  name?: string
  type?: string
  date?: string
  set?: string
  set_name?: string
  priceEuro?: number
  cards?: string[] | string
}

type ImportBody = {
  entries?: PurchaseImportEntry[]
}

export default defineEventHandler(async (event) => {
  const session = getPlayerSession(event)
  const config = useRuntimeConfig()

  if (!session || !isAdminUser(config.admins, session.user)) {
    throw createError({ statusCode: 403, statusMessage: 'Only admins can import purchases' })
  }

  const body = await readBody<ImportBody>(event)
  const entries = Array.isArray(body.entries) ? body.entries : []

  if (entries.length === 0) {
    throw createError({ statusCode: 400, statusMessage: 'At least one purchase entry is required' })
  }

  await connectToDatabase()

  const settingsDoc = await Settings.findOne({ key: 'league' }).lean()
  const loosterCost = await resolveLoosterCost(settingsDoc?.shop)

  const onlyStandardSets = settingsDoc?.shop?.standardSetsOnly === true
  if (onlyStandardSets) {
    // Checked before anything is saved, so an import is taken whole or not at all.
    for (const [index, entry] of entries.entries()) {
      if (((entry.type ?? 'looster').trim() || 'looster') !== 'looster') continue
      try {
        assertStandardSet(entry.set, 'Looster')
      } catch (error: any) {
        throw createError({ statusCode: 400, statusMessage: `Entry ${index + 1}: ${error?.statusMessage ?? 'set not allowed'}` })
      }
    }
  }

  let importedCount = 0

  for (const [index, entry] of entries.entries()) {
    const playerName = formatPlayerName(entry.player ?? '')
    const purchaseName = (entry.name ?? 'Looster').trim() || 'Looster'
    const type = (entry.type ?? 'looster').trim() || 'looster'
    const set = (entry.set ?? '').trim()
    const setName = (entry.set_name ?? '').trim()

    if (!playerName || !set || !setName) {
      throw createError({
        statusCode: 400,
        statusMessage: `Entry ${index + 1} is missing player, set, or set_name`,
      })
    }

    const date = parsePurchaseDate(entry.date)
    const priceEuro = normalizeEuroPrice(entry.priceEuro)
    const cards = await validateAndCanonicalizeOptionalCards(entry.cards, set)

    await ensurePlayerExists(playerName)
    const purchaseId = new mongoose.Types.ObjectId()
    await Player.updateOne(
      { name: playerName },
      {
        $push: {
          purchases: {
            _id: purchaseId,
            name: purchaseName,
            type,
            cost: loosterCost,
            set,
            set_name: setName,
            cards,
            date,
            priceEuro,
          },
        },
      },
    )

    if (cards.length > 0) {
      await syncPurchaseCards(playerName, purchaseId.toString(), cards, (name) => loosterCardPrinting(name, [], set))
      await saveLoosterPullValue(purchaseId)
    }

    importedCount += 1
  }

  // A Star Trek booster among them may unlock trek_1 (server/utils/trek).
  if (entries.some((entry) => /^trk$/i.test(String(entry.set ?? '').trim()))) void checkTrekBoosters()
  // The 50th Looster: YOU DIGGED TOO DEEP (server/utils/balrog).
  void checkLoosterCount()

  return {
    ok: true,
    importedCount,
  }
})
