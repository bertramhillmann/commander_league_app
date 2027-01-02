import type { ChatMessage } from '~/utils/chat'
import { bracketed, helpGroups, parseTicket, type ParsedChatCommand } from '~/utils/chatCommands'
import type { ChatNote, NoteGroup } from '~/utils/chatNotes'
import { lastGameGroups, rankGroups, versusGroups } from '~/utils/chatRecord'
import { cardNameKey } from '~/utils/cardpool'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import { FBLTHP, FBLTHP_REFUSALS } from '~/utils/fblthp'
import { TOM, TOM_REFUSALS } from '~/utils/tom'
import { parseGameNightCommand, registeredText } from '~/utils/gameNights'
import { isLeagueOver } from '~/composables/usePlayerColorCoverage'
import { buildGameStakes, type GameStakes } from '~/utils/league/stakes'
import { formatDay } from '~/utils/leagueTimeline'
import { getPlacementLabel } from '~/utils/placements'
import { MAX_RECORDED_PLAYERS, MIN_RECORDED_PLAYERS } from '~/utils/play'
import { TICKET_CATEGORY_LABELS, type TicketRecord } from '~/utils/tickets'
import type { WantlistResponse } from '~/utils/wantlist'

/** done: the text field can be emptied. Without an error when the player thought better of it. */
type Outcome = { done: boolean, error?: string }

