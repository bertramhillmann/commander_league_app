/**
 * THERE IS NO COW LEVEL (unlock 'cowking', server/utils/cowLevel). Shared by the chat (which
 * notices the words) and the server (which builds the level).
 */
export const COW_KING = { key: 'cowking', name: 'Cow King' }

/** The words, in any chat, any case; "now" too, as the user first wrote it. */
export const COW_LEVEL_WORDS = /\bthere\s+is\s+no[w]?\s+cow\s+level\b/i

export const COW_COUNT = 100
