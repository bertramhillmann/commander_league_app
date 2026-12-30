import type { ChatCommandName } from './chatCommands'

/**
 * Fblthp, the lost homunculus: who you chat with when there is nobody else to chat with.
 * He is no player and only exists in the browser (composables/useChat): nothing written to
 * him is sent, but the chat's commands work there as in any other. His portrait is
 * assets/img/fblthp.webp.
 */
export const FBLTHP = { key: 'fblthp', name: 'Fblthp' }

/** What he says when his chat opens. `alone`: no other player is online. */
export const fblthpGreeting = (player: string, alone: boolean) =>
  (alone ? `hmm ${player}, seems you have no friends` : `Hey ${player}, are you lost too?`)

const DISMISSALS = [
  'I dont understand you',
  'you boring, leave me alone',
  'what?',
  'no.',
  'do I know you?',
  'I was looking for the exit, not for you',
  'shh, I am drinking',
  'that was a lot of words for nothing',
  'maybe try someone with two eyes',
  'I stopped reading after the first letter',
  'cool. anyway',
  'ask someone who cares. if you find someone, tell me where we are',
  'go play a land or something',
  'I only have one eye and I am rolling it',
  'are you still here?',
  'is this about the pinecone? it is mine',
  'you talk like a tapped Island',
  'I would answer, but I dont want to',
]

/** His answer to anything that is no command; never the same one twice in a row. */
export function fblthpReply(last?: string) {
  const choices = DISMISSALS.filter((line) => line !== last)
  return choices[Math.floor(Math.random() * choices.length)]!
}

/** What he says to the commands that need a real player on the other side. */
export const FBLTHP_REFUSALS: Partial<Record<ChatCommandName, string>> = {
  trade: 'I have no cards. I lost them. I lost everything',
  deck: 'I looked at your deck. I got lost in it. no thanks',
  remind: 'remind me of what? I dont even know where I am',
  date: 'a game night? I would never find my way there',
  player: 'there is nothing to know about me',
  approve: 'I am not waiting for anything. except the way home',
}
