<template>
  <!-- Paper Trade Cards (user menu): scan own cards, pick who gets them, hand them over. See usePaperTrade. -->
  <Teleport to="body">
    <ScannerCardScanner
      v-if="active && own"
      context="Paper trade"
      :own="own"
      :save="handOver"
      @close="closePaperTrade"
    />

    <!-- Who gets the cards: every other player's card. -->
    <div
      v-if="receiverQuestion"
      ref="picker"
      class="paper-pick"
      role="dialog"
      aria-modal="true"
      aria-labelledby="paper-pick-title"
      tabindex="-1"
      @keydown.esc="receiverQuestion.resolve(null)"
    >
      <header class="paper-pick__head">
        <p class="paper-pick__eyebrow">Paper trade</p>
        <h2 id="paper-pick-title" class="paper-pick__title">Who gets {{ cardCount(receiverQuestion.count) }}?</h2>
      </header>
      <PlayersPlayerCarousel v-if="others.length" :entries="others" pick class="paper-pick__players" @pick="receiverQuestion.resolve" />
      <p v-else class="paper-pick__note">{{ loaded ? 'There are no other players yet.' : 'Loading the players…' }}</p>
      <button type="button" class="paper-pick__back" @click="receiverQuestion.resolve(null)">Back to the cards</button>
    </div>

    <div v-if="deckQuestion" class="paper-warning">
      <TradesDeckRemovalWarning
        :cards="deckQuestion.cards"
        intro="When you hand these cards over, they are removed from all your deck lists."
        confirm-label="Remove from decks & hand over"
        @keep="deckQuestion.resolve(false)"
        @confirm="deckQuestion.resolve(true)"
      />
    </div>

    <p v-if="toast" class="paper-toast" role="status">{{ toast }}</p>
  </Teleport>
</template>

<script setup lang="ts">
import type { CardpoolResponse, DeckImpactCard, TradeRecord } from '~/utils/cardpool'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import { createOwnCards, type OwnCards } from '~/utils/scanner/ownCards'
import type { ScannedCard, ScanSaveResult } from '~/utils/scanner/types'

const { user } = useAuth()
const { displayName } = usePlayerNames()
const { active, closePaperTrade } = usePaperTrade()
const { askConfirm } = useConfirmDialog()
const { lastChanged } = useTradeDialog()
const { standings, loaded, init } = useLeagueState()
const commanderStats = usePlayerCommanderStats()
useScrollLock(() => active.value)

const cardCount = (count: number) => (count === 1 ? 'this card' : `these ${count} cards`)

const toast = ref('')
let toastTimer: ReturnType<typeof setTimeout> | undefined
function showToast(message: string, duration = 7000) {
  toast.value = message
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => (toast.value = ''), duration)
}
onBeforeUnmount(() => clearTimeout(toastTimer))

// The scanner starts once the cardpool is here: its cards are what is being scanned.
const own = shallowRef<OwnCards | null>(null)
watch(active, async (isActive) => {
  own.value = null
  if (!isActive || !user.value) return
  void init()
  showToast('Loading your cardpool…')
  try {
    const pool = await $fetch<CardpoolResponse>(`/api/players/${encodeURIComponent(user.value)}/cardpool`)
    if (!active.value) return
    own.value = createOwnCards(pool.cards)
    toast.value = ''
  } catch {
    closePaperTrade()
    showToast('Your cardpool could not be loaded. Check your connection and try again.')
  }
}, { immediate: true })

// ── Who gets the cards ───────────────────────────────────────────────────────

const portraits = import.meta.glob('../../assets/img/*.webp', { eager: true, import: 'default' }) as Record<string, string>

const others = computed(() => [...standings.value]
  .filter((player) => normalizeDeckIdentityKey(player.name) !== normalizeDeckIdentityKey(user.value ?? ''))
  .sort((left, right) => left.rank - right.rank)
  .map((player) => ({
    player,
    portrait: portraits[`../../assets/img/${player.name.toLowerCase()}.webp`] ?? null,
    signal: null,
    topCommander: commanderStats.value.get(player.name)?.topCommander ?? null,
    averageMmr: commanderStats.value.get(player.name)?.averageMmr ?? { value: 0, estimated: false },
    peakMmr: commanderStats.value.get(player.name)?.peakMmr ?? null,
  })))

const picker = ref<HTMLElement | null>(null)
const receiverQuestion = shallowRef<{ count: number, resolve: (playerName: string | null) => void } | null>(null)

