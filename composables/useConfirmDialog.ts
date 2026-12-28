/** A yes/no question on screen, styled like the admin dialogs. */
export interface ConfirmQuestion {
  /** The question itself, e.g. "Delete the deck Atraxa?". */
  title: string
  /** What happens if the player agrees. */
  message?: string
  /** A highlighted warning under the message, e.g. "You own this card already". */
  notice?: string
  /** A red confirm button, for actions that remove or decline something. */
  danger?: boolean
  /** Shown above the title; "Please confirm" by default. */
  eyebrow?: string
  /** The confirm button's text; "Confirm" by default. */
  confirmLabel?: string
  /** The cancel button's text; "Cancel" by default. */
  cancelLabel?: string
  resolve: (confirmed: boolean) => void
}

// Client only: questions are asked after a click, never during the server render.
const question = shallowRef<ConfirmQuestion | null>(null)

/**
 * Asks the player to confirm an action, in place of window.confirm. Resolves to
 * false when they cancel. One dialog for the whole app (components/UI/ConfirmDialog.vue, in app.vue).
 */
export function useConfirmDialog() {
  function askConfirm(options: Omit<ConfirmQuestion, 'resolve'>) {
    question.value?.resolve(false)
    return new Promise<boolean>((resolve) => {
      question.value = {
        ...options,
        resolve: (confirmed) => {
          question.value = null
          resolve(confirmed)
        },
      }
    })
  }
  return { question, askConfirm }
}
