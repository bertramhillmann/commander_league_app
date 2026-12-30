<template>
  <Teleport to="body">
    <Transition name="trade-dialog">
      <div v-if="openTradeId" class="trade-dialog" @mousedown.self="closeTrade">
        <section
          ref="panel"
          class="trade-dialog__panel"
          role="dialog"
          aria-modal="true"
          aria-labelledby="trade-dialog-title"
          tabindex="-1"
          @mouseover="onPreviewOver"
          @mousemove="onPreviewMove"
          @mouseleave="hidePreview"
          @focusin="onPreviewOver"
          @focusout="hidePreview"
        >
          <span class="trade-dialog__corner trade-dialog__corner--tl" aria-hidden="true" />
          <span class="trade-dialog__corner trade-dialog__corner--tr" aria-hidden="true" />
          <span class="trade-dialog__corner trade-dialog__corner--bl" aria-hidden="true" />
          <span class="trade-dialog__corner trade-dialog__corner--br" aria-hidden="true" />

          <button type="button" class="trade-dialog__close" aria-label="Close trade" @click="closeTrade">×</button>

          <!-- The frame stays put (its corner brackets with it); only the content scrolls. -->
          <div class="trade-dialog__scroll">
          <p v-if="!trade && loading" class="trade-dialog__note">Unrolling the trade…</p>
          <p v-else-if="!trade" class="trade-dialog__note trade-dialog__note--error">{{ loadError || 'This trade could not be found.' }}</p>

          <template v-else>
            <!-- Who trades with whom -->
            <header class="trade-dialog__head">
              <p class="trade-dialog__eyebrow">
                Trade · opened {{ formatDate(trade.createdAt) }}
                <span v-if="trade.paper" class="trade-dialog__chip trade-dialog__chip--paper">{{ paperTradeLabel(trade) }}</span>
                <span v-if="trade.demo" class="trade-dialog__chip trade-dialog__chip--demo">Demo</span>
              </p>
              <div class="trade-dialog__duel">
                <div v-for="party in parties" :key="party.name" class="trade-dialog__party" :class="{ 'trade-dialog__party--confirmed': party.confirmed }">
                  <span class="trade-dialog__portrait-frame">
                    <img v-if="portrait(party.name)" :src="portrait(party.name)!" :alt="displayName(party.name)" class="trade-dialog__portrait" />
                    <span v-else class="trade-dialog__portrait trade-dialog__portrait--initials">{{ displayName(party.name).slice(0, 2).toUpperCase() }}</span>
                    <span v-if="party.confirmed" class="trade-dialog__seal" :title="`${party.label} confirmed`">✓</span>
                  </span>
                  <span class="trade-dialog__party-name">{{ party.label }}</span>
                </div>
                <svg class="trade-dialog__sigil" viewBox="0 0 120 60" aria-hidden="true" focusable="false">
                  <g fill="none" stroke="currentColor" stroke-width="1">
                    <path d="M6 22 H100 M90 12 L100 22 L90 32" />
                    <path d="M114 38 H20 M30 28 L20 38 L30 48" opacity="0.75" />
                  </g>
                  <path d="M60 22 L66 30 L60 38 L54 30 Z" fill="currentColor" opacity="0.85" />
                </svg>
              </div>
              <h2 id="trade-dialog-title" class="trade-dialog__title">You &amp; {{ themShown }}</h2>
              <p class="trade-dialog__status" :class="`trade-dialog__status--${statusTone}`">{{ statusText }}</p>
              <p v-if="paperNote" class="trade-dialog__paper">{{ paperNote }}</p>
            </header>

            <!-- What changes hands -->
            <div class="trade-dialog__sides">
              <section v-for="side in sides" :key="side.key" class="trade-side" :class="{ 'trade-side--mine': side.mine }">
                <header class="trade-side__head">
                  <div>
                    <p class="trade-side__label">{{ side.title }}</p>
                    <p class="trade-side__sub">{{ side.subtitle }}</p>
                    <p
                      v-if="side.exchanged !== undefined"
                      class="trade-side__exchange"
                      :class="{ 'trade-side__exchange--done': side.exchanged }"
                    >{{ side.exchanged ? 'Traded in Paper ✓' : 'Not exchanged yet' }}</p>
                  </div>
                  <span class="trade-side__count">{{ side.cards.length + (side.points ? 1 : 0) }}</span>
                </header>

                <ul v-if="side.cards.length || side.points" class="trade-side__cards">
                  <li v-if="side.points" class="trade-card trade-card--points">
                    <TradesLPointCard :points="side.points" />
                    <button
                      v-if="isOpen"
                      type="button"
                      class="trade-card__remove"
                      :disabled="busy"
                      title="Take the L-Points out of the trade"
                      aria-label="Take the L-Points out of the trade"
                      @click="removePoints(side.key)"
                    >×</button>
                  </li>
                  <li
                    v-for="(card, index) in side.cards"
                    :key="`${card.name}-${index}`"
                    class="trade-card"
                    :data-preview-key="cardKey(card)"
                    :data-preview-foil="card.foil ? 'true' : undefined"
                    tabindex="0"
                    :aria-label="card.foil ? `${card.name} (foil)` : card.name"
                  >
                    <span class="trade-card__art">
                      <img
                        v-if="cardImage(cardKey(card), 'small')"
                        :src="cardImage(cardKey(card), 'small')!"
                        :alt="card.name"
                        loading="lazy"
                        class="trade-card__img"
                      />
                      <span v-else class="trade-card__img trade-card__img--plate">{{ card.name }}</span>
                      <UIFoilSheen v-if="card.foil" />
                    </span>
                    <span class="trade-card__name">{{ card.name }}<span v-if="card.foil" class="trade-card__foil"> · foil</span></span>
                    <button
                      v-if="isOpen"
                      type="button"
                      class="trade-card__remove"
                      :disabled="busy"
                      :title="`Take ${card.name} out of the trade`"
                      :aria-label="`Take ${card.name} out of the trade`"
                      @click="removeCard(side.key, card)"
                    >×</button>
                  </li>
                </ul>
                <p v-else class="trade-side__empty">{{ side.empty }}</p>

                <NuxtLink
                  v-if="isOpen && !side.mine"
                  :to="cardpoolRoute(them)"
                  class="trade-side__browse"
                  @click="startPicking"
                >
                  <span aria-hidden="true">⌕</span> Pick from {{ themShown }}'s cardpool
                </NuxtLink>

                <!-- Own L-Points, on top of or instead of cards. -->
                <form v-if="isOpen && side.mine" class="trade-points" @submit.prevent="offerPoints">
                  <label class="trade-points__field">
                    <IconsLPointIcon :size="18" />
                    <span class="visually-hidden">L-Points you give</span>
                    <input
                      v-model="pointsDraft"
                      type="number"
                      inputmode="decimal"
                      min="0"
                      step="any"
                      class="trade-points__input"
                      placeholder="L-Points"
                      aria-describedby="trade-points-hint"
                    />
                  </label>
                  <button type="submit" class="trade-dialog__button trade-dialog__button--minor" :disabled="busy || !canOfferPoints">
                    {{ side.points ? 'Change' : 'Add' }}
                  </button>
                  <p id="trade-points-hint" class="trade-points__hint" :class="{ 'trade-points__hint--over': pointsTooMany }">
                    <template v-if="myBalance === null">Add L-Points to your side.</template>
                    <template v-else>You have <IconsLPointIcon :size="11" />{{ formatLoosterPoints(Math.max(0, myBalance)) }} L-Points.</template>
                  </p>
                </form>
              </section>
            </div>

            <!-- Market value of both sides, no verdict. -->
            <section v-if="priceStrip" class="trade-value" aria-label="Market value">
              <div class="trade-value__figures" aria-live="polite">
                <!-- Left what you give, right what you get, as the bar below. -->
                <p class="trade-value__figure" :aria-label="priceStrip.unpriced ? undefined : `You give ${formatApproxCents(priceStrip.give)}`">
                  <span class="trade-value__amount">{{ priceStrip.unpriced ? '…' : formatApproxCents(priceStrip.give) }}</span>
                </p>
                <p class="trade-value__figure trade-value__figure--get" :aria-label="priceStrip.unpriced ? undefined : `You get ${formatApproxCents(priceStrip.get)}`">
                  <span class="trade-value__amount">{{ priceStrip.unpriced ? '…' : formatApproxCents(priceStrip.get) }}</span>
                </p>
              </div>
              <div class="trade-value__bar" aria-hidden="true">
                <span
                  class="trade-value__segment trade-value__segment--give"
                  :class="{ 'trade-value__segment--idle': !priceStrip.give && !priceStrip.get }"
                  :style="{ flexGrow: priceStrip.give || priceStrip.get ? priceStrip.give : 1 }"
                />
                <span
                  class="trade-value__segment trade-value__segment--get"
                  :class="{ 'trade-value__segment--idle': !priceStrip.give && !priceStrip.get }"
                  :style="{ flexGrow: priceStrip.give || priceStrip.get ? priceStrip.get : 1 }"
                />
              </div>
              <p v-if="!priceStrip.unpriced" class="trade-value__difference">
                <template v-if="priceStrip.difference > 0">Difference: {{ formatApproxCents(priceStrip.difference) }} for you</template>
                <template v-else-if="priceStrip.difference < 0">Difference: {{ formatApproxCents(-priceStrip.difference) }} for {{ themShown }}</template>
                <template v-else>Difference: {{ formatApproxCents(0) }}</template>
              </p>
              <p class="trade-value__note">
                Cardmarket trend prices via Scryfall, foil cards at the foil price ·300 L-Points count as 4,50 €<template v-if="priceStrip.missing > 0"> · {{ priceStrip.missing }} {{ priceStrip.missing === 1 ? 'card' : 'cards' }} without a price</template>
              </p>
            </section>

            <!-- Handing the cards over: online, they only moved between cardpools. -->
            <footer v-if="exchangeHint" class="trade-dialog__actions">
              <p class="trade-dialog__hint">{{ exchangeHint }}</p>
              <div v-if="myExchanged !== undefined" class="trade-dialog__buttons">
                <button
                  v-if="myExchanged === false"
                  type="button"
                  class="trade-dialog__button trade-dialog__button--primary"
                  :disabled="busy"
                  @click="setExchanged(true)"
                >
                  Mark my cards as exchanged
                </button>
                <button v-else type="button" class="trade-dialog__button trade-dialog__button--quiet" :disabled="busy" @click="setExchanged(false)">
                  Not exchanged after all
                </button>
              </div>
            </footer>

            <!-- Agreeing -->
            <footer v-if="isOpen" class="trade-dialog__actions">
              <p class="trade-dialog__hint">
                Once you both confirm, the cards move to their new cardpools and L-Points to their new owner. Any change to them resets both confirmations.
              </p>
              <div class="trade-dialog__buttons">
                <button
                  v-if="!myConfirmed"
                  type="button"
                  class="trade-dialog__button trade-dialog__button--primary"
                  :disabled="busy || (tradeEmpty && !pointsPending)"
                  @click="confirmTrade"
                >
                  {{ confirmLabel }}
                </button>
                <button v-else type="button" class="trade-dialog__button" :disabled="busy" @click="setConfirmed(false)">
                  Withdraw confirmation
                </button>
                <button
                  type="button"
                  class="trade-dialog__button trade-dialog__button--quiet"
                  :class="{ 'trade-dialog__button--danger': cancelArmed }"
                  :disabled="busy"
                  @click="cancelTrade"
                  @blur="cancelArmed = false"
                >
                  {{ cancelArmed ? 'Really call it off?' : 'Cancel trade' }}
                </button>
              </div>
            </footer>
            <p v-if="actionError" class="trade-dialog__error" role="alert">{{ actionError }}</p>
            <p v-else-if="actionMessage" class="trade-dialog__message" role="status">{{ actionMessage }}</p>

            <!-- Talking it through -->
            <section class="trade-talk" aria-labelledby="trade-talk-title">
              <h3 id="trade-talk-title" class="trade-talk__title">
                <span class="trade-talk__rule" aria-hidden="true" />
                Trade-Chat
                <span class="trade-talk__rule" aria-hidden="true" />
              </h3>

              <p v-if="!trade.comments.length" class="trade-talk__empty">
                No words exchanged yet.
                <template v-if="isOpen">Suggest a card, e.g. “Would you want my [Sol Ring] for it?”</template>
              </p>
              <ol v-else ref="commentList" class="trade-talk__list">
                <li
                  v-for="comment in trade.comments"
                  :key="comment.id"
                  class="trade-comment"
                  :class="{ 'trade-comment--mine': isMe(comment.author) }"
                >
                  <span class="trade-comment__avatar" aria-hidden="true">
                    <img v-if="portrait(comment.author)" :src="portrait(comment.author)!" alt="" class="trade-comment__portrait" />
                    <span v-else class="trade-comment__portrait trade-comment__portrait--initials">{{ displayName(comment.author).slice(0, 2).toUpperCase() }}</span>
                  </span>
                  <div class="trade-comment__bubble">
                    <p class="trade-comment__meta">
                      <strong>{{ isMe(comment.author) ? 'You' : displayName(comment.author) }}</strong>
                      <time :datetime="comment.createdAt">{{ formatDateTime(comment.createdAt) }}</time>
                    </p>
                    <p class="trade-comment__text">
                      <template v-for="(part, index) in splitCardReferences(comment.text)" :key="index">
                        <span
                          v-if="part.card"
                          class="card-ref"
                          :class="{ 'card-ref--unknown': referenceKnown(part.card) === false }"
                          :data-preview-key="referenceKey(part.card)"
                          tabindex="0"
                        >{{ part.text }}</span>
                        <template v-else>{{ part.text }}</template>
                      </template>
                    </p>
                  </div>
                </li>
              </ol>

              <form v-if="isOpen" class="trade-talk__form" @submit.prevent="sendComment">
                <label class="visually-hidden" for="trade-comment-draft">Comment</label>
                <textarea
                  id="trade-comment-draft"
                  v-model="draft"
                  class="trade-talk__input"
                  rows="3"
                  :maxlength="TRADE_COMMENT_MAX_LENGTH"
                  :placeholder="`Write to ${themShown}… [Card name] links a card`"
                  @keydown.enter.ctrl.prevent="sendComment"
                  @keydown.enter.meta.prevent="sendComment"
                />
                <div class="trade-talk__form-row">
                  <p class="trade-talk__tip">
                    <code>[Lightning Bolt]</code> becomes a card link · Ctrl+Enter sends
                  </p>
                  <button type="submit" class="trade-dialog__button trade-dialog__button--minor" :disabled="busy || !draft.trim()">
                    Send
                  </button>
                </div>
              </form>
            </section>
          </template>
          </div>

          <!-- Giving away the last copy of a card a deck plays: ask first. -->
          <TradesDeckRemovalWarning
            v-if="deckWarning"
            :cards="deckWarning"
            :busy="busy"
            intro="Once this trade completes, these cards are removed automatically from all your deck lists."
            confirm-label="Remove from decks & confirm"
            @keep="deckWarning = null"
            @confirm="confirmWithDeckRemoval"
          />
        </section>
      </div>
    </Transition>

    <div
      v-if="preview.url"
      class="trade-dialog-preview"
      :style="{ left: `${preview.x}px`, top: `${preview.y}px` }"
    >
      <img :src="preview.url" alt="" class="trade-dialog-preview__img" />
      <UIFoilSheen v-if="preview.foil" />
    </div>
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
import { formatLoosterPoints, roundLoosterPoints } from '~/utils/loosterPoints'
import { formatPlayerName } from '~/utils/playerNames'
import { formatApproxCents, lPointsInCents } from '~/utils/cardValue'
import {
  cardsExchanged,
  splitCardReferences,
  paperTradeLabel,
  TRADE_COMMENT_MAX_LENGTH,
  type DeckImpactCard,
  type PaperHalf,
  type TradeCard,
  type TradeRecord,
} from '~/utils/cardpool'

