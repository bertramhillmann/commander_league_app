import { Cardpool } from '../models/Cardpool'
import { PendingGame } from '../models/PendingGame'
import { Player } from '../models/Player'
import { Settings } from '../models/Settings'
import { ShopReturn } from '../models/ShopReturn'
import { normalizeStoredCards } from './cardpoolCards'
import { countSeasonGames } from './dateReminders'
import { toPublicSettings } from './leagueSettingsDocument'
import { buildPlayerLookup } from './playerData'
import { findPrizePoolBalance } from './prizePoolDebt'
import { flattenPlayerPurchases } from './purchases'
import { cardList, countOf, loosterTask } from './tasks'
import type { NoteGroup } from '~/utils/chatNotes'
import { getResolvedLeagueSettings, SEASON_MINIMUM_GAMES } from '~/utils/leagueSettings'
import { activeSeasonRanges, formatDay } from '~/utils/leagueTimeline'
import { formatEuro } from '~/utils/prizePoolDebt'
import { leagueDayOf } from '~/utils/timeZone'

// What an admin sees of the player they are chatting with: "@player" and "@approve".

async function loadReview(playerName: string) {
  const player = await Player.findOne(buildPlayerLookup(playerName).query).select('name nameKey dormant purchases').lean()
  if (!player) throw createError({ statusCode: 404, statusMessage: 'Player not found' })
  const [pool, games] = await Promise.all([
    Cardpool.findOne({ playerNameKey: player.nameKey }).select('cards').lean(),
    PendingGame.find({ submittedByKey: player.nameKey }).sort({ createdAt: 1 }).lean(),
  ])
  const loosters = flattenPlayerPurchases(player.name, player.purchases ?? [])
  return {
    player,
    games,
    irregular: normalizeStoredCards(pool?.cards).filter((card) => card.irregular).map((card) => card.name),
    declined: loosters.filter((purchase) => purchase.witness?.status === 'declined'),
    unwitnessed: loosters.filter((purchase) => purchase.witness?.status === 'pending'),
  }
}

const withEntries = (groups: NoteGroup[]) => groups.filter((group) => group.entries.length)

/** "@approve": what this player waits for an admin to decide, each with its decision. */
export async function playerDecisions(playerName: string): Promise<NoteGroup[]> {
  const { player, games, irregular, declined } = await loadReview(playerName)
  const cards = [...new Set(irregular)].sort((left, right) => left.localeCompare(right))
  return withEntries([
    {
      title: 'Paper games',
      admin: true,
      entries: games.map((game) => ({
        text: `${formatDay(leagueDayOf(game.date))}: ${[...game.players].sort((left, right) => left.placement - right.placement)
          .map((entry) => `${entry.placement}. ${entry.name} (${entry.commander})`).join(', ')}`,
        players: game.players.map((entry) => entry.name),
        decide: { kind: 'game' as const, id: game._id.toString() },
      })),
    },
    {
      title: 'Irregular cards',
      admin: true,
      entries: [
        ...(cards.length > 1 ? [{ text: `All ${cards.length} cards`, decide: { kind: 'cards' as const, player: player.name, cards } }] : []),
        ...cards.map((name) => ({
          text: cardList(irregular.filter((entry) => entry === name)),
          decide: { kind: 'cards' as const, player: player.name, cards: [name] },
        })),
      ],
    },
    {
      title: 'Loosters declined by their witness',
      admin: true,
      entries: declined.map((purchase) => ({
        text: `${loosterTask(purchase).text} · witness ${purchase.witness!.player}`,
        players: [purchase.witness!.player],
        decide: { kind: 'looster' as const, player: player.name, id: purchase.id },
      })),
    },
  ])
}

/** "@player": how the player stands, and what is open about them. */
export async function playerSummary(playerName: string): Promise<NoteGroup[]> {
  const { player, games, irregular, declined, unwitnessed } = await loadReview(playerName)
  const [settingsDoc, returns] = await Promise.all([
    Settings.findOne({ key: 'league' }).lean(),
    ShopReturn.find({ playerKey: player.nameKey, status: { $in: ['pending', 'processing'] } }).sort({ requestedAt: 1 }).lean(),
  ])
  const settings = getResolvedLeagueSettings(settingsDoc ? toPublicSettings(settingsDoc) : null)
  const now = Date.now()
  const season = activeSeasonRanges(settings).find((entry) => entry.startMs <= now && now <= entry.endMs)
  const [balance, played] = await Promise.all([
    findPrizePoolBalance(player.name, settings),
    season ? countSeasonGames(season).then((counts) => counts.get(player.nameKey) ?? 0) : 0,
  ])
  const missing = Math.max(0, SEASON_MINIMUM_GAMES - played)

  return withEntries([
    {
      title: 'Standing',
      admin: true,
      full: true,
      entries: [
        ...(player.dormant ? [{ text: 'Dormant: not in the current league' }] : []),
        ...(season ? [{ text: `${season.label}: ${countOf(played, 'game')} played, ${missing ? `${missing} missing` : 'minimum reached'}` }] : []),
        { text: `Prize pool: ${balance < 0 ? `owes ${formatEuro(-balance)}` : balance > 0 ? `${formatEuro(balance)} ahead` : 'settled'}`, path: '/prize-pool' },
      ],
    },
    {
      title: 'Waits for an admin',
      admin: true,
      entries: [
        ...games.map((game) => ({ text: `Paper game · ${formatDay(leagueDayOf(game.date))}`, path: '/gameList' })),
        ...(irregular.length ? [{ text: `${countOf(irregular.length, 'irregular card')}: ${cardList(irregular)}`, path: '/admin/log' }] : []),
        ...returns.map((entry) => ({ text: `Return: ${entry.purchase.name}`, path: '/admin/returns' })),
        ...declined.map((purchase) => ({ text: `Declined by its witness: ${loosterTask(purchase).text}`, path: '/shop' })),
      ],
    },
    {
      title: 'Waits for a witness',
      admin: true,
      entries: unwitnessed.map((purchase) => ({
        text: `${loosterTask(purchase).text} · ${purchase.witness!.player}`, players: [purchase.witness!.player], path: '/shop',
      })),
    },
  ])
}
