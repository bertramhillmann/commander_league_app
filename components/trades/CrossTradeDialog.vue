<template>
  <Teleport to="body">
    <Transition name="cross-dialog">
      <div v-if="trade" class="cross-dialog" @mousedown.self="close">
        <section
          ref="panel"
          class="cross-dialog__panel"
          role="dialog"
          aria-modal="true"
          aria-labelledby="cross-dialog-title"
          tabindex="-1"
          @mouseover="onPreviewOver"
          @mousemove="onPreviewMove"
          @mouseleave="hidePreview"
          @focusin="onPreviewOver"
          @focusout="hidePreview"
        >
          <span class="cross-dialog__corner cross-dialog__corner--tl" aria-hidden="true" />
          <span class="cross-dialog__corner cross-dialog__corner--tr" aria-hidden="true" />
          <span class="cross-dialog__corner cross-dialog__corner--bl" aria-hidden="true" />
          <span class="cross-dialog__corner cross-dialog__corner--br" aria-hidden="true" />

          <button type="button" class="cross-dialog__close" aria-label="Close cross trade" @click="close">×</button>

          <div class="cross-dialog__scroll">
            <header class="cross-dialog__head">
              <p class="cross-dialog__eyebrow">Cross trade · proposed by {{ iAm(trade.createdBy) ? 'you' : displayName(trade.createdBy) }}</p>
              <h2 id="cross-dialog-title" class="cross-dialog__title">{{ trade.participants.length }} players, one trade</h2>
              <p class="cross-dialog__status" :class="`cross-dialog__status--${statusTone}`">{{ statusText }}</p>
            </header>

            <!-- Who is in, and what each of them ends up with -->
            <ul class="cross-players">
              <li
                v-for="player in trade.participants"
                :key="player.name"
                class="cross-player"
                :class="{ 'cross-player--me': iAm(player.name), 'cross-player--confirmed': trade.status === 'open' && player.confirmed }"
              >
                <p class="cross-player__name">
                  {{ iAm(player.name) ? 'You' : displayName(player.name) }}
                  <span v-if="trade.status === 'open'" class="cross-player__seal" :title="player.confirmed ? 'Confirmed' : 'Not confirmed yet'">{{ player.confirmed ? '✓' : '·' }}</span>
                </p>
                <p v-if="player.seller" class="cross-player__tag">Paid in L-Points</p>
                <p class="cross-player__line">Gives <strong>{{ formatValueCents(player.givenCents) }}</strong></p>
                <p class="cross-player__line">Gets <strong>{{ formatValueCents(player.receivedCents) }}</strong></p>
                <p v-if="player.points" class="cross-player__line cross-player__line--points">
                  <IconsLPointIcon :size="12" />
                  <strong>{{ player.points > 0 ? '+' : '−' }}{{ formatLoosterPoints(Math.abs(player.points)) }}</strong> L-Points
                </p>
              </li>
            </ul>

            <p v-if="mySummary" class="cross-summary">{{ mySummary }}</p>

            <!-- The ordinary trades it splits into -->
            <h3 class="cross-dialog__section">
              <span class="cross-dialog__rule" aria-hidden="true" />
              The trades it splits into
              <span class="cross-dialog__rule" aria-hidden="true" />
            </h3>

            <div class="cross-pairs">
              <section v-for="(pair, index) in shownPairs" :key="index" class="cross-pair" :class="{ 'cross-pair--mine': pair.mine }">
                <p class="cross-pair__title">
                  {{ label(pair.left) }} <span aria-hidden="true">⇄</span> {{ label(pair.right) }}
                </p>
                <div class="cross-pair__sides">
                  <div v-for="side in pair.sides" :key="side.giver" class="cross-side">
                    <p class="cross-side__label">{{ label(side.giver, true) }} {{ iAm(side.giver) ? 'give' : 'gives' }}</p>
                    <p v-if="!side.cards.length && !side.points" class="cross-side__empty">Nothing</p>
                    <ul v-else class="cross-side__cards">
                      <li v-if="side.points" class="cross-card cross-card--points"><TradesLPointCard :points="side.points" /></li>
                      <li
                        v-for="(card, cardIndex) in side.cards"
                        :key="`${card.name}-${cardIndex}`"
                        class="cross-card"
                        :data-preview-key="cardKey(card)"
                        tabindex="0"
                        :aria-label="card.name"
                      >
                        <img v-if="cardImage(cardKey(card), 'small')" :src="cardImage(cardKey(card), 'small')!" :alt="card.name" loading="lazy" class="cross-card__img" />
                        <span v-else class="cross-card__img cross-card__img--plate">{{ card.name }}</span>
                        <span class="cross-card__name">{{ card.name }}</span>
                        <span class="cross-card__value">{{ card.valueCents === null ? 'no price' : formatValueCents(card.valueCents) }}</span>
                      </li>
                    </ul>
                  </div>
                </div>
              </section>
            </div>

            <footer class="cross-dialog__actions">
              <p class="cross-dialog__hint">{{ hint }}</p>
              <div class="cross-dialog__buttons">
                <template v-if="trade.status === 'plan'">
                  <button type="button" class="cross-dialog__button" :disabled="busy" @click="close">Close</button>
                  <button type="button" class="cross-dialog__button cross-dialog__button--primary" :disabled="busy" @click="run(propose)">
                    Propose to all {{ trade.participants.length }} players
                  </button>
                </template>
                <template v-else-if="trade.status === 'open'">
                  <button type="button" class="cross-dialog__button cross-dialog__button--quiet cross-dialog__button--danger" :disabled="busy" @click="callOff">
                    Call it off
                  </button>
                  <button v-if="myConfirmed" type="button" class="cross-dialog__button" :disabled="busy" @click="run(() => confirm(false))">
                    Withdraw confirmation
                  </button>
                  <button v-else type="button" class="cross-dialog__button cross-dialog__button--primary" :disabled="busy" @click="run(() => confirm(true))">
                    Confirm
                  </button>
                </template>
                <template v-else>
                  <button type="button" class="cross-dialog__button" @click="close">Close</button>
                  <button
                    v-if="trade.outcome === 'completed' && trade.tradeIds?.length"
                    type="button"
                    class="cross-dialog__button cross-dialog__button--primary"
                    @click="openTradesPage"
                  >
                    Open trades page
                  </button>
                </template>
              </div>
            </footer>
            <p v-if="actionError" class="cross-dialog__error" role="alert">{{ actionError }}</p>
          </div>
        </section>
      </div>
    </Transition>

    <img v-if="preview.url" :src="preview.url" alt="" class="cross-dialog-preview" :style="{ left: `${preview.x}px`, top: `${preview.y}px` }" />
  </Teleport>