const { displayName } = usePlayerNames()

const { user } = useAuth()
const { openTradeId, pickingFor, lastChanged, closeTrade } = useTradeDialog()
useScrollLock(() => Boolean(openTradeId.value))
const { notifications, tradeRevision, dismiss } = useRealtimeNotifications()
const { refreshOpenCount } = useOpenTrades()

const trade = ref<TradeRecord | null>(null)
/** Cards one of you handed the other in person: they join this open trade when it completes. */
const paperHalf = ref<PaperHalf | null>(null)
const loading = ref(false)
const loadError = ref('')
const busy = ref(false)
const actionError = ref('')
const actionMessage = ref('')
const cancelArmed = ref(false)
const draft = ref('')
/** The L-Points field: a number, or '' while it is empty. */
const pointsDraft = ref<number | ''>('')
/** Own L-Points left to give; null while unknown. */
const myBalance = ref<number | null>(null)
const panel = ref<HTMLElement | null>(null)
/** Own cards that would leave decks; set while the warning is open. */
const deckWarning = ref<DeckImpactCard[] | null>(null)
const commentList = ref<HTMLElement | null>(null)

// ── Loading ──────────────────────────────────────────────────────────────────

async function load(id: string, quiet = false) {
  if (!quiet) loading.value = true
  loadError.value = ''
  try {
    const response = await $fetch<{ trade: TradeRecord, paperHalf: PaperHalf | null }>(`/api/trades/${encodeURIComponent(id)}`)
    if (openTradeId.value === id) {
      trade.value = response.trade
      paperHalf.value = response.paperHalf
      if (!quiet && response.trade.status === 'open') void loadBalance()
    }
  } catch (error: any) {
    if (openTradeId.value === id && !quiet) {
      trade.value = null
      loadError.value = error?.data?.statusMessage ?? 'Could not load this trade.'
    }
  } finally {
    loading.value = false
  }
}

