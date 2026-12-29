<template>
  <!-- The card scanner, opened from anywhere (user menu, dashboard, cardpool): see useCardImport. -->
  <Teleport to="body">
    <ScannerCardScanner
      v-if="request && chosenSource"
      :deck-label="request.deck?.label"
      :context="request.context"
      :preferred-set="preferredSet"
      :booster="booster"
      :save="saveCards"
      @close="closeCardImport"
    />
    <p v-if="toast" class="import-host-toast" role="status">{{ toast }}</p>
  </Teleport>
</template>

<script setup lang="ts">
import { CARD_SOURCE_LABELS } from '~/utils/cardpool'
import type { CardImportRequest } from '~/composables/useCardImport'
import type { CardSourceChoice, CardSourceOptions } from '~/utils/cardSourceOptions'
import type { ScannedCard, ScanSaveResult } from '~/utils/scanner/types'
import type { StarterStatus } from '~/utils/starterSets'

type InitialProgress = { boostersAdded: number, boosters: number, finalized: boolean, overshoot: number }

/** After a booster of the starting display: how many are left, and copies past the display. */
function initialToast(added: number, initial: InitialProgress) {
  const left = Math.max(0, initial.boosters - initial.boostersAdded)
  const booster = `Booster ${initial.boostersAdded} of ${initial.boosters}: ${added} card${added === 1 ? '' : 's'} added.`
  const over = initial.overshoot
    ? ` ${initial.overshoot} card${initial.overshoot === 1 ? ' is' : 's are'} past your display's card count and wait${initial.overshoot === 1 ? 's' : ''} for an admin.`
    : ''
  return initial.finalized
    ? `${booster}${over} That was the last booster: your starting set is complete.`
    : `${booster}${over} ${left} booster${left === 1 ? '' : 's'} left.`
}

const { user } = useAuth()
const { request, completed, closeCardImport } = useCardImport()
const { askCardSource } = useCardSourcePrompt()
useScrollLock(() => Boolean(request.value))

const toast = ref('')
let toastTimer: ReturnType<typeof setTimeout> | undefined
function showToast(message: string) {
  toast.value = message
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => (toast.value = ''), 5000)
}
onBeforeUnmount(() => clearTimeout(toastTimer))

const contextOf = (current: CardImportRequest) => current.context ?? (current.deck ? `Deck · ${current.deck.label}` : 'Cardpool')

/** Where the cards being scanned come from, and the set that means, if any: the scanner expects that set's cards. */
const chosenSource = ref<CardSourceChoice | null>(null)
const preferredSet = ref<{ code: string, name: string } | null>(null)
/** Scanning a booster of the starting display: its number and card count, for the scanner's counter. */
const booster = ref<{ cards: number, number: number, of: number } | null>(null)

// Opened without a source, the player says where the cards come from before scanning:
// Done then adds them at once, and a Looster's or the starting set's set is known from
// the start. Cancelling the question closes the scanner.
watch(request, async (current) => {
  chosenSource.value = null
  preferredSet.value = null
  booster.value = null
  if (!current) return
  const chosen = current.source ?? await askCardSource({ context: contextOf(current), askSet: true, confirmLabel: 'Scan cards' })
  if (request.value !== current) return
  if (!chosen) {
    closeCardImport()
    return
  }
  chosenSource.value = chosen
  const [set, display] = await Promise.all([setOfSource(chosen), boosterOfSource(chosen)])
  if (request.value !== current) return
  preferredSet.value = set
  booster.value = display
}, { immediate: true })

/** The starting display's next booster, when the cards are its: every scan adds one booster. */
async function boosterOfSource(choice: CardSourceChoice) {
  if (choice.kind !== 'initial') return null
  try {
    const status = await $fetch<StarterStatus>('/api/starter/status')
    const display = status.display
    if (!display || status.finalized) return null
    return { cards: display.cardsPerBooster, number: Math.min(display.boostersAdded + 1, display.boosters), of: display.boosters }
  } catch {
    return null
  }
}

/** The set a source stands for: named in the choice, or the Looster's or the starting set's on the server. */
async function setOfSource(choice: CardSourceChoice): Promise<{ code: string, name: string } | null> {
  if (choice.set) return { code: choice.set.toLowerCase(), name: choice.setName || choice.set.toUpperCase() }
  if (!user.value || (choice.kind !== 'looster' && choice.kind !== 'initial')) return null
  try {
    const options = await $fetch<CardSourceOptions>(`/api/players/${encodeURIComponent(user.value)}/card-sources`)
    const found = choice.kind === 'initial' ? options.initialSet : options.loosters.find((looster) => looster.id === choice.purchaseId)
    return found?.set ? { code: found.set.toLowerCase(), name: found.setName || found.set.toUpperCase() } : null
  } catch {
    return null
  }
}

/**
 * Adds the confirmed cards, to the source chosen when the scanner opened (asked again
 * only if that is somehow missing). Errors (and a cancelled question) go back to the
 * scanner's review, which stays open.
 */
async function saveCards(cards: ScannedCard[]): Promise<ScanSaveResult> {
  const current = request.value
  if (!current || !user.value) throw new Error('Sign in to add cards.')
  const source = chosenSource.value ?? await askCardSource({ count: cards.length, context: contextOf(current) })
  if (!source) throw new Error('Choose where the cards come from to add them.')

  const result = await $fetch<{ cards: number, added: number, initial?: InitialProgress, eventSet?: { boostersAdded: number, boosters: number }, banned?: Array<{ name: string, set: string }> }>(
    `/api/players/${encodeURIComponent(user.value)}/cardpool/scan`,
    {
      method: 'POST',
      body: {
        cards: cards.map((card) => ({ name: card.name, ...(card.printing ? { printing: card.printing } : {}) })),
        source,
        ...(current.deck ? { commanderName: current.deck.commanderName } : {}),
      },
    },
  )
  closeCardImport()
  completed.value++

  const copies = `${result.added} card${result.added === 1 ? '' : 's'}`
  const where = source.kind === 'irregular'
    ? `${copies} added as irregular. An admin has to confirm them before they can go into a deck.`
    : source.kind === 'draft'
      ? `${copies} added as Event-Set${result.eventSet ? ` (booster ${result.eventSet.boostersAdded} of ${result.eventSet.boosters})` : ''}. They stay pending until an admin confirms them.`
      : `${copies} added to your cardpool (${CARD_SOURCE_LABELS[source.kind]})${current.deck ? ` and ${current.deck.label}` : ''}.`
  const banned = result.banned?.length ? ` Banned, not added: ${result.banned.map((card) => `${card.name} (${card.set.toUpperCase()})`).join(', ')}.` : ''
  showToast((result.initial
    ? initialToast(result.added, result.initial)
    : source.kind === 'initial' && source.finalize ? `${where} Your starting set is finalized.` : where) + banned)
  return result
}
</script>

<style lang="scss" scoped>
.import-host-toast {
  position: fixed;
  left: 50%;
  bottom: $spacing-6;
  z-index: 10002;
  max-width: min(520px, calc(100vw - 2rem));
  padding: 10px 16px;
  border: 1px solid rgba($color-accent, 0.35);
  background: #0e0c0a;
  box-shadow: 0 14px 30px -12px rgba(0, 0, 0, 0.95);
  color: $color-text;
  font-size: $font-size-sm;
  transform: translateX(-50%);
}
</style>