</template>

<script setup lang="ts">
import {
  cardIdentifierKey,
  fetchCardsByIdentifiers,
  getCardImageUrl,
  type ScryfallCard,
  type ScryfallCardIdentifier,
} from '~/services/scryfallService'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import { formatLoosterPoints } from '~/utils/loosterPoints'
import { formatValueCents } from '~/utils/cardValue'
import { CROSS_TRADE_TOLERANCE, type CrossTradeCard } from '~/utils/crossTrades'

const { displayName } = usePlayerNames()
const { user } = useAuth()
const { current: trade, revision, propose, confirm, cancel, reload, close } = useCrossTrade()
const { question, askConfirm } = useConfirmDialog()
useScrollLock(() => Boolean(trade.value))

const panel = ref<HTMLElement | null>(null)
const busy = ref(false)
const actionError = ref('')

// ── Who is who ───────────────────────────────────────────────────────────────

const myKey = computed(() => normalizeDeckIdentityKey(user.value ?? ''))
const iAm = (name: string) => normalizeDeckIdentityKey(name) === myKey.value
const me = computed(() => trade.value?.participants.find((player) => iAm(player.name)))
const myConfirmed = computed(() => Boolean(me.value?.confirmed))

/** "You" for the signed-in player, else the display name. */
function label(name: string, capital = true) {
  return iAm(name) ? (capital ? 'You' : 'you') : displayName(name)
}