async function loadBalance() {
  const response = await $fetch<{ balance: number }>('/api/l-points').catch(() => null)
  if (response) myBalance.value = response.balance
}

/**
 * A trade opened empty that is closed again with nothing put in goes away: the other player
 * never heard of it. Not while off picking cards for it, nor with a change still on its way.
 */
function discardIfUntouched() {
  const current = trade.value
  if (!current?.unannounced || current.status !== 'open' || busy.value) return
  if (pickingFor.value?.tradeId === current.id) return
  void $fetch<{ trade: TradeRecord }>(`/api/trades/${encodeURIComponent(current.id)}/cancel`, { method: 'POST', body: { untouched: true } })
    .then((response) => {
      lastChanged.value = response.trade
      void refreshOpenCount()
    })
    .catch(() => {})
}

function show(id: string | null) {
  trade.value = null
  pointsDraft.value = ''
  myBalance.value = null
  paperHalf.value = null
  actionError.value = ''
  actionMessage.value = ''
  cancelArmed.value = false
  draft.value = ''
  deckWarning.value = null
  hidePreview()
  if (!id) return
  void load(id)
  void nextTick(() => panel.value?.focus())
  // Its notifications are read now.
  for (const item of notifications.value.filter((entry) => entry.tradeId === id)) {
    void dismiss(item.id).catch(() => {})
  }
}
watch(openTradeId, (id) => {
  discardIfUntouched()
  show(id)
})
// Opened before this component had loaded (it comes in a chunk of its own).
onMounted(() => openTradeId.value && show(openTradeId.value))

// Something changed on the other side (see useRealtimeNotifications).
watch(tradeRevision, () => {
  if (openTradeId.value) void load(openTradeId.value, true)
})

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && openTradeId.value) closeTrade()
}
onMounted(() => window.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))

// Leaving the page (e.g. into a cardpool) closes the dialog.
const route = useRoute()
watch(() => route.fullPath, () => closeTrade())

// ── Who is who ───────────────────────────────────────────────────────────────

const myKey = computed(() => normalizeDeckIdentityKey(user.value ?? ''))
const isMe = (name: string) => normalizeDeckIdentityKey(name) === myKey.value
const iAmRequester = computed(() => Boolean(trade.value && isMe(trade.value.requester)))
const them = computed(() => (trade.value ? (iAmRequester.value ? trade.value.owner : trade.value.requester) : ''))
const themShown = computed(() => displayName(them.value))
const isOpen = computed(() => trade.value?.status === 'open')
const myConfirmed = computed(() => Boolean(trade.value && (iAmRequester.value ? trade.value.requesterConfirmed : trade.value.ownerConfirmed)))
const theirConfirmed = computed(() => Boolean(trade.value && (iAmRequester.value ? trade.value.ownerConfirmed : trade.value.requesterConfirmed)))
const hasCards = computed(() => Boolean(trade.value && (trade.value.requestedCards.length || trade.value.offeredCards.length)))
const hasPoints = computed(() => Boolean(trade.value && (trade.value.requestedPoints || trade.value.offeredPoints)))
const tradeEmpty = computed(() => !hasCards.value && !hasPoints.value)
/** What this trade moves, for sentences about it. */
const tradedThings = computed(() => (!hasPoints.value ? 'cards' : hasCards.value ? 'cards and L-Points' : 'L-Points'))

