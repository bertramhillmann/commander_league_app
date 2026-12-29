import { splitCardReferences } from './cardpool'
import { normalizeDeckIdentityKey } from './deckLinks'

/**
 * Commentary on a game, written by a player before the result is saved.
 * The text names cards in [brackets] and players with an @. Players are stored by
 * their internal name, so a mention follows a player who changes their display name.
 */
export interface GameComment {
  /** Internal name of the player who wrote it. */
  author: string
  text: string
  createdAt?: string | Date
}

export const GAME_COMMENT_MAX = 500

/** A comment as it may be stored: one tidy line of text, empty for anything unusable. */
export function normalizeGameComment(value: unknown): string {
  if (typeof value !== 'string') return ''
  return value.replace(/\s+/g, ' ').trim().slice(0, GAME_COMMENT_MAX).trim()
}

/** A player a comment can mention: by the internal name, or the name they show. */
export interface MentionablePlayer {
  name: string
  displayName: string
}

export interface GameCommentPart {
  text: string
  /** The card this part names. */
  card?: string
  /** Internal name of the player this part mentions. */
  player?: string
}

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Finds "@Name" of the given players; undefined when nobody can be mentioned. */
function mentionFinder(players: MentionablePlayer[]) {
  const byKey = new Map<string, string>()
  // Internal names last: they are the identifiers, so they win over someone's display name.
  for (const player of players) byKey.set(normalizeDeckIdentityKey(player.displayName), player.name)
  for (const player of players) byKey.set(normalizeDeckIdentityKey(player.name), player.name)
  // The longest name first, so "@Anna Lena" is not read as "@Anna".
  const spellings = [...new Set(players.flatMap((player) => [player.name, player.displayName]))]
    .filter(Boolean)
    .sort((left, right) => right.length - left.length)
  if (!spellings.length) return undefined
  // Whole names only: neither "mail@franz" nor "@Franzi" mentions Franz.
  const pattern = new RegExp(`(?<![\\p{L}\\p{N}_])@(${spellings.map(escapeRegExp).join('|')})(?![\\p{L}\\p{N}_])`, 'giu')
  return { pattern, nameOf: (spelling: string) => byKey.get(normalizeDeckIdentityKey(spelling)) }
}

/** Splits a comment into plain text, cards and players; an unknown "@name" stays plain text. */
export function splitGameComment(text: string, players: MentionablePlayer[]): GameCommentPart[] {
  const finder = mentionFinder(players)
  const shownNames = new Map(players.map((player) => [player.name, player.displayName]))
  return splitCardReferences(text).flatMap((part): GameCommentPart[] => {
    if (part.card || !finder) return [part]
    const parts: GameCommentPart[] = []
    let last = 0
    for (const match of part.text.matchAll(finder.pattern)) {
      const player = finder.nameOf(match[1]!)
      if (!player) continue
      if (match.index > last) parts.push({ text: part.text.slice(last, match.index) })
      parts.push({ text: shownNames.get(player) || player, player })
      last = match.index + match[0].length
    }
    if (last < part.text.length) parts.push({ text: part.text.slice(last) })
    return parts
  })
}

/** The text to store for what someone typed: mentions by display name become the internal name. */
export function storedGameComment(text: string, players: MentionablePlayer[]): string {
  return normalizeGameComment(splitGameComment(text, players)
    .map((part) => (part.card ? `[${part.card}]` : part.player ? `@${part.player}` : part.text))
    .join(''))
}