// ── Header ───────────────────────────────────────────────────────────────────

const statusText = computed(() => {
  const current = trade.value
  if (!current) return ''
  if (current.status === 'plan') return 'Plan: nobody has been asked yet.'
  if (current.status === 'open') {
    const waiting = current.participants.filter((player) => !player.confirmed).length
    if (!waiting) return 'Everyone confirmed.'
    return `Waiting for ${waiting} of ${current.participants.length} players to confirm.`
  }
  if (current.outcome === 'completed') return 'Completed. It is now split into ordinary trades.'
  if (current.outcome === 'cancelled') return `Cancelled by ${current.closedBy ? label(current.closedBy) : 'someone'}. Nothing changed hands.`
  return 'Closed.'
})

const statusTone = computed(() => {
  const current = trade.value
  if (!current) return 'neutral'
  if (current.status === 'closed') return current.outcome === 'completed' ? 'done' : 'closed'
  return current.status === 'open' && !myConfirmed.value ? 'turn' : 'neutral'
})

const hint = computed(() => {
  const current = trade.value
  if (!current) return ''
  if (current.status === 'plan') {
    return `Everyone has to confirm, and you confirm by proposing. Nothing can be edited afterwards. Differences over ${Math.round(CROSS_TRADE_TOLERANCE * 100)}% of what a player gives are evened out with L-Points.`
  }
  if (current.status === 'open') {
    return 'Once all players confirmed, the cards and L-Points move through the trades below. Nothing can be changed: confirm, or call it off for everyone.'
  }
  if (current.outcome === 'completed') {
    return current.tradeIds?.length ? 'The cross trade became ordinary two-player trades. You find them on the trades page.' : 'The cross trade became ordinary two-player trades.'
  }
  return ''
})

// ── Pairs, mine first ────────────────────────────────────────────────────────

const shownPairs = computed(() => {
  const current = trade.value
  if (!current) return []
  const pairs = current.pairs.map((pair) => {
    const flip = !iAm(pair.a) && iAm(pair.b)
    const left = flip ? pair.b : pair.a
    const right = flip ? pair.a : pair.b
    const leftGives = flip ? pair.bGives : pair.aGives
    const rightGives = flip ? pair.aGives : pair.bGives
    const leftPays = flip ? pair.bPays : pair.aPays
    const rightPays = flip ? pair.aPays : pair.bPays
    return {
      left,
      right,
      mine: iAm(left) || iAm(right),
      sides: [
        { giver: left, cards: leftGives, points: leftPays },
        { giver: right, cards: rightGives, points: rightPays },
      ],
    }
  })
  return [...pairs.filter((pair) => pair.mine), ...pairs.filter((pair) => !pair.mine)]
})

const mySummary = computed(() => {
  const current = trade.value
  const mine = me.value
  if (!current || !mine) return ''
  const names = (cards: CrossTradeCard[]) => cards.map((card) => card.name).join(', ')
  const get: CrossTradeCard[] = []
  const give: CrossTradeCard[] = []
  for (const pair of current.pairs) {
    if (iAm(pair.a)) { give.push(...pair.aGives); get.push(...pair.bGives) }
    else if (iAm(pair.b)) { give.push(...pair.bGives); get.push(...pair.aGives) }
  }
  const parts = [`You get ${get.length ? names(get) : 'no cards'}`, `you give ${give.length ? names(give) : 'no cards'}`]
  if (mine.points < 0) parts.push(`you pay ${formatLoosterPoints(-mine.points)} L-Points`)
  else if (mine.points > 0) parts.push(`you get ${formatLoosterPoints(mine.points)} L-Points`)
  return `${parts.join(' · ')}.`
})

