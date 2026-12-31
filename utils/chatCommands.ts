import { splitGameComment, type MentionablePlayer } from './gameComments'
import type { NoteGroup } from './chatNotes'
import { GAME_NIGHT_COMMAND_USAGE } from './gameNights'
import { QUICK_GAME_EXAMPLE } from './quickGame'
import { QUICK_TRADE_EXAMPLE } from './quickTrade'
import { isTicketCategory, TICKET_CATEGORIES, TICKET_CATEGORY_LABELS, TICKET_TITLE_MAX_LENGTH, type TicketCategory } from './tickets'

/**
 * Chat commands. "@word" alone shows something to its writer only; "@word: …" does something.
 * None of them is sent as a message (composables/useChatCommands runs them).
 */

export interface ChatCommand {
  name: string
  /** What it does, in the suggestions and in @help. */
  hint: string
  /** How to write it. Only commands that do something have one: the others are just "@name". */
  usage?: string
  admin?: boolean
  /** Only while seated at a game table (/play/table). */
  table?: boolean
}

const COMMANDS = [
  { name: 'help', hint: 'All commands' },
  { name: 'tasks', hint: 'What you still have to do' },
  { name: 'wants', hint: 'Your cards the other player wants' },
  { name: 'need', hint: 'Cards you want that the other player has' },
  { name: 'resolve-wants', hint: 'Finds a cross trade with several players that gets you cards of your wantlist' },
  { name: 'vs', hint: 'Your record against the other player' },
  { name: 'last', hint: 'Your last game with the other player' },
  { name: 'rank', hint: 'Both your places in the standings' },
  { name: 'tickets', hint: 'All open tickets' },
  { name: 'stakes', hint: 'What this game means for your commander MMR and your rank', table: true },
  { name: 'trade', hint: 'Offers a quick trade, your side first', usage: QUICK_TRADE_EXAMPLE },
  { name: 'want', hint: 'Puts a card on your wantlist', usage: '@want: [Card]' },
  { name: 'game', hint: 'Opens a lobby with players who are online', usage: QUICK_GAME_EXAMPLE },
  { name: 'deck', hint: 'Lets the other player look at one of your decks, once', usage: '@deck: [Commander]' },
  { name: 'remind', hint: 'Reminds the other player of your trades', usage: '@remind: trade' },
  { name: 'date', hint: 'Proposes a game night on the Events page; the time is pm: 7 is 19:00', usage: GAME_NIGHT_COMMAND_USAGE },
  { name: 'ticket', hint: 'Files a ticket', usage: `@ticket: [${TICKET_CATEGORIES.join(' | ')}] What it is about` },
  { name: 'admin', hint: 'Open admin work', admin: true },
  { name: 'player', hint: 'How the other player stands', admin: true },
  { name: 'approve', hint: 'Decide what the other player waits for', admin: true },
  { name: 'foils', hint: 'All foils by the date they were marked, to ask players for proof', admin: true },
  { name: 'announce', hint: 'Sends a missive to every player', usage: '@announce: Your text', admin: true },
] as const satisfies readonly ChatCommand[]

export type ChatCommandName = typeof COMMANDS[number]['name']

/** The commands this player can use here: `atTable` while seated at a game table. */
export const chatCommands = (isAdmin: boolean, atTable = false): Array<ChatCommand & { name: ChatCommandName }> =>
  [...COMMANDS].filter((command: ChatCommand) => (isAdmin || !command.admin) && (atTable || !command.table))

/** Why a command can't be used here; '' when it can. */
export function unavailableCommand(name: ChatCommandName, isAdmin: boolean, atTable: boolean): string {
  const command: ChatCommand = COMMANDS.find((entry) => entry.name === name)!
  if (command.admin && !isAdmin) return `@${name} is for admins`
  if (command.table && !atTable) return `@${name} works while you sit at a game table`
  return ''
}

/** What to write into the text field for a command, ready to go on or to be sent. */
export function commandInsert(command: ChatCommand) {
  if (!command.usage) return `@${command.name}`
  return command.name === 'remind' ? command.usage : `@${command.name}: `
}

export interface ParsedChatCommand {
  name: ChatCommandName
  /** What follows the colon. */
  rest: string
  /** Why it cannot be run as it is written, or ''. */
  error: string
}