/** The player picked, or null to go back to the cards. */
async function askReceiver(count: number) {
  const answer = new Promise<string | null>((resolve) => { receiverQuestion.value = { count, resolve } })
  void nextTick(() => picker.value?.focus())
  const receiver = await answer
  receiverQuestion.value = null
  return receiver
}

const deckQuestion = shallowRef<{ cards: DeckImpactCard[], resolve: (agreed: boolean) => void } | null>(null)

/** Whether the cards may leave the decks that play them. */
async function askDeckRemoval(cards: DeckImpactCard[]) {
  const agreed = await new Promise<boolean>((resolve) => { deckQuestion.value = { cards, resolve } })
  deckQuestion.value = null
  return agreed
}

// ── Handing over ─────────────────────────────────────────────────────────────

/** The review's Confirm: pick a player, confirm, and the cards move. null when the player went back. */
async function handOver(scanned: ScannedCard[]): Promise<ScanSaveResult | null> {
  // By the cardpool's name: the catalog names both faces of a double-faced card.
  const cards = scanned.map((card) => ({
    name: own.value?.find(card.name)?.name ?? card.name,
    ...(card.printing ? { printing: card.printing } : {}),
  }))

  let receiver: string | null
  do {
    receiver = await askReceiver(cards.length)
    if (!receiver) return null
  } while (!await askConfirm({
    eyebrow: 'Paper trade',
    title: `Hand ${cardCount(cards.length)} to ${displayName(receiver)}?`,
    message: `${cards.map((card) => card.name).join(', ')}. ${cards.length === 1 ? 'It moves' : 'They move'} from your cardpool to ${displayName(receiver)}'s right away.`,
    confirmLabel: 'Hand over',
  }))

  const send = (acceptDeckRemoval: boolean) =>
    $fetch<{ trade: TradeRecord, matched: boolean }>('/api/trades/paper', { method: 'POST', body: { receiver, cards, acceptDeckRemoval } })
  let result: { trade: TradeRecord, matched: boolean }
  try {
    result = await send(false)
  } catch (error: any) {
    // Some of them are in decks: the player has to agree to them leaving first.
    const impact: DeckImpactCard[] | undefined = error?.data?.data?.deckImpact
    if (!impact) throw error
    if (!await askDeckRemoval(impact)) return null
    result = await send(true)
  }

  closePaperTrade()
  lastChanged.value = result.trade
  const name = displayName(receiver)
  const given = `${cards.length} card${cards.length === 1 ? '' : 's'} handed to ${name}.`
  showToast(result.matched
    ? `${given} With the cards ${name} gave you today, it is one Paper Trade.`
    : `${given} What ${name} gives you back today joins it as one Paper Trade.`)
  return { added: cards.length, cards: cards.length }
}
</script>

<style lang="scss" scoped>
// Above the scanner, below the confirm dialog.
.paper-pick {
  position: fixed;
  inset: 0;
  z-index: 10050;
  display: flex;
  flex-direction: column;
  gap: $spacing-4;
  padding: max($spacing-6, env(safe-area-inset-top)) 0 max($spacing-4, env(safe-area-inset-bottom));
  overflow: hidden auto;
  background:
    radial-gradient(120% 50% at 50% 0%, rgba($color-accent, 0.08), transparent 60%),
    rgb(6, 5, 5);
  color: $color-text;
  outline: none;
}

.paper-pick__head {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: $spacing-2;
  margin-top: auto;
  padding: 0 $spacing-4;
  text-align: center;
}

.paper-pick__eyebrow {
  @include ui-label(0.68rem);
  letter-spacing: 0.3em;
  color: $color-accent;
}

.paper-pick__title {
  font-size: $font-size-2xl;
}

.paper-pick__players {
  flex-shrink: 0;
  width: min(1200px, 100% - #{$spacing-8});
  margin: 0 auto;
}

.paper-pick__note {
  color: $color-text-muted;
  text-align: center;
}

.paper-pick__back {
  align-self: center;
  flex-shrink: 0;
  margin-bottom: auto;
  padding: 9px 18px;
  border: 1px solid $border-color-strong;
  background: rgba(3, 3, 3, 0.7);
  color: $color-text;
  font-family: $font-family-ui;
  font-size: $font-size-sm;
  font-weight: $font-weight-semibold;
  cursor: pointer;

  &:hover,
  &:focus-visible {
    border-color: $color-accent;
    color: $color-accent;
    outline: none;
  }
}

.paper-warning {
  position: fixed;
  inset: 0;
  z-index: 10100;
}

.paper-toast {
  position: fixed;
  left: 50%;
  bottom: $spacing-6;
  z-index: 10002;
  width: max-content;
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
