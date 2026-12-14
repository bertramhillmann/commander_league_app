<template>
  <!-- The card scanner, opened from anywhere (user menu, dashboard, cardpool): see useCardImport. -->
  <Teleport to="body">
    <ScannerCardScanner
      v-if="request"
      :deck-label="request.deck?.label"
      :context="request.context"
      :save="saveCards"
      @close="closeCardImport"
    />
    <p v-if="toast" class="import-host-toast" role="status">{{ toast }}</p>
  </Teleport>
</template>

<script setup lang="ts">
import { CARD_SOURCE_LABELS } from '~/utils/cardpool'
import type { ScannedCard, ScanSaveResult } from '~/utils/scanner/types'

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

/**
 * Adds the confirmed cards. Opened for one source, they go in right away;
 * otherwise the player says where they came from first. Errors (and a
 * cancelled question) go back to the scanner's review, which stays open.
 */
async function saveCards(cards: ScannedCard[]): Promise<ScanSaveResult> {
  const current = request.value
  if (!current || !user.value) throw new Error('Sign in to add cards.')
  const source = current.source ?? await askCardSource({ count: cards.length, context: current.context ?? (current.deck ? `Deck · ${current.deck.label}` : 'Cardpool') })
  if (!source) throw new Error('Choose where the cards come from to add them.')

  const result = await $fetch<{ cards: number, added: number }>(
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
    : `${copies} added to your cardpool (${CARD_SOURCE_LABELS[source.kind]})${current.deck ? ` and ${current.deck.label}` : ''}.`
  showToast(source.kind === 'initial' && source.finalize ? `${where} Your starting set is finalized.` : where)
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