const parties = computed(() => [
  { name: user.value ?? '', label: 'You', confirmed: myConfirmed.value },
  { name: them.value, label: themShown.value, confirmed: theirConfirmed.value },
])

/** requestedCards and requestedPoints go from owner to requester; the offered ones the other way. */
const sides = computed(() => {
  const current = trade.value
  if (!current) return []
  const toMe = iAmRequester.value ? current.requestedCards : current.offeredCards
  const fromMe = iAmRequester.value ? current.offeredCards : current.requestedCards
  const pointsToMe = iAmRequester.value ? current.requestedPoints : current.offeredPoints
  const pointsFromMe = iAmRequester.value ? current.offeredPoints : current.requestedPoints
  const toMeKey = iAmRequester.value ? 'requested' : 'offered'
  const fromMeKey = iAmRequester.value ? 'offered' : 'requested'
  return [
    {
      key: toMeKey as 'requested' | 'offered',
      mine: false,
      title: `You get`,
      subtitle: `from ${themShown.value}'s cardpool`,
      cards: toMe,
      points: pointsToMe,
      exchanged: cardsExchanged(current, !iAmRequester.value),
      empty: current.paper ? 'Nothing handed over.' : `Nothing picked from ${themShown.value} yet.`,
    },
    {
      key: fromMeKey as 'requested' | 'offered',
      mine: true,
      title: `${themShown.value} gets`,
      subtitle: 'from your cardpool',
      cards: fromMe,
      points: pointsFromMe,
      exchanged: cardsExchanged(current, iAmRequester.value),
      empty: current.paper ? 'Nothing handed over.' : `${themShown.value} has not picked any of your cards yet. Suggest some in the talk below, or add L-Points.`,
    },
  ]
})

// ── Market value ─────────────────────────────────────────────────────────────

const priceKey = (card: TradeCard) => `${card.name.toLowerCase()}|${card.printing?.id ?? ''}|${card.printing?.set ?? ''}${card.foil ? '|foil' : ''}`
/** Price in cents per card key; null when unknown. */
const prices = ref<Map<string, number | null>>(new Map())
const pricesLoading = ref(false)
const sideCardKeys = computed(() => sides.value.flatMap((side) => side.cards.map(priceKey)))

watch(openTradeId, () => {
  prices.value = new Map()
  pricesLoading.value = false
})

watch(
  () => sideCardKeys.value.join('\n'),
  async () => {
    const tradeId = openTradeId.value
    const wanted = new Map<string, TradeCard>()
    for (const side of sides.value) {
      for (const card of side.cards) {
        const key = priceKey(card)
        if (!prices.value.has(key) && !wanted.has(key)) wanted.set(key, card)
      }
    }
    if (!wanted.size) return
    const keys = [...wanted.keys()]
    pricesLoading.value = true
    try {
      const response = await $fetch<{ prices: Array<number | null> }>('/api/card-catalog/prices', {
        method: 'POST',
        body: {
          cards: keys.map((key) => {
            const card = wanted.get(key)!
            return { name: card.name, printing: card.printing ? { id: card.printing.id, set: card.printing.set } : undefined, ...(card.foil ? { foil: true } : {}) }
          }),
        },
      })
      if (openTradeId.value !== tradeId) return
      const next = new Map(prices.value)
      keys.forEach((key, index) => next.set(key, response.prices[index] ?? null))
      prices.value = next
    } catch {
      // No prices, no strip figures: leave them out.
    } finally {
      if (openTradeId.value === tradeId) pricesLoading.value = false
    }
  },
  { immediate: true },
)

const priceStrip = computed(() => {
  if (sides.value.every((side) => !side.cards.length && !side.points)) return null
  let missing = 0
  const total = (side: (typeof sides.value)[number]) => {
    let cents = lPointsInCents(side.points || 0)
    for (const card of side.cards) {
      const price = prices.value.get(priceKey(card))
      if (price === null || price === undefined) missing += 1
      else cents += price
    }
    return cents
  }
  const get = total(sides.value.find((side) => !side.mine)!)
  const give = total(sides.value.find((side) => side.mine)!)
  const cardCount = sides.value.reduce((sum, side) => sum + side.cards.length, 0)
  return {
    give,
    get,
    difference: get - give,
    missing: pricesLoading.value ? 0 : missing,
    loading: pricesLoading.value,
    unpriced: pricesLoading.value && missing === cardCount && cardCount > 0,
  }
})

const statusText = computed(() => {
  const current = trade.value
  if (!current) return ''
  if (current.status === 'closed') {
    if (current.outcome === 'completed') return `Completed ${formatDate(current.closedAt ?? current.updatedAt)}. The ${tradedThings.value} changed hands.`
    if (current.outcome === 'cancelled') {
      const who = current.closedBy && isMe(current.closedBy) ? 'You' : current.closedBy ?? 'Someone'
      return `${who} called it off on ${formatDate(current.closedAt ?? current.updatedAt)}.`
    }
    return `Closed ${formatDate(current.updatedAt)}.`
  }
  if (myConfirmed.value) return `You confirmed. Waiting for ${themShown.value}.`
  if (theirConfirmed.value) return `${themShown.value} confirmed. Your turn.`
  if (tradeEmpty.value && current.unannounced) return `Nothing in this trade yet. ${themShown.value} hears of it once you add something.`
  if (tradeEmpty.value) return 'Nothing in this trade yet.'
  return 'Pick cards, add L-Points, talk it through, then confirm.'
})

/** An open trade in which only one of you gives cards, while the other handed theirs over in person. */
const paperNote = computed(() => {
  const half = paperHalf.value
  if (!half || !isOpen.value) return ''
  const fromMe = isMe(half.giver)
  const given = sides.value.find((side) => side.mine === fromMe)
  const returned = sides.value.find((side) => side.mine !== fromMe)
  if (given?.cards.length || given?.points || !(returned?.cards.length || returned?.points)) return ''
  const cards = half.cards.map((card) => card.name).join(', ')
  return `${fromMe ? `You handed ${themShown.value}` : `${themShown.value} handed you`} ${cards} in person. When this trade completes, both become one Paper Trade.`
})

// Whether each of you handed over the cards you give (completed online trades; undefined: nothing to hand over).
const myExchanged = computed(() => (trade.value ? cardsExchanged(trade.value, iAmRequester.value) : undefined))
const theirExchanged = computed(() => (trade.value ? cardsExchanged(trade.value, !iAmRequester.value) : undefined))

