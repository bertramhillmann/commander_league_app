import type { CardSourceChoice } from '~/utils/cardSourceOptions'

/** The question on screen: where the cards a player is adding came from. */
export interface CardSourceQuestion {
  /** How many cards are being added, for the dialog's title. */
  count?: number
  /** Shown above the title, e.g. "Cardpool" or "Deck · Atraxa". */
  context?: string
  /** Asked before scanning: the set may be typed for a draft, so the scanner expects the set's cards. */
  askSet?: boolean
  /** The confirm button's text; "Add cards" by default. */
  confirmLabel?: string
  resolve: (choice: CardSourceChoice | null) => void
}

// Client only: the prompt is opened by a click, never during the server render.
const question = shallowRef<CardSourceQuestion | null>(null)

/**
 * Asks the player where the cards they are adding came from (Looster, draft,
 * starting set, irregular). Resolves to null when they cancel. One dialog for
 * the whole app (components/cards/CardSourcePrompt.vue, in app.vue).
 */
export function useCardSourcePrompt() {
  function askCardSource(options: Omit<CardSourceQuestion, 'resolve'> = {}) {
    question.value?.resolve(null)
    return new Promise<CardSourceChoice | null>((resolve) => {
      question.value = {
        ...options,
        resolve: (choice) => {
          question.value = null
          resolve(choice)
        },
      }
    })
  }
  return { question, askCardSource }
}