/** Runs the chat's commands (utils/chatCommands). None of them is sent as a message. */
export function useChatCommands() {
  const { user, isAdmin } = useAuth()
  const { displayName } = usePlayerNames()
  const { askConfirm } = useConfirmDialog()
  const { noteWriter } = useChat()
  const { offerQuickTrade } = useQuickTrade()
  const { startQuickGame } = useQuickGame()
  const wantlist = useWantlist()
  const crossTrade = useCrossTrade()
  const gameNights = useGameNights()
  const { init, loaded, games, gameRecords, standings, players, commanders, isDormant } = useLeagueState()
  const { rawSettings, settings } = useLeagueSettings()
  const tablePod = useTablePod()
  const { openAdminTask } = useAdminPopup()

  /** The groups of a private answer to a command in the chat with `other` (internal name). */
  async function answer(name: ParsedChatCommand['name'], other: string): Promise<Omit<ChatNote, 'command'>> {
    const shown = displayName(other)
    const fetchGroups = async (url: string) => (await $fetch<{ groups: NoteGroup[] }>(url)).groups
    const review = `/api/admin/players/${encodeURIComponent(other)}/review`
    switch (name) {
      case 'tasks':
        // command=tasks: the server may hand out ARBEIT, ARBEIT (server/utils/peon).
        return { title: 'Your tasks', groups: await fetchGroups('/api/tasks?command=tasks'), empty: 'Nothing left to do.' }
      case 'admin':
        return { title: 'Admin work', groups: (await fetchGroups('/api/tasks')).filter((group) => group.admin), empty: 'No open admin work.' }
      case 'player':
        return { title: `About ${shown}`, groups: await fetchGroups(review) }
      case 'approve':
        return { title: `${shown} waits for`, groups: await fetchGroups(`${review}?decide=1`), empty: `Nothing of ${shown}'s to decide.` }
      case 'wants': {
        const { cards } = await $fetch<WantlistResponse>(`/api/players/${encodeURIComponent(other)}/wantlist`)
        return {
          title: `${shown} wants`,
          groups: cards.length
            ? [{
                title: 'Cards you own',
                entries: cards.map((card) => ({
                  text: [(card.quantity ?? 1) > 1 ? `${card.quantity}×` : '', card.inDeck ? 'in your decks' : card.reserved ? 'on a Maybeboard' : ''].filter(Boolean).join(' · '),
                  card: { name: card.name, side: 'gives' as const },
                })),
              }]
            : [],
          empty: `You own nothing on ${shown}'s wantlist.`,
        }
      }
      case 'need': {
        const key = normalizeDeckIdentityKey(other)
        const { cards } = await $fetch<WantlistResponse>(`/api/players/${encodeURIComponent(user.value ?? '')}/wantlist`)
        const entries = cards.flatMap((card) => {
          const owner = card.owners?.find((entry) => normalizeDeckIdentityKey(entry.playerName) === key)
          if (!owner) return []
          return [{
            text: [owner.quantity > 1 ? `${owner.quantity}×` : '', owner.inDeck ? 'in a deck of theirs' : owner.reserved ? 'on a Maybeboard' : ''].filter(Boolean).join(' · '),
            card: { name: card.name, side: 'gets' as const },
          }]
        })
        return { title: 'You want', groups: entries.length ? [{ title: `Cards ${shown} owns`, entries }] : [], empty: `${shown} owns nothing on your wantlist.` }
      }
      case 'tickets': {
        const { tickets } = await $fetch<{ tickets: TicketRecord[] }>('/api/tickets')
        const entries = tickets.filter((ticket) => ticket.status === 'open').map((ticket) => ({
          player: ticket.author,
          text: `${TICKET_CATEGORY_LABELS[ticket.category]}: ${ticket.title}`,
          path: `/tickets?ticket=${ticket.id}`,
        }))
        return { title: 'Open tickets', groups: entries.length ? [{ title: 'Newest first', entries }] : [], empty: 'No open tickets.' }
      }
      case 'vs':
      case 'last':
      case 'rank': {
        await init()
        if (!loaded.value) throw new Error('The standings could not be loaded')
        const me = user.value ?? ''
        if (name === 'last') {
          return { title: `Last game with ${shown}`, groups: lastGameGroups(me, other, games.value, gameRecords.value), empty: `You and ${shown} have not played together yet.` }
        }
        return name === 'vs'
          ? { title: `You against ${shown}`, groups: versusGroups(me, other, shown, games.value, gameRecords.value), empty: `You and ${shown} have not played together yet.` }
          : { title: 'You two', groups: rankGroups([me, other], standings.value), empty: 'Neither of you is in the standings yet.' }
      }
      case 'stakes':
        return await stakesAnswer()
      default: {
        const groups = helpGroups(isAdmin.value, Boolean(tablePod.value))
        // THE KILLING JOKE (composables/useChat laughWithFblthp): only in his chat, while nobody has it.
        if (normalizeDeckIdentityKey(other) === FBLTHP.key && !isUnlockFound('joker')) {
          groups.push({ title: 'Only with Fblthp', full: true, entries: [
            { text: '@lol\nMake him laugh', insert: '@lol' },
            { text: '@rofl\nMake him laugh until he cannot stop', insert: '@rofl' },
          ] })
        }
        return { title: 'Commands', groups }
      }
    }
  }

  /** The answer to @stakes: every place you could finish this table's game, and what it does to your MMR and rank. */
  async function stakesAnswer(): Promise<Omit<ChatNote, 'command'>> {
    const title = 'What is at stake'
    const pod = tablePod.value
    if (!pod) return { title, groups: [], empty: 'Sit down at a game table first.' }
    if (pod.seats.length < MIN_RECORDED_PLAYERS || pod.seats.length > MAX_RECORDED_PLAYERS) {
      return { title, groups: [], empty: `Nothing: only games of ${MIN_RECORDED_PLAYERS} to ${MAX_RECORDED_PLAYERS} players go into the league.` }
    }
    await init()
    if (!loaded.value) throw new Error('The standings could not be loaded')
    if (isLeagueOver(settings.value)) return { title, groups: [], empty: 'Nothing: the league is over.' }
    const stakes = await buildGameStakes({
      you: pod.you,
      seats: pod.seats,
      games: games.value,
      gameRecords: gameRecords.value,
      players: players.value,
      commanders: commanders.value,
      settings: rawSettings.value,
      isDormant,
    })
    if (!stakes) return { title, groups: [], empty: 'You have no seat at this table.' }
    return { title, groups: stakeGroups(stakes) }
  }

  /** Puts a card on the player's wantlist, and tells who has it. */
  async function want(card: string, other: string): Promise<Omit<ChatNote, 'command'>> {
    const result = await wantlist.add(card)
    // It is on the list by now: without its owners the answer is only shorter.
    const mine = await $fetch<WantlistResponse>(`/api/players/${encodeURIComponent(user.value ?? '')}/wantlist`).catch(() => null)
    const owners = mine?.cards.find((entry) => cardNameKey(entry.name) === cardNameKey(result.card))?.owners?.map((owner) => owner.playerName)
    const text = owners?.length
      ? `${owners.map(displayName).join(', ')} ${owners.length === 1 ? 'owns' : 'own'} it`
      : [owners || result.set ? 'nobody to trade it with yet' : '', result.set ?? ''].filter(Boolean).join(' · ')
    const here = owners?.some((name) => normalizeDeckIdentityKey(name) === normalizeDeckIdentityKey(other))
    return {
      title: 'Your wantlist',
      groups: [{
        title: result.added ? 'Added' : 'On it already',
        full: true,
        entries: [{ text, card: { name: result.card, ...(here ? { side: 'gets' as const } : {}) } }],
      }],
    }
  }

  const messageOf = (error: any, fallback: string) => error?.data?.statusMessage ?? fallback

  /** Sends a request whose message comes back over the realtime connection too, unless that is down. */
  async function post(url: string, body: object) {
    const { message } = await $fetch<{ message: ChatMessage | null }>(url, { method: 'POST', body })
    if (message) receiveChatMessage(message)
    return message
  }

  /**
   * Runs a command written in the chat with `other`. Call it straight from the key press or
   * click: a quick game opens a window, which the browser allows only then. `to`: the chat its
   * answer goes into, if not the one shown in the chat window (one in a window of its own).
   */
  async function runChatCommand({ name, rest, error }: ParsedChatCommand, text: string, other: string, to?: string): Promise<Outcome> {
    if (error) return { done: false, error }
    const otherKey = normalizeDeckIdentityKey(other)
    const refusal = otherKey === FBLTHP.key && FBLTHP_REFUSALS[name]
    if (refusal) {
      fblthpSays(refusal)
      return { done: true }
    }
    const tomRefusal = otherKey === TOM.key && TOM_REFUSALS[name]
    if (tomRefusal) {
      tomSays(tomRefusal)
      return { done: true }
    }
    if (name === 'game') {
      const failure = startQuickGame(text)
      return { done: !failure, error: failure }
    }
    // A list too long for a note: it opens in the admin popup.
    if (name === 'foils') {
      openAdminTask({ kind: 'foils' })
      return { done: true }
    }
    // Written into this chat, whichever is open by the time the answer is there.
    const write = noteWriter(to)
    try {
      switch (name) {
        case 'trade': {
          const offer = await offerQuickTrade(other, text)
          return { done: offer.sent, error: offer.error }
        }
        case 'resolve-wants': {
          // The best cross trade opens in its popup; without one, a note says why.
          const result = await crossTrade.plan()
          if (!result.plan) {
            write({
              command: name,
              title: 'No cross trade found',
              groups: [],
              empty: !result.wanted
                ? 'Your wantlist is empty. Put cards on it with @want: [Card].'
                : !result.offered
                  ? 'Nobody has a free copy of a card on your wantlist: cards in decks and Maybeboards stay with their players.'
                  : `${result.offered} of your ${result.wanted} wanted cards are free with other players, but no loop of trades closes for them yet.`,
            })
          }
          return { done: true }
        }
        case 'deck': {
          const deck = bracketed(rest)
          if (!deck) return { done: false, error: 'Write it like this: @deck: [Commander]' }
          await post('/api/chat/deck', { to: other, deck })
          return { done: true }
        }
        case 'want': {
          const card = bracketed(rest)
          if (!card) return { done: false, error: 'Write it like this: @want: [Card]' }
          write({ command: name, ...await want(card, other) })
          return { done: true }
        }
        case 'remind': {
          if (!/^trades?$/i.test(rest)) return { done: false, error: 'Write it like this: @remind: trade' }
          if (!await post('/api/chat/remind', { to: other })) {
            write({ command: name, title: 'Trade reminder', groups: [], empty: `${displayName(other)} is offline and gets your reminder as a missive.` })
          }
          return { done: true }
        }
        case 'date': {
          const proposal = parseGameNightCommand(rest)
          if ('error' in proposal) return { done: false, error: proposal.error }
          const night = await gameNights.propose(proposal)
          write({
            command: name,
            title: 'Game night proposed',
            groups: [{
              title: `${formatDay(night.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} · from ${night.from}`,
              full: true,
              entries: [{ text: `${night.title}\nNot an official event · ${registeredText(night.attendees.length)}`, path: '/dates' }],
            }],
          })
          return { done: true }
        }
        case 'ticket': {
          const ticket = parseTicket(rest)
          if (!ticket) return { done: false, error: 'Write it like this: @ticket: [bug] What it is about. Types: feature, bug, rule, balance, other' }
          const filed = (await $fetch<{ ticket: TicketRecord }>('/api/tickets', { method: 'POST', body: ticket })).ticket
          write({
            command: name,
            title: 'Ticket filed',
            groups: [{ title: TICKET_CATEGORY_LABELS[filed.category], entries: [{ text: filed.title, path: `/tickets?ticket=${filed.id}` }] }],
          })
          // The tickets page, if it is open.
          void refreshNuxtData('tickets:all')
          return { done: true }
        }
        case 'announce': {
          if (!await askConfirm({ title: 'Announce this to every player?', message: `“${rest}”`, confirmLabel: 'Announce' })) return { done: false }
          const { sent } = await $fetch<{ sent: number }>('/api/admin/announce', { method: 'POST', body: { text: rest } })
          write({
            command: name,
            title: 'Announced',
            groups: [{ title: `Sent to ${sent} player${sent === 1 ? '' : 's'}`, admin: true, entries: [{ text: rest }] }],
          })
          return { done: true }
        }
        default:
          write({ command: name, ...await answer(name, other) })
          return { done: true }
      }
    } catch (failure) {
      return { done: false, error: messageOf(failure, `@${name} did not work. Please try again.`) }
    }
  }

  return { runChatCommand }
}