const exchangeHint = computed(() => {
  const current = trade.value
  if (!current || current.status !== 'closed' || current.outcome !== 'completed') return ''
  const mine = myExchanged.value === false
    ? `Hand your cards to ${themShown.value} or send them, then mark them as exchanged.`
    : myExchanged.value ? 'You handed over your cards.' : ''
  const theirs = theirExchanged.value === false
    ? `${themShown.value} has not handed over theirs yet.`
    : theirExchanged.value ? `${themShown.value} handed over theirs.` : ''
  return [mine, theirs].filter(Boolean).join(' ')
})

const statusTone = computed(() => {
  const current = trade.value
  if (!current) return 'neutral'
  if (current.status === 'closed') return current.outcome === 'completed' ? 'done' : 'closed'
  return theirConfirmed.value && !myConfirmed.value ? 'turn' : 'neutral'
})

const playerPortraits = import.meta.glob('../../assets/img/*.webp', { eager: true, import: 'default' }) as Record<string, string>
function portrait(name: string) {
  return name ? playerPortraits[`../../assets/img/${name.toLowerCase()}.webp`] ?? null : null
}

function cardpoolRoute(name: string) {
  return { path: `/players/${encodeURIComponent(formatPlayerName(name))}`, query: { tab: 'cardpool' } }
}

const router = useRouter()

function startPicking() {
  if (!trade.value) return
  pickingFor.value = { tradeId: trade.value.id, player: them.value }
  // Already in their cardpool: the link goes nowhere, so the route watcher
  // never closes the dialog. Close it here instead.
  const target = router.resolve(cardpoolRoute(them.value))
  if (route.path === target.path && route.query.tab === 'cardpool') closeTrade()
}

const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
const dateTimeFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
const formatDate = (value?: string) => (value ? dateFormat.format(new Date(value)) : '—')
const formatDateTime = (value?: string) => (value ? dateTimeFormat.format(new Date(value)) : '')

// ── Changing the trade ───────────────────────────────────────────────────────

/** Deck impact the server sent back with a refused confirmation. */
let lastDeckImpact: DeckImpactCard[] | null = null

async function act(request: () => Promise<{ trade: TradeRecord }>, success = '') {
  busy.value = true
  actionError.value = ''
  actionMessage.value = ''
  lastDeckImpact = null
  try {
    const response = await request()
    trade.value = response.trade
    lastChanged.value = response.trade
    actionMessage.value = success
    void refreshOpenCount()
    return true
  } catch (error: any) {
    actionError.value = error?.data?.statusMessage ?? 'That did not work. Please try again.'
    lastDeckImpact = error?.data?.data?.deckImpact ?? null
    // The trade may have moved on: show what it is now.
    if (openTradeId.value) void load(openTradeId.value, true)
    return false
  } finally {
    busy.value = false
  }
}

const tradeUrl = (path = '') => `/api/trades/${encodeURIComponent(trade.value!.id)}${path}`

function removeCard(side: 'requested' | 'offered', card: TradeCard) {
  void act(() => $fetch(tradeUrl('/cards'), { method: 'DELETE', query: { side, name: card.name } }))
}

// The field shows what is in the trade: also after a change on the other side.
const myPoints = computed(() => sides.value.find((side) => side.mine)?.points ?? 0)
watch(myPoints, (points) => { pointsDraft.value = points || '' })

const pointsWanted = computed(() => (typeof pointsDraft.value === 'number' ? roundLoosterPoints(pointsDraft.value) : 0))
const pointsTooMany = computed(() => myBalance.value !== null && pointsWanted.value > 0 && pointsWanted.value > myBalance.value)
const canOfferPoints = computed(() => pointsWanted.value >= 0 && pointsWanted.value !== myPoints.value && !pointsTooMany.value)

async function offerPoints() {
  if (busy.value || !canOfferPoints.value) return
  await act(() => $fetch(tradeUrl('/points'), { method: 'POST', body: { points: pointsWanted.value } }))
  // Refused, or spent elsewhere meanwhile: show what is left.
  if (actionError.value) void loadBalance()
}

/** L-Points typed into the field but not added yet: confirming puts them in first. */
const pointsPending = computed(() => pointsWanted.value > 0 && canOfferPoints.value)
const confirmLabel = computed(() => {
  if (pointsPending.value) return `Give ${formatLoosterPoints(pointsWanted.value)} L-Points & confirm`
  return theirConfirmed.value ? 'Confirm & complete trade' : 'Confirm trade'
})

async function confirmTrade() {
  if (busy.value) return
  if (pointsPending.value) {
    const seen = trade.value!.revision
    await offerPoints()
    if (actionError.value || !trade.value) return
    // More than these L-Points changed: the other player was at it too. Look before confirming.
    if (trade.value.revision !== seen + 1) {
      actionError.value = 'This trade changed. Have another look, then confirm.'
      return
    }
  }
  await setConfirmed(true)
}

function removePoints(side: 'requested' | 'offered') {
  void act(() => $fetch(tradeUrl('/points'), { method: 'POST', body: { side, points: 0 } }))
}

async function setConfirmed(confirmed: boolean, acceptDeckRemoval = false) {
  const revision = trade.value!.revision
  if (confirmed && !acceptDeckRemoval) {
    // Cards a deck plays may go: the player sees which first.
    busy.value = true
    const impact = await $fetch<{ cards: DeckImpactCard[] }>(tradeUrl('/impact')).catch(() => ({ cards: [] }))
    busy.value = false
    if (impact.cards.length) {
      deckWarning.value = impact.cards
      return
    }
  }
  const done = await act(() => $fetch(tradeUrl('/confirm'), { method: 'POST', body: { confirmed, revision, acceptDeckRemoval } }))
  if (!done && lastDeckImpact) {
    // The decks changed meanwhile: ask again with what is true now.
    deckWarning.value = lastDeckImpact
    actionError.value = ''
  }
  if (trade.value?.status === 'closed' && trade.value.outcome === 'completed') {
    actionMessage.value = `Done! The ${tradedThings.value} changed hands.`
  }
}

function confirmWithDeckRemoval() {
  deckWarning.value = null
  void setConfirmed(true, true)
}

function cancelTrade() {
  if (!cancelArmed.value) {
    cancelArmed.value = true
    return
  }
  cancelArmed.value = false
  void act(() => $fetch(tradeUrl('/cancel'), { method: 'POST' }), 'Trade called off. Nothing changed hands.')
}

function setExchanged(exchanged: boolean) {
  void act(
    () => $fetch(tradeUrl('/exchanged'), { method: 'POST', body: { exchanged } }),
    exchanged ? `Marked as exchanged. ${themShown.value} gets word.` : 'Marked as not exchanged.',
  )
}

async function sendComment() {
  const text = draft.value.trim()
  if (!text || busy.value) return
  const sent = await act(() => $fetch(tradeUrl('/comments'), { method: 'POST', body: { text } }))
  if (!sent) return
  draft.value = ''
  await nextTick()
  commentList.value?.lastElementChild?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
}

// ── Card images and the hover preview ────────────────────────────────────────

const cardData = shallowRef(new Map<string, ScryfallCard | null>())

function identifier(card: TradeCard): ScryfallCardIdentifier {
  if (card.printing?.id) return { name: card.name, id: card.printing.id }
  if (card.printing?.set) return { name: card.name, setCode: card.printing.set }
  return { name: card.name }
}

