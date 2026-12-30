import type { ChatMessage } from '~/utils/chat'
import { bracketed, helpGroups, parseTicket, type ParsedChatCommand } from '~/utils/chatCommands'
import type { ChatNote, NoteGroup } from '~/utils/chatNotes'
import { lastGameGroups, rankGroups, versusGroups } from '~/utils/chatRecord'
import { cardNameKey } from '~/utils/cardpool'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import { FBLTHP, FBLTHP_REFUSALS } from '~/utils/fblthp'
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
  const { init, loaded, games, gameRecords, standings } = useLeagueState()

  /** The groups of a private answer to a command in the chat with `other` (internal name). */
  async function answer(name: ParsedChatCommand['name'], other: string): Promise<Omit<ChatNote, 'command'>> {
    const shown = displayName(other)
    const fetchGroups = async (url: string) => (await $fetch<{ groups: NoteGroup[] }>(url)).groups
    const review = `/api/admin/players/${encodeURIComponent(other)}/review`
    switch (name) {
      case 'tasks':
        return { title: 'Your tasks', groups: await fetchGroups('/api/tasks'), empty: 'Nothing left to do.' }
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
      default:
        return { title: 'Commands', groups: helpGroups(isAdmin.value) }
    }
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
   * click: a quick game opens a window, which the browser allows only then.
   */
  async function runChatCommand({ name, rest, error }: ParsedChatCommand, text: string, other: string): Promise<Outcome> {
    if (error) return { done: false, error }
    const refusal = normalizeDeckIdentityKey(other) === FBLTHP.key && FBLTHP_REFUSALS[name]
    if (refusal) {
      fblthpSays(refusal)
      return { done: true }
    }
    if (name === 'game') {
      const failure = startQuickGame(text)
      return { done: !failure, error: failure }
    }
    // Written into this chat, whichever is open by the time the answer is there.
    const write = noteWriter()
    try {
      switch (name) {
        case 'trade': {
          const offer = await offerQuickTrade(other, text)
          return { done: offer.sent, error: offer.error }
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