/** The command this text is, or null when it is a message. */
export function parseChatCommand(text: string): ParsedChatCommand | null {
  const match = /^\s*@([a-z]+(?:-[a-z]+)*)\s*(:)?([\s\S]*)$/i.exec(text)
  const command: (ChatCommand & { name: ChatCommandName }) | undefined = match ? COMMANDS.find((entry) => entry.name === match[1]!.toLowerCase()) : undefined
  if (!match || !command) return null
  const rest = match[3]!.trim()
  // "@need some help?" is a message.
  if (!command.usage) return rest ? null : { name: command.name, rest, error: '' }
  // "@game tonight?" is one too, but "@trade [Sol Ring]" only lacks its colon.
  if (!match[2] && rest && !/^[[@]/.test(rest)) return null
  return { name: command.name, rest, error: match[2] && rest ? '' : `Write it like this: ${command.usage}` }
}

/** Looks like a command but is none: says so rather than sending it to the other player. '' for a message. */
export function mistypedCommand(text: string, players: MentionablePlayer[], isAdmin: boolean): string {
  // As the commands were written at first.
  const old = /^\s*(?:(trade)\s*:[^[]*\[|(game)\s*:[\s,;+&]*@)/i.exec(text)
  if (old) return `Commands start with an @: @${(old[1] ?? old[2])!.toLowerCase()}: …`

  const word = /^\s*@([\p{L}\p{N}_-]+)\s*(?::[\s\S]*)?$/u.exec(text)?.[1]?.toLowerCase()
  if (!word || splitGameComment(text, players)[0]?.player) return ''
  const close = chatCommands(isAdmin).find(({ name }) => name.startsWith(word) || word.startsWith(name))
  return `There is no command @${word}. ${close ? `Did you mean @${close.name}?` : 'See all of them with @help.'}`
}

/** The "@wor" a message starts with, while the caret stands in it: its command is being typed. */
export function commandToken(text: string, caret: number): { query: string, start: number, end: number } | null {
  const match = /^(\s*)@([a-z-]*)$/i.exec(text.slice(0, caret))
  if (!match || /^[\p{L}\p{N}:]/u.test(text.slice(caret))) return null
  const query = match[2]!.toLowerCase()
  // Written in full, there is nothing to suggest: Enter sends it.
  if (COMMANDS.some((command: ChatCommand) => command.name === query && !command.usage)) return null
  return { query, start: match[1]!.length, end: caret }
}

/** The open "[…" of "@deck: [", "@want: [" or "@ticket: [" the caret stands in, or null. */
export function commandBracketToken(text: string, caret: number): { query: string, start: number, end: number, of: 'deck' | 'want' | 'ticket' } | null {
  const match = /^\s*@(deck|want|ticket)\s*:\s*\[([^[\]\n]{0,150})$/i.exec(text.slice(0, caret))
  if (!match) return null
  return { query: match[2]!, start: caret - match[2]!.length - 1, end: caret, of: match[1]!.toLowerCase() as 'deck' | 'want' | 'ticket' }
}

/** The one name in brackets, e.g. of "@deck: [Atraxa]"; '' for anything else. */
export const bracketed = (rest: string) => /^\[([^[\]\n]{1,150})\]$/.exec(rest.trim())?.[1]?.trim() ?? ''

/** "[bug] The map is gone": the first line is the title, the rest the description. Null when type or text are missing. */
export function parseTicket(rest: string): { category: TicketCategory, title: string, description: string } | null {
  const match = /^\[([^[\]\n]+)\]\s*([\s\S]+)$/.exec(rest.trim())
  const type = match?.[1]!.trim().toLowerCase()
  const category = TICKET_CATEGORIES.find((entry) => entry === type || TICKET_CATEGORY_LABELS[entry].toLowerCase() === type)
  if (!match || !isTicketCategory(category)) return null
  const text = match[2]!.trim()
  const [first = '', ...more] = text.split('\n')
  if (first.length <= TICKET_TITLE_MAX_LENGTH) return { category, title: first.trim(), description: more.join('\n').trim() }
  // Too long for a title: its beginning is one, and nothing is lost.
  return { category, title: `${first.slice(0, TICKET_TITLE_MAX_LENGTH - 1).replace(/\s+\S*$/, '')}…`, description: text }
}

/** The answer to @help. */
export function helpGroups(isAdmin: boolean, atTable = false): NoteGroup[] {
  const entries = (pick: (command: ChatCommand) => boolean) => chatCommands(isAdmin, atTable).filter(pick).map((command) => ({
    text: `${command.usage ?? `@${command.name}`}\n${command.hint}`,
    insert: commandInsert(command),
  }))
  return [
    { title: 'Shows something, only to you', full: true, entries: entries((command) => !command.admin && !command.usage) },
    { title: 'Does something', full: true, entries: entries((command) => !command.admin && Boolean(command.usage)) },
    { title: 'For admins', admin: true, full: true, entries: entries((command) => Boolean(command.admin)) },
  ].filter((group) => group.entries.length)
}