const cardKey = (card: TradeCard) => cardIdentifierKey(identifier(card))
const referenceKey = (name: string) => cardIdentifierKey({ name })

/** undefined while loading, false when no card has that name. */
function referenceKnown(name: string) {
  const data = cardData.value
  const key = referenceKey(name)
  return data.has(key) ? data.get(key) !== null : undefined
}

function cardImage(key: string, size: 'small' | 'normal') {
  const scryfall = cardData.value.get(key)
  return scryfall ? getCardImageUrl(scryfall, size) : null
}

watch(trade, async (current) => {
  if (!import.meta.client || !current) return
  const wanted = [
    ...[...current.requestedCards, ...current.offeredCards].map(identifier),
    ...current.comments.flatMap((comment) => splitCardReferences(comment.text))
      .filter((part) => part.card)
      .map((part) => ({ name: part.card! })),
  ].filter((item) => !cardData.value.has(cardIdentifierKey(item)))
  if (!wanted.length) return
  const loaded = await fetchCardsByIdentifiers(wanted).catch(() => new Map<string, ScryfallCard | null>())
  const next = new Map(cardData.value)
  for (const item of wanted) next.set(cardIdentifierKey(item), loaded.get(cardIdentifierKey(item)) ?? null)
  cardData.value = next
})

const preview = reactive({ url: '', foil: false, x: 0, y: 0 })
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
  preview.foil = target?.dataset.previewFoil === 'true'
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