const signed = (value: number, digits = 0) => {
  const text = value.toFixed(digits)
  return Number(text) > 0 ? `+${text}` : Number(text) === 0 ? '±0' : text
}
const tierName = (tier: string) => tier.charAt(0).toUpperCase() + tier.slice(1)

function stakeGroups(stakes: GameStakes): NoteGroup[] {
  const now = stakes.rank ? `#${stakes.rank}` : 'unranked'
  const rankMove = (rank: number) => {
    if (!rank) return ''
    if (!stakes.rank) return `enters at #${rank}`
    if (rank === stakes.rank) return `stays #${rank}`
    return `#${stakes.rank} → #${rank} (${rank < stakes.rank ? 'up' : 'down'} ${Math.abs(rank - stakes.rank)})`
  }
  return [
    {
      title: 'Now',
      full: true,
      entries: [{
        player: stakes.you,
        text: [
          `${now} of ${stakes.totalPlayers}${stakes.rating !== null ? ` · rating ${stakes.rating.toFixed(2)}` : ''}`,
          `${stakes.commander}: ${Math.round(stakes.mmr)} MMR (${tierName(stakes.tier)})`,
        ].join('\n'),
      }],
    },
    {
      title: 'If you finish',
      full: true,
      entries: stakes.outcomes.map((outcome) => ({
        text: [
          `${getPlacementLabel(outcome.placement)} · ${signed(outcome.mmrDelta, 1)} MMR → ${Math.round(outcome.mmrAfter)}${outcome.tierAfter !== stakes.tier ? ` (${tierName(outcome.tierAfter)})` : ''}`,
          [rankMove(outcome.rank), `rating ${outcome.rating.toFixed(2)}${stakes.rating !== null ? ` (${signed(outcome.rating - stakes.rating, 2)})` : ''}`].filter(Boolean).join(' · '),
        ].join('\n'),
      })),
    },
    {
      title: 'The others, in the order assumed above',
      entries: stakes.opponents.map((opponent) => ({
        player: opponent.name,
        text: `${opponent.commander}: ${Math.round(opponent.mmr)} MMR`,
      })),
    },
  ]
}
