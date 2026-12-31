import type { ChatCommandName } from './chatCommands'

/**
 * Tom, everyone's first friend (unlock 'tom', utils/unlocks). Like Fblthp (utils/fblthp) he
 * is no player and only exists in the browser (composables/useChat): nothing written to him
 * is sent.
 *
 * The first player online after midnight (German time) finds him in their players widget
 * (server/utils/tom). Whatever they write to him that is no command, he answers with a friend
 * request. Accepting it unlocks his icon, and from then on he takes Fblthp's place in that
 * player's chat, saying nice things instead of mean ones.
 */
export const TOM = { key: 'tom', name: 'Tom' }

/** What he says when his chat opens (a friend only). `alone`: no other player is online. */
export const tomGreeting = (player: string, alone: boolean) =>
  (alone ? `Nobody else online? No problem ${player}, I am always here for you :)` : `Hey ${player}! So good to see you :)`)

/** His answer to a host's message, next to the friend request. */
export const TOM_REQUEST_LINES = [
  'Hi! I am Tom. Want to be friends?',
  'Hey there! I would love to be your friend :)',
  'Hi! Did you see my friend request?',
]

/** Once a friend accepted. */
export const TOM_THANKS = 'Thanks for the add! I have the most friends in the world, and now you are one of them :)'
/** Once a host declined. */
export const TOM_DECLINED = 'No worries! My door is always open. Write me anytime :)'
/** The request came too late: another night has begun. */
export const TOM_GONE = 'Oh no, I have to run, it is a new day already. Maybe we meet another night :)'

export const TOM_BRAG = 'I have the most friends in the world'

const NICE_THINGS = [
  'You are doing great, seriously',
  'Love that for you',
  'That is so cool! Tell me more',
  'Your deck looks awesome. I mean it',
  'Have you updated your Top 8 lately? I hope I am still in it :)',
  'I believe in you. And in your mana base',
  'You are one of my favourite people. And I know a lot of people',
  'Good luck in your next game!',
  'Remember to take breaks. And drink some water!',
  'Haha, classic you',
  'Every great player started with one friend. You have me',
  'Your profile song is a banger',
  'Thanks for being here :)',
  'You light up my whole network',
  'Whatever happens at the table, I am proud of you',
]

/** His answer to anything that is no command; never the same one twice in a row. Now and then he brags. */
export function tomReply(last?: string) {
  if (last !== TOM_BRAG && Math.random() < 0.15) return TOM_BRAG
  const choices = NICE_THINGS.filter((line) => line !== last)
  return choices[Math.floor(Math.random() * choices.length)]!
}

/** What he says to the commands that need a real player on the other side. */
export const TOM_REFUSALS: Partial<Record<ChatCommandName, string>> = {
  trade: 'I would trade you anything, but all I have is friends. Millions of them',
  deck: 'I bet your deck is amazing! Show it to the others, they will love it',
  remind: 'No need, I never forget a friend :)',
  player: 'I am Tom. Everyone\'s first friend',
  approve: 'I approve of you! That is all I can approve though',
}