.trade-dialog {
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

// The frame: fixed height, its corners pinned to it. Content scrolls inside.
.trade-dialog__panel {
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

// The scrollbar runs between the corner brackets, inside the frame, never over them.
.trade-dialog__scroll {
  min-height: 0;
  margin: 36px 14px 36px 0;
  overflow-y: auto;
  padding: 0 calc(#{$spacing-8} - 14px) 0 $spacing-8;
  scrollbar-width: thin;
  scrollbar-color: rgba($color-accent, 0.3) transparent;
}

.trade-dialog__corner {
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

// Sits just left of the top-right corner bracket (8px in, 22px long) and of the
// scrollbar track, so its hover border never crosses either.
.trade-dialog__close {
  position: absolute;
  top: 14px;
  right: 36px;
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

.trade-dialog__note {
  padding: $spacing-12 0;
  color: $color-text-muted;
  text-align: center;

  &--error {
    color: $faulty-color;
  }
}

// ── Head: the two players ────────────────────────────────────────────────────

.trade-dialog__head {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: $spacing-2;
  margin-bottom: $spacing-6;
  text-align: center;
}

.trade-dialog__eyebrow {
  display: inline-flex;
  align-items: center;
  gap: $spacing-2;
  @include ui-label;
  letter-spacing: 0.2em;
  color: $color-accent;
}

.trade-dialog__chip--paper {
  padding: 0 6px;
  border: 1px solid rgba($color-accent, 0.6);
  color: $color-accent;
  font-size: 0.6rem;
}

.trade-dialog__paper {
  max-width: 34rem;
  color: $color-text-muted;
  font-size: $font-size-sm;
}

.trade-dialog__chip--demo {
  padding: 0 6px;
  border: 1px dashed $border-color-strong;
  color: $color-text-muted;
  font-size: 0.6rem;
}

$duel-gap: $spacing-4;
$duel-sigil-width: 96px;
$duel-sigil-height: 48px; // the SVG is 2:1
$duel-bar-height: 52px;

.trade-dialog__duel {
  // Vertical centre of the portraits: frame margin + half the framed picture.
  --duel-center: 52px;

  position: relative;
  isolation: isolate;
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
  gap: $duel-gap;
  margin-top: $spacing-2;

  > .trade-dialog__party:first-child { order: 0; }
  > .trade-dialog__sigil { order: 1; }
  > .trade-dialog__party:nth-child(2) { order: 2; }
}

.trade-dialog__party {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: $spacing-2;

  // Dark bar joining the two portraits, like the bar behind the sort toggles.
  // Each party draws its half, from its own centre to the middle of the sigil.
  &::before {
    content: '';
    position: absolute;
    z-index: -1;
    top: calc(var(--duel-center) - #{$duel-bar-height} / 2);
    height: $duel-bar-height;
    background: #0c0b0a;
    pointer-events: none;
  }

  &:first-child::before {
    left: 50%;
    right: calc(-1 * (#{$duel-gap} + #{$duel-sigil-width} / 2));
  }

  &:nth-child(2)::before {
    left: calc(-1 * (#{$duel-gap} + #{$duel-sigil-width} / 2));
    right: 50%;
  }
}

.trade-dialog__portrait-frame {
  position: relative;
  // The frame is a turned square: leave room for its corners.
  margin: 14px;
  padding: 3px;
  border: 1px solid rgba($color-accent, 0.35);
  // Opaque ring, so the bar behind does not show through around the picture.
  background: #0a0908;
  transform: rotate(45deg);
  transition: border-color $transition-base, box-shadow $transition-base;

  .trade-dialog__party--confirmed & {
    border-color: rgba($done-color, 0.85);
    box-shadow: 0 0 18px rgba($done-color, 0.25);
  }
}

.trade-dialog__portrait {
  display: block;
  width: 68px;
  height: 68px;
  object-fit: cover;
  object-position: center top;
  // Square portrait in a diamond frame: turn the picture back upright.
  transform: rotate(-45deg) scale(1.42);
  clip-path: polygon(50% 0, 100% 50%, 50% 100%, 0 50%);

  &--initials {
    display: grid;
    place-items: center;
    background: $color-bg-elevated;
    color: $color-accent;
    font-family: $font-family-ui;
    font-weight: $font-weight-bold;
    transform: rotate(-45deg);
    clip-path: none;
  }
}

.trade-dialog__seal {
  position: absolute;
  right: -10px;
  bottom: -10px;
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  background: $done-color;
  color: #0b0d08;
  font-size: 0.8rem;
  font-weight: $font-weight-bold;
  transform: rotate(-45deg);
}

.trade-dialog__party-name {
  margin-top: $spacing-2;
  @include ui-label($font-size-sm);
  letter-spacing: 0.12em;
  color: $color-text;
}

.trade-dialog__sigil {
  // Centred on the bar (the portraits' centre line), not on the whole column,
  // so the arrows sit inside the bar.
  align-self: start;
  width: $duel-sigil-width;
  height: $duel-sigil-height;
  margin-top: calc(var(--duel-center) - #{$duel-sigil-height} / 2);
  color: rgba($color-accent, 0.75);
}

.trade-dialog__title {
  margin-top: $spacing-2;
  font-family: $font-family-ornament;
  font-size: $font-size-3xl;
  font-weight: $font-weight-normal;
  color: $color-text;
  letter-spacing: 0.03em;
}

.trade-dialog__status {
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

// ── Sides ────────────────────────────────────────────────────────────────────

.trade-dialog__sides {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: $spacing-4;
}

.trade-side {
  display: flex;
  flex-direction: column;
  gap: $spacing-3;
  min-width: 0;
  padding: $spacing-4;
  border: 1px solid rgba(0, 0, 0, 0.6);
  border-top: 2px solid rgba($color-accent, 0.6);
  // Sunk into the panel: darker than its surroundings, shadowed from above.
  background: rgba($color-bg-sunken, 0.75);
  box-shadow:
    inset 0 6px 14px -6px rgba(0, 0, 0, 0.9),
    inset 0 0 24px rgba(0, 0, 0, 0.55),
    0 1px 0 rgba(255, 255, 255, 0.04);

  &--mine {
    border-top-color: rgba($color-primary-light, 0.6);
  }
}

.trade-side__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: $spacing-3;
}

.trade-side__label {
  @include ui-label($font-size-sm);
  letter-spacing: 0.14em;
  color: $color-text;
}

.trade-side__sub {
  font-size: $font-size-xs;
  color: $color-text-muted;
}

.trade-side__exchange {
  margin-top: 4px;
  @include ui-label(0.6rem);
  letter-spacing: 0.12em;
  color: $color-accent;

  &--done {
    color: #6fa8d6;
  }
}

.trade-side__count {
  min-width: 28px;
  padding: 2px 8px;
  background: rgba(255, 255, 255, 0.05);
  font-family: $font-family-ui;
  font-size: $font-size-sm;
  color: $color-text-muted;
  text-align: center;
}

.trade-side__cards {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(104px, 1fr));
  gap: $spacing-3;
  list-style: none;
}

.trade-side__empty {
  padding: $spacing-4;
  border: 1px dashed $border-color;
  font-size: $font-size-sm;
  font-style: italic;
  color: $color-text-muted;
  text-align: center;
}

.trade-side__browse {
  align-self: flex-start;
  display: inline-flex;
  align-items: center;
  gap: $spacing-2;
  margin-top: auto;
  padding: 6px 14px;
  border: 1px solid rgba($border-color, 0.8);
  border-radius: $border-radius-md;
  background: rgba($color-bg-elevated, 0.7);
  color: $color-text-muted;
  font-size: $font-size-sm;
  font-weight: $font-weight-semibold;
  text-decoration: none;
  transition: color $transition-fast, border-color $transition-fast;

  &:hover,
  &:focus-visible {
    color: $color-text;
    border-color: rgba($color-accent, 0.4);
  }
}

// ── Own L-Points ─────────────────────────────────────────────────────────────

.trade-points {
  display: flex;
  flex-wrap: wrap;
  align-items: stretch;
  gap: $spacing-2;
  margin-top: auto;
}

.trade-points__field {
  flex: 1 1 130px;
  display: flex;
  align-items: center;
  gap: 2px;
  min-width: 0;
  max-width: 220px;
  padding: 0 $spacing-2;
  border: 1px solid rgba($color-arcane-light, 0.35);
  border-radius: $border-radius-md;
  background: $color-bg-sunken;
  transition: border-color $transition-fast;

  &:focus-within {
    border-color: $color-arcane-light;
  }
}

.trade-points__input {
  flex: 1;
  min-width: 0;
  padding: 6px 0;
  border: 0;
  background: transparent;
  color: $color-text;
  font: inherit;
  font-size: $font-size-sm;
  appearance: textfield;

  &:focus {
    outline: none;
  }

  &::placeholder {
    color: $color-text-muted;
  }

  &::-webkit-inner-spin-button,
  &::-webkit-outer-spin-button {
    appearance: none;
    margin: 0;
  }
}

.trade-points__hint {
  flex-basis: 100%;
  font-size: $font-size-xs;
  color: $color-text-muted;

  &--over {
    color: $faulty-color;
  }
}

.trade-card {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
  cursor: zoom-in;
  outline: none;

  &--points {
    cursor: default;
  }

  &:focus-visible .trade-card__img {
    box-shadow: 0 0 0 2px $color-accent;
  }
}

.trade-card__art {
  position: relative;
  display: block;
  border-radius: 4.5% / 3.2%;
}

.trade-card__foil {
  color: $color-text-muted;
}

.trade-card__img {
  display: block;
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

.trade-card__name {
  overflow: hidden;
  font-size: $font-size-xs;
  line-height: 1.25;
  color: $color-text;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.trade-card__remove {
  position: absolute;
  top: 4px;
  right: 4px;
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  border: 1px solid rgba(255, 255, 255, 0.2);
  border-radius: 50%;
  background: rgba(6, 5, 5, 0.85);
  color: $color-text;
  font-size: 1rem;
  line-height: 1;
  cursor: pointer;
  opacity: 0;
  transition: opacity $transition-fast, background $transition-fast;

  .trade-card:hover &,
  .trade-card:focus-within &,
  &:focus-visible {
    opacity: 1;
  }

  &:hover {
    background: $faulty-color;
    color: #fff;
  }

  @media (hover: none) {
    opacity: 1;
  }
}

// ── Actions ──────────────────────────────────────────────────────────────────

.trade-dialog__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: $spacing-3 $spacing-6;
  margin-top: $spacing-6;
  padding-top: $spacing-4;
  border-top: 1px solid $border-color;
}

.trade-dialog__hint {
  flex: 1 1 280px;
  font-size: $font-size-xs;
  color: $color-text-muted;
}

.trade-dialog__buttons {
  display: flex;
  flex-wrap: wrap;
  gap: $spacing-2;
}

// Same look as the app's shared .btn (gameList, shop, admin).
.trade-dialog__button {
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

  &--minor {
    padding: 6px 14px;
    @include button-minor;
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

.trade-dialog__error,
.trade-dialog__message {
  margin-top: $spacing-3;
  font-size: $font-size-sm;
}

.trade-dialog__error {
  color: $faulty-color;
}

.trade-dialog__message {
  color: $done-color;
}

// ── Comments ─────────────────────────────────────────────────────────────────

.trade-talk {
  margin-top: $spacing-8;
}

.trade-talk__title {
  display: flex;
  align-items: center;
  gap: $spacing-4;
  margin-bottom: $spacing-4;
  font-family: $font-family-ornament;
  font-size: $font-size-xl;
  font-weight: $font-weight-normal;
  color: $color-accent;
  white-space: nowrap;
}

.trade-talk__rule {
  flex: 1;
  @include rule;
}

.trade-talk__empty {
  font-size: $font-size-sm;
  color: $color-text-muted;
  text-align: center;
}

.trade-talk__list {
  display: flex;
  flex-direction: column;
  gap: $spacing-3;
  max-height: 320px;
  margin-bottom: $spacing-4;
  overflow-x: hidden;
  overflow-y: auto;
  list-style: none;
  scrollbar-color: rgba($color-accent, 0.3) transparent;
}

// Avatar: a 36px square (30 + padding + border) turned 45deg, ~51px tip to tip.
$comment-avatar-box: 36px;
$comment-avatar-half: 26px; // half the diamond's width
$comment-avatar-reach: 8px; // how far the turned square pokes out of its box

.trade-comment {
  position: relative;
  max-width: 82%;
  // Room for the half of the diamond that sticks out past the bubble.
  padding-left: $comment-avatar-half;

  &--mine {
    align-self: flex-end;
    padding-left: 0;
    padding-right: $comment-avatar-half;
    text-align: right;
  }
}

// Diamond frame like the portraits in the head, centred on the bubble's top
// corner edge: half over the bubble, half outside it.
.trade-comment__avatar {
  position: absolute;
  z-index: 1;
  top: $comment-avatar-reach;
  left: $comment-avatar-half - $comment-avatar-box * 0.5;
  padding: 2px;
  border: 1px solid rgba($color-accent, 0.45);
  background: #0a0908;
  transform: rotate(45deg);
  // The picture's scaled, turned box is far larger than the visible diamond and
  // would otherwise count as overflow and make the list scroll sideways.
  overflow: hidden;

  .trade-comment--mine & {
    left: auto;
    right: $comment-avatar-half - $comment-avatar-box * 0.5;
  }
}

.trade-comment__portrait {
  display: block;
  width: 30px;
  height: 30px;
  object-fit: cover;
  object-position: center top;
  // Turn the picture back upright and fill the diamond.
  transform: rotate(-45deg) scale(1.42);
  clip-path: polygon(50% 0, 100% 50%, 50% 100%, 0 50%);

  &--initials {
    display: grid;
    place-items: center;
    background: $color-bg-elevated;
    color: $color-accent;
    font-family: $font-family-ui;
    font-size: 0.62rem;
    font-weight: $font-weight-bold;
    transform: rotate(-45deg);
    clip-path: none;
  }
}

.trade-comment__bubble {
  min-width: 0;
  // Tall enough for the whole diamond; the side padding keeps text clear of it.
  min-height: $comment-avatar-reach * 2 + $comment-avatar-box;
  padding: $spacing-2 $spacing-4 $spacing-2 calc(#{$comment-avatar-half} + #{$spacing-3});
  background: rgba(255, 255, 255, 0.04);

  .trade-comment--mine & {
    padding: $spacing-2 calc(#{$comment-avatar-half} + #{$spacing-3}) $spacing-2 $spacing-4;
    background: rgba(255, 255, 255, 0.06);
  }
}

.trade-comment__meta {
  display: flex;
  gap: $spacing-2;
  font-size: $font-size-xs;
  color: $color-text-muted;

  .trade-comment--mine & {
    justify-content: flex-end;
  }

  strong {
    font-family: $font-family-ui;
    color: $color-text;
  }
}

.trade-comment__text {
  margin-top: 2px;
  color: $color-text;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  text-align: left;
}

.card-ref {
  color: $color-accent-light;
  border-bottom: 1px dotted rgba($color-accent, 0.7);
  cursor: zoom-in;
  outline: none;

  &:hover,
  &:focus-visible {
    color: $color-accent;
    border-bottom-style: solid;
  }

  &--unknown {
    color: inherit;
    border-bottom-color: $color-text-muted;
    cursor: help;
  }
}

.trade-talk__form {
  display: flex;
  flex-direction: column;
  gap: $spacing-2;
}

.trade-talk__input {
  width: 100%;
  min-height: 76px;
  padding: $spacing-3;
  border: 1px solid $border-color-strong;
  background: $color-bg-sunken;
  color: $color-text;
  font: inherit;
  resize: vertical;

  &:focus {
    outline: none;
    border-color: $color-accent;
  }
}

.trade-talk__form-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: $spacing-2;
}

.trade-talk__tip {
  font-size: $font-size-xs;
  color: $color-text-muted;

  code {
    padding: 0 4px;
    background: rgba(255, 255, 255, 0.06);
    color: $color-accent-light;
  }
}

.visually-hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}

.trade-dialog-preview {
  position: fixed;
  z-index: 1400;
  width: 260px;
  aspect-ratio: 63 / 88;
  border-radius: 13px;
  box-shadow: 0 18px 48px rgba(0, 0, 0, 0.6);
  pointer-events: none;

  &__img {
    display: block;
    width: 100%;
    height: 100%;
    border-radius: inherit;
  }
}

// ── Motion ───────────────────────────────────────────────────────────────────

.trade-dialog-enter-active,
.trade-dialog-leave-active {
  transition: opacity 180ms ease;

  .trade-dialog__panel {
    transition: transform 220ms ease;
  }
}

.trade-dialog-enter-from,
.trade-dialog-leave-to {
  opacity: 0;

  .trade-dialog__panel {
    transform: translateY(12px) scale(0.985);
  }
}

@media (prefers-reduced-motion: reduce) {
  .trade-dialog-enter-active .trade-dialog__panel,
  .trade-dialog-leave-active .trade-dialog__panel {
    transition: none;
  }
}

// ── Small screens ────────────────────────────────────────────────────────────

@media (max-width: $breakpoint-md) {
  .trade-dialog {
    padding: 0;
    place-items: stretch;
  }

  .trade-dialog__panel {
    width: 100%;
    max-height: 100vh;
    min-height: 100vh;
  }

  .trade-dialog__scroll {
    padding: 0 $spacing-2 0 $spacing-4;
  }

  .trade-dialog__sides {
    grid-template-columns: minmax(0, 1fr);
  }

  .trade-dialog__portrait {
    width: 52px;
    height: 52px;
  }

  .trade-dialog__duel {
    --duel-center: 44px;
  }

  .trade-comment {
    max-width: 100%;
  }
}

// ── Market value strip ───────────────────────────────────────────────────────

.trade-value {
  display: flex;
  flex-direction: column;
  gap: $spacing-2;
  margin-top: $spacing-4;
  padding: $spacing-3 0;
  border-top: 1px solid rgba($color-accent, 0.18);
  border-bottom: 1px solid rgba($color-accent, 0.18);

  &__figures {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: $spacing-2 $spacing-4;
  }

  &__figure {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;

    &--get {
      align-items: flex-end;
      text-align: right;
    }
  }

  &__amount {
    font-family: $font-family-ornament;
    font-size: $font-size-xl;
    font-weight: normal;
    color: $color-text;

    .trade-value__figure--get & {
      color: $color-accent;
    }
  }

  &__bar {
    display: flex;
    height: 4px;
    gap: 2px;
  }

  &__segment {
    min-width: 2px;
    transition: flex-grow 0.3s ease;

    &--give {
      background: rgba($color-text-muted, 0.55);
    }

    &--get {
      background: $color-accent;
    }

    &--idle {
      opacity: 0.25;
    }
  }

  &__difference {
    margin: 0;
    font-family: $font-family-ui;
    font-size: $font-size-sm;
    color: $color-text;
  }

  &__note {
    margin: 0;
    font-size: $font-size-xs;
    color: $color-text-muted;
  }
}

@media (max-width: 480px) {
  .trade-value__figures {
    flex-direction: column;
  }

  .trade-value__figure--get {
    align-items: flex-start;
    text-align: left;
  }
}
</style>
