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
  /** A checkbox under the text with this label, e.g. "Don't warn me again" (askConfirmWithCheckbox). */
  checkbox?: string
  resolve: (confirmed: boolean, checked: boolean) => void
}

// Client only: questions are asked after a click, never during the server render.
const question = shallowRef<ConfirmQuestion | null>(null)

/**
 * Asks the player to confirm an action, in place of window.confirm. Resolves to
 * false when they cancel. One dialog for the whole app (components/UI/ConfirmDialog.vue, in app.vue).
 */
export function useConfirmDialog() {
  function ask(options: Omit<ConfirmQuestion, 'resolve'>) {
    question.value?.resolve(false, false)
    return new Promise<{ confirmed: boolean, checked: boolean }>((resolve) => {
      question.value = {
        ...options,
        resolve: (confirmed, checked) => {
          question.value = null
          resolve({ confirmed, checked })
        },
      }
    })
  }

  async function askConfirm(options: Omit<ConfirmQuestion, 'resolve' | 'checkbox'>) {
    return (await ask(options)).confirmed
  }

  /** The same with a checkbox: also says whether it was ticked. */
  function askConfirmWithCheckbox(options: Omit<ConfirmQuestion, 'resolve'> & { checkbox: string }) {
    return ask(options)
  }

  return { question, askConfirm, askConfirmWithCheckbox }
}