// ── Actions ──────────────────────────────────────────────────────────────────

async function run(action: () => Promise<unknown>) {
  if (busy.value) return
  busy.value = true
  actionError.value = ''
  try {
    await action()
  } catch (error: any) {
    actionError.value = crossTradeErrorText(error)
    // It may have moved on: show what it is now.
    void reload().catch(() => {})
  } finally {
    busy.value = false
  }
}

async function callOff() {
  const ok = await askConfirm({
    title: 'Call off this cross trade?',
    message: 'It is cancelled for all players. Nothing changes hands.',
    confirmLabel: 'Call it off',
    danger: true,
  })
  if (ok) await run(cancel)
}

function openTradesPage() {
  close()
  void navigateTo('/trades')
}

watch(() => trade.value?.id ?? null, () => {
  actionError.value = ''
  hidePreview()
  if (trade.value) void nextTick(() => panel.value?.focus())
})
onMounted(() => trade.value && void nextTick(() => panel.value?.focus()))

watch(revision, () => {
  if (trade.value?.id && !busy.value) void reload().catch(() => {})
})

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && trade.value && !question.value) close()
}
onMounted(() => window.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))

// Leaving the page closes the popup.
const route = useRoute()
watch(() => route.fullPath, () => close())

// ── Card images and the hover preview ────────────────────────────────────────

const cardData = shallowRef(new Map<string, ScryfallCard | null>())

function identifier(card: CrossTradeCard): ScryfallCardIdentifier {
  if (card.printing?.id) return { name: card.name, id: card.printing.id }
  if (card.printing?.set) return { name: card.name, setCode: card.printing.set }
  return { name: card.name }
}

const cardKey = (card: CrossTradeCard) => cardIdentifierKey(identifier(card))

function cardImage(key: string, size: 'small' | 'normal') {
  const scryfall = cardData.value.get(key)
  return scryfall ? getCardImageUrl(scryfall, size) : null
}

watch(trade, async (current) => {
  if (!import.meta.client || !current) return
  const wanted = current.pairs
    .flatMap((pair) => [...pair.aGives, ...pair.bGives])
    .map(identifier)
    .filter((item) => !cardData.value.has(cardIdentifierKey(item)))
  if (!wanted.length) return
  const loaded = await fetchCardsByIdentifiers(wanted).catch(() => new Map<string, ScryfallCard | null>())
  const next = new Map(cardData.value)
  for (const item of wanted) next.set(cardIdentifierKey(item), loaded.get(cardIdentifierKey(item)) ?? null)
  cardData.value = next
}, { immediate: true })

const preview = reactive({ url: '', x: 0, y: 0 })
const PREVIEW_WIDTH = 260
const PREVIEW_HEIGHT = Math.round(PREVIEW_WIDTH * 88 / 63)

function placePreview(x: number, y: number) {
  const right = x + 20
  preview.x = right + PREVIEW_WIDTH > window.innerWidth ? Math.max(8, x - 20 - PREVIEW_WIDTH) : right
  preview.y = Math.min(Math.max(y - PREVIEW_HEIGHT / 2, 8), Math.max(window.innerHeight - PREVIEW_HEIGHT - 8, 8))
}

function onPreviewOver(event: MouseEvent | FocusEvent) {
  const target = (event.target as HTMLElement | null)?.closest<HTMLElement>('[data-preview-key]')
  const url = target ? cardImage(target.dataset.previewKey ?? '', 'normal') : null
  preview.url = url ?? ''
  if (!url || !target) return
  if (event instanceof MouseEvent) {
    placePreview(event.clientX, event.clientY)
  } else {
    const box = target.getBoundingClientRect()
    placePreview(box.right, box.top + box.height / 2)
  }
}

function onPreviewMove(event: MouseEvent) {
  if (preview.url) placePreview(event.clientX, event.clientY)
}

function hidePreview() {
  preview.url = ''
}
</script>

<style lang="scss" scoped>
$done-color: #8fbf73;
$turn-color: $color-accent-light;
$faulty-color: #e0605a;

// ── Frame ────────────────────────────────────────────────────────────────────

.cross-dialog {
  position: fixed;
  inset: 0;
  z-index: 1300;
  display: grid;
  place-items: center;
  padding: $spacing-6;
  overflow-y: auto;
  background:
    radial-gradient(80% 60% at 50% 0%, rgba($color-primary-dark, 0.35), transparent 70%),
    rgba(3, 3, 3, 0.82);
}

.cross-dialog__panel {
  position: relative;
  display: flex;
  flex-direction: column;
  width: min(100%, 980px);
  max-height: calc(100vh - #{$spacing-6 * 2});
  border: 1px solid rgba($color-accent, 0.28);
  background:
    radial-gradient(120% 50% at 50% 0%, rgba($color-accent, 0.07), transparent 60%),
    linear-gradient(180deg, #14110e, #0a0908 40%);
  box-shadow:
    0 2rem 5rem rgba(0, 0, 0, 0.7),
    inset 0 0 0 4px rgba(10, 9, 8, 0.9),
    inset 0 0 0 5px rgba($color-accent, 0.12);
  outline: none;
}

.cross-dialog__scroll {
  min-height: 0;
  margin: 36px 14px 36px 0;
  overflow-y: auto;
  padding: 0 calc(#{$spacing-8} - 14px) 0 $spacing-8;
  scrollbar-width: thin;
  scrollbar-color: rgba($color-accent, 0.3) transparent;
}

.cross-dialog__corner {
  position: absolute;
  width: 22px;
  height: 22px;
  border-color: rgba($color-accent, 0.65);
  border-style: solid;
  border-width: 0;
  pointer-events: none;
  z-index: 2;

  &--tl { top: 8px; left: 8px; border-top-width: 1px; border-left-width: 1px; }
  &--tr { top: 8px; right: 8px; border-top-width: 1px; border-right-width: 1px; }
  &--bl { bottom: 8px; left: 8px; border-bottom-width: 1px; border-left-width: 1px; }
  &--br { bottom: 8px; right: 8px; border-bottom-width: 1px; border-right-width: 1px; }
}

.cross-dialog__close {
  position: absolute;
  top: $spacing-3;
  right: $spacing-4;
  z-index: 1;
  width: 34px;
  height: 34px;
  border: 1px solid transparent;
  background: transparent;
  color: $color-text-muted;
  font-size: 1.5rem;
  line-height: 1;
  cursor: pointer;
  transition: color $transition-fast, border-color $transition-fast;

  &:hover,
  &:focus-visible {
    color: $color-accent;
    border-color: rgba($color-accent, 0.4);
  }
}

// ── Head ─────────────────────────────────────────────────────────────────────

.cross-dialog__head {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: $spacing-2;
  margin-bottom: $spacing-6;
  text-align: center;
}

.cross-dialog__eyebrow {
  @include ui-label;
  letter-spacing: 0.2em;
  color: $color-accent;
}

.cross-dialog__title {
  font-family: $font-family-ornament;
  font-size: $font-size-3xl;
  font-weight: $font-weight-normal;
  color: $color-text;
  letter-spacing: 0.03em;
}

.cross-dialog__status {
  font-size: $font-size-sm;
  color: $color-text-muted;

  &--turn {
    color: $turn-color;
    font-weight: $font-weight-semibold;
  }

  &--done {
    color: $done-color;
  }
}

// ── Players ──────────────────────────────────────────────────────────────────

.cross-players {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
  gap: $spacing-3;
  list-style: none;
}

.cross-player {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  padding: $spacing-3;
  border: 1px solid rgba(0, 0, 0, 0.6);
  border-top: 2px solid rgba($color-accent, 0.35);
  background: rgba($color-bg-sunken, 0.75);
  font-size: $font-size-sm;
  color: $color-text-muted;

  &--me {
    border-top-color: rgba($color-primary-light, 0.8);
    background: rgba($color-primary-dark, 0.18);
  }

  &--confirmed {
    border-top-color: $done-color;
  }
}

.cross-player__name {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: $spacing-2;
  @include ui-label($font-size-sm);
  letter-spacing: 0.12em;
  color: $color-text;
}

.cross-player__seal {
  color: $color-text-muted;

  .cross-player--confirmed & {
    color: $done-color;
    font-weight: $font-weight-bold;
  }
}

.cross-player__tag {
  @include ui-label(0.6rem);
  letter-spacing: 0.12em;
  color: $color-accent;
}

.cross-player__line {
  display: flex;
  align-items: center;
  gap: 4px;

  strong {
    color: $color-text;
    font-weight: $font-weight-semibold;
  }

  &--points {
    color: #b795f7;
  }
}

.cross-summary {
  margin-top: $spacing-4;
  padding: $spacing-3 $spacing-4;
  border-left: 2px solid $color-accent;
  background: rgba($color-accent, 0.06);
  font-size: $font-size-sm;
  color: $color-text;
}

// ── Pairs ────────────────────────────────────────────────────────────────────

.cross-dialog__section {
  display: flex;
  align-items: center;
  gap: $spacing-4;
  margin: $spacing-6 0 $spacing-4;
  font-family: $font-family-ornament;
  font-size: $font-size-xl;
  font-weight: $font-weight-normal;
  color: $color-accent;
  white-space: nowrap;
}

.cross-dialog__rule {
  flex: 1;
  @include rule;
}

.cross-pairs {
  display: flex;
  flex-direction: column;
  gap: $spacing-4;
}

.cross-pair {
  padding: $spacing-4;
  border: 1px solid rgba(0, 0, 0, 0.6);
  border-top: 2px solid rgba($color-accent, 0.35);
  background: rgba($color-bg-sunken, 0.75);
  box-shadow:
    inset 0 6px 14px -6px rgba(0, 0, 0, 0.9),
    inset 0 0 24px rgba(0, 0, 0, 0.55);

  &--mine {
    border-top-color: rgba($color-primary-light, 0.8);
  }
}

.cross-pair__title {
  margin-bottom: $spacing-3;
  @include ui-label($font-size-sm);
  letter-spacing: 0.14em;
  color: $color-text;

  span {
    color: $color-accent;
  }
}

.cross-pair__sides {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: $spacing-4;
}

.cross-side {
  min-width: 0;

  & + & {
    padding-left: $spacing-4;
    border-left: 1px solid $border-color;
  }
}

.cross-side__label {
  margin-bottom: $spacing-2;
  @include ui-label(0.62rem);
  letter-spacing: 0.16em;
  color: $color-text-muted;
}

.cross-side__empty {
  font-size: $font-size-sm;
  font-style: italic;
  color: $color-text-muted;
}

.cross-side__cards {
  display: flex;
  flex-wrap: wrap;
  gap: $spacing-3;
  list-style: none;
}

.cross-card {
  display: flex;
  flex-direction: column;
  gap: 3px;
  width: 92px;
  cursor: zoom-in;
  outline: none;

  &--points {
    cursor: default;
  }

  &:focus-visible .cross-card__img {
    box-shadow: 0 0 0 2px $color-accent;
  }
}

.cross-card__img {
  width: 100%;
  aspect-ratio: 63 / 88;
  border-radius: 4.5% / 3.2%;
  object-fit: cover;
  background: $color-bg-elevated;
  box-shadow: 0 8px 16px -10px rgba(0, 0, 0, 0.9);

  &--plate {
    display: flex;
    align-items: flex-end;
    padding: 6px;
    font-size: $font-size-xs;
    color: $color-text-muted;
  }
}

.cross-card__name {
  overflow: hidden;
  font-size: $font-size-xs;
  line-height: 1.25;
  color: $color-text;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cross-card__value {
  font-size: $font-size-xs;
  color: $color-text-muted;
}

// ── Actions ──────────────────────────────────────────────────────────────────

.cross-dialog__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: $spacing-3 $spacing-6;
  margin-top: $spacing-6;
  padding-top: $spacing-4;
  border-top: 1px solid $border-color;
}

.cross-dialog__hint {
  flex: 1 1 280px;
  font-size: $font-size-xs;
  color: $color-text-muted;
}

.cross-dialog__buttons {
  display: flex;
  flex-wrap: wrap;
  gap: $spacing-2;
}

.cross-dialog__button {
  appearance: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 9px 18px;
  border: 1px solid rgba($border-color, 0.8);
  border-radius: $border-radius-md;
  background: rgba($color-bg-elevated, 0.7);
  color: $color-text-muted;
  font: inherit;
  font-size: $font-size-sm;
  font-weight: $font-weight-semibold;
  cursor: pointer;
  transition: background $transition-fast, color $transition-fast, border-color $transition-fast;

  &:hover:not(:disabled),
  &:focus-visible {
    color: $color-text;
    border-color: rgba($color-accent, 0.4);
  }

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  &--primary {
    padding: 11px 22px;
    @include button-major;
  }

  &--quiet {
    background: transparent;
    border-color: rgba($border-color, 0.6);
  }

  &--danger {
    background: transparent;
    border-color: rgba($color-danger, 0.4);
    color: $color-danger;

    &:hover:not(:disabled),
    &:focus-visible {
      background: rgba($color-danger, 0.1);
      color: $color-danger;
      border-color: rgba($color-danger, 0.4);
    }
  }
}

.cross-dialog__error {
  margin-top: $spacing-3;
  font-size: $font-size-sm;
  color: $faulty-color;
}

.cross-dialog-preview {
  position: fixed;
  z-index: 1400;
  width: 260px;
  aspect-ratio: 63 / 88;
  border-radius: 13px;
  box-shadow: 0 18px 48px rgba(0, 0, 0, 0.6);
  pointer-events: none;
}

// ── Motion ───────────────────────────────────────────────────────────────────

.cross-dialog-enter-active,
.cross-dialog-leave-active {
  transition: opacity 180ms ease;

  .cross-dialog__panel {
    transition: transform 220ms ease;
  }
}

.cross-dialog-enter-from,
.cross-dialog-leave-to {
  opacity: 0;

  .cross-dialog__panel {
    transform: translateY(12px) scale(0.985);
  }
}

@media (prefers-reduced-motion: reduce) {
  .cross-dialog-enter-active .cross-dialog__panel,
  .cross-dialog-leave-active .cross-dialog__panel {
    transition: none;
  }
}

// ── Small screens ────────────────────────────────────────────────────────────

@media (max-width: $breakpoint-md) {
  .cross-dialog {
    padding: 0;
    place-items: stretch;
  }

  .cross-dialog__panel {
    width: 100%;
    max-height: 100vh;
    min-height: 100vh;
  }

  .cross-dialog__scroll {
    padding: 0 $spacing-2 0 $spacing-4;
  }

  .cross-dialog__title {
    font-size: $font-size-2xl;
  }

  .cross-players {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .cross-pair__sides {
    grid-template-columns: minmax(0, 1fr);
  }

  .cross-side + .cross-side {
    padding-left: 0;
    padding-top: $spacing-3;
    border-left: 0;
    border-top: 1px solid $border-color;
  }

  .cross-dialog__buttons {
    width: 100%;
    flex-direction: column-reverse;
  }
}
</style>
