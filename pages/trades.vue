<template>
  <div class="page page--trades">
    <UIOrnateHeading tag="h1" eyebrow="Season 2027" title="Trades" :subtitle="subtitle" />

    <p v-if="pending && !trades.length" class="trades__note">Unrolling the ledger…</p>
    <p v-else-if="error" class="trades__note trades__note--error">Could not load your trades.</p>

    <template v-else>
      <!-- Cross trades (@resolve-wants): several players in one trade. -->
      <section v-if="crossTrades.length" class="trades__section" aria-labelledby="trades-cross">
        <header class="trades__section-head">
          <h2 id="trades-cross" class="trades__section-title">
            Cross trades
            <span class="trades__section-count">{{ crossTrades.length }}</span>
          </h2>
        </header>
        <ol class="trades__list">
          <li v-for="cross in crossTrades" :key="cross.id" class="trades__cross">
            <p class="trades__cross-players">{{ cross.participants.map((player) => (isMe(player.name) ? 'You' : displayName(player.name))).join(' · ') }}</p>
            <span class="trade__status" :class="`trade__status--${crossStatus(cross).tone}`">{{ crossStatus(cross).label }}</span>
            <button type="button" class="trade__open" @click="openCrossTrade(cross.id!)">Open</button>
          </li>
        </ol>
      </section>

      <section v-for="section in sections" :key="section.key" class="trades__section" :aria-labelledby="`trades-${section.key}`">
        <header class="trades__section-head">
          <h2 :id="`trades-${section.key}`" class="trades__section-title">
            {{ section.title }}
            <span class="trades__section-count">{{ section.trades.length }}</span>
          </h2>

          <!-- Everyone's finished trades are public: pick whose to look at. -->
          <div v-if="section.key === 'past'" class="trades__filters">
            <!-- Online trades: cards the player still has to hand over or send. -->
            <label class="trades__filter trades__filter--toggle">
              <input v-model="onlyNotExchanged" type="checkbox" class="trades__filter-check" />
              <span class="trades__filter-label">Not exchanged</span>
            </label>
            <label class="trades__filter">
              <span class="trades__filter-label">Search</span>
              <input v-model="pastSearch" type="search" class="trades__filter-input" placeholder="Card or player…" autocomplete="off" />
            </label>
            <label class="trades__filter">
              <span class="trades__filter-label">Player</span>
              <select v-model="selectedPlayer" class="trades__filter-select">
                <option value="">You</option>
                <option v-for="name in otherPlayers" :key="name" :value="name">{{ displayName(name) }}</option>
              </select>
            </label>
          </div>
        </header>

        <p v-if="section.loading" class="trades__empty">Unrolling {{ displayName(selectedPlayer) }}'s trades…</p>
        <p v-else-if="section.failed" class="trades__empty trades__note--error">Could not load {{ displayName(selectedPlayer) }}'s trades.</p>
        <p v-else-if="section.trades.length === 0" class="trades__empty">{{ section.empty }}</p>

        <ol v-else class="trades__list" :class="{ 'trades__list--ledger': section.key === 'past' }">
          <li
            v-for="(trade, index) in section.trades"
            :key="trade.id"
            :class="section.key === 'past' ? ['trades__entry', `trades__entry--${statusOf(trade).tone}`] : undefined"
          >
            <!-- Past trades read like a player's shop history: the day it closed, on a timeline. -->
            <UITimelineDate
              v-if="section.key === 'past'"
              :date="closedAt(trade)"
              :repeat="closedSameDayAsPrevious(section.trades, index)"
              :label="statusOf(trade).label"
            />
            <article class="trade" :class="[`trade--${trade.status}`, { 'trade--incoming': !isOutgoing(trade, section.viewer) }]">
              <NuxtLink :to="playerRoute(counterpart(trade, section.viewer))" class="trade__player">
                <PlayersPlayerPortrait :name="counterpart(trade, section.viewer)" :src="portrait(counterpart(trade, section.viewer))" :size="72" class="trade__portrait" />
              </NuxtLink>

              <div class="trade__main">
                <header class="trade__head">
                  <p class="trade__title">
                    <span v-if="trade.paper" class="trade__direction" title="Done in person">⇄</span>
                    <span v-else class="trade__direction" :title="tradeOpenedWithOffer(trade)
                      ? (isOutgoing(trade, section.viewer) ? `${who(section.viewer)} offered cards` : `${who(section.viewer)} got offered cards`)
                      : (isOutgoing(trade, section.viewer) ? `${who(section.viewer)} asked for cards` : `${who(section.viewer)} got asked for cards`)">
                      {{ isOutgoing(trade, section.viewer) ? '→' : '←' }}
                    </span>
                    <template v-if="isMe(trade.requester)">You</template>
                    <NuxtLink v-else :to="playerRoute(trade.requester)">{{ displayName(trade.requester) }}</NuxtLink>
                    {{ trade.paper ? '&' : 'asked' }}
                    <template v-if="isMe(trade.owner)">you</template>
                    <NuxtLink v-else :to="playerRoute(trade.owner)">{{ displayName(trade.owner) }}</NuxtLink>
                  </p>
                  <span class="trade__status" :class="`trade__status--${statusOf(trade).tone}`">{{ statusOf(trade).label }}</span>
                  <span v-if="trade.paper" class="trade__paper" title="Cards were handed over in person and scanned">{{ paperTradeLabel(trade) }}</span>
                  <span v-if="trade.demo" class="trade__demo" title="Seeded test data">Demo</span>
                  <span class="trade__dates">
                    Opened {{ formatDate(trade.createdAt) }}
                    <template v-if="trade.status === 'open' && trade.updatedAt !== trade.createdAt"> · Updated {{ formatDate(trade.updatedAt) }}</template>
                  </span>
                </header>

                <div class="trade__sides">
                  <div v-for="side in tradeSides(trade, section.viewer)" :key="side.key" class="trade__side">
                    <p class="trade__side-label">
                      {{ side.label }}
                      <span
                        v-if="side.exchanged !== undefined"
                        class="trade__exchange"
                        :class="{ 'trade__exchange--done': side.exchanged }"
                        :title="side.exchanged ? 'The cards were handed over or sent' : 'The cards still have to be handed over or sent'"
                      >{{ side.exchanged ? 'Traded in Paper ✓' : 'Not exchanged' }}</span>
                    </p>
                    <p v-if="side.cards.length === 0 && !side.points" class="trade__side-empty">{{ side.empty }}</p>
                    <ul v-else class="trade__cards">
                      <li v-if="side.points" class="trade__card trade__card--points"><TradesLPointCard :points="side.points" /></li>
                      <li
                        v-for="(card, index) in side.cards"
                        :key="`${card.name}-${index}`"
                        class="trade__card"
                        @mouseenter="showPreview(card, $event)"
                        @mousemove="movePreview"
                        @mouseleave="preview.url = ''"
                      >
                        <span class="trade__card-art">
                          <img
                            v-if="cardImage(card, 'small')"
                            :src="cardImage(card, 'small')!"
                            :alt="card.name"
                            loading="lazy"
                            class="trade__card-img"
                          />
                          <span v-else class="trade__card-img trade__card-img--plate">{{ card.name }}</span>
                          <UIFoilSheen v-if="card.foil" />
                        </span>
                        <span class="trade__card-name">{{ card.name }}</span>
                      </li>
                    </ul>
                  </div>
                </div>

                <footer class="trade__foot">
                  <span class="trade__meta">
                    <span v-if="trade.comments.length" class="trade__comments" :title="`${trade.comments.length} comments`">
                      <span aria-hidden="true">❝</span> {{ trade.comments.length }}
                    </span>
                    <span v-if="trade.status === 'open'" class="trade__confirms">
                      <span :class="{ 'trade__confirm--on': confirmedBy(trade).me }">You {{ confirmedBy(trade).me ? '✓' : '·' }}</span>
                      <span :class="{ 'trade__confirm--on': confirmedBy(trade).them }">{{ displayName(counterpart(trade, myName)) }} {{ confirmedBy(trade).them ? '✓' : '·' }}</span>
                    </span>
                  </span>
                  <span v-if="isParticipant(trade)" class="trade__actions">
                    <span v-if="exchangeError[trade.id]" class="trade__exchange-error" role="alert">{{ exchangeError[trade.id] }}</span>
                    <button
                      v-if="myCardsExchanged(trade) === false"
                      type="button"
                      class="trade__exchange-button"
                      :disabled="exchanging === trade.id"
                      :title="`You handed your cards to ${displayName(counterpart(trade, myName))} or sent them`"
                      @click="markExchanged(trade)"
                    >
                      Mark my cards as exchanged
                    </button>
                    <!-- Only the two players can open a trade (and read its conversation). -->
                    <button type="button" class="trade__open" @click="openTrade(trade.id)">
                      <UITradeCardsIcon />
                      {{ trade.status === 'open' ? 'Open trade' : 'View trade' }}
                    </button>
                  </span>
                </footer>
              </div>
            </article>
          </li>
        </ol>
      </section>
    </template>

    <Teleport to="body">
      <div
        v-if="preview.url"
        class="trades-preview"
        :style="{ left: `${preview.x}px`, top: `${preview.y}px` }"
      >
        <img :src="preview.url" alt="" class="trades-preview__img" />
        <UIFoilSheen v-if="preview.foil" />
      </div>
    </Teleport>
  </div>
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
import { formatPlayerName } from '~/utils/playerNames'
import type { CrossTradeRecord } from '~/utils/crossTrades'
import { cardsExchanged, paperTradeLabel, type TradeCard, type TradeRecord } from '~/utils/cardpool'

const { displayName } = usePlayerNames()

useHead({ title: 'Trades' })

const { user } = useAuth()
const { tradeRevision } = useRealtimeNotifications()
const { refreshOpenCount } = useOpenTrades()
const { openTrade, lastChanged } = useTradeDialog()
const route = useRoute()

// Forwards the session cookie during SSR.
const requestFetch = import.meta.server ? useRequestFetch() : $fetch
const { data, pending, error, refresh } = await useAsyncData(
  'trades:all',
  () => requestFetch<{ trades: TradeRecord[] }>('/api/trades', { query: { status: 'all' } }),
)
const trades = computed(() => data.value?.trades ?? [])

// The dialog changed a trade: show it right away.
watch(lastChanged, (changed) => {
  if (!changed || !data.value) return
  const rest = data.value.trades.filter((trade) => trade.id !== changed.id)
  data.value = { ...data.value, trades: [changed, ...rest] }
  // Completing a trade can take the other half of a Paper Trade into it.
  if (changed.paper) void refresh()
})

// /trades?trade=<id> opens that trade.
onMounted(() => {
  if (typeof route.query.trade === 'string' && route.query.trade) openTrade(route.query.trade)
  if (typeof route.query.crossTrade === 'string' && route.query.crossTrade) void openCrossTrade(route.query.crossTrade)
})

// ── Cross trades ─────────────────────────────────────────────────────────────

const { revision: crossRevision, list: listCrossTrades, open: openCrossTradeById } = useCrossTrade()
const crossTrades = ref<CrossTradeRecord[]>([])

async function loadCrossTrades() {
  crossTrades.value = (await listCrossTrades().catch(() => crossTrades.value)).filter((cross) => cross.id)
}
onMounted(() => void loadCrossTrades())
watch(crossRevision, () => void loadCrossTrades())

async function openCrossTrade(id: string) {
  await openCrossTradeById(id).catch(() => {})
}

function crossStatus(cross: CrossTradeRecord) {
  if (cross.status === 'closed') {
    return cross.outcome === 'completed' ? { label: 'Completed', tone: 'done' } : { label: 'Cancelled', tone: 'closed' }
  }
  const mine = cross.participants.find((player) => sameName(player.name, myName.value))
  if (mine && !mine.confirmed) return { label: 'Your turn', tone: 'turn' }
  const waiting = cross.participants.filter((player) => !player.confirmed).length
  return { label: waiting ? `Waiting for ${waiting}` : 'Confirmed', tone: 'open' }
}

// ── Another player's past trades (finished trades are public) ────────────────

const myName = computed(() => user.value ?? '')
const sameName = (left: string, right: string) => normalizeDeckIdentityKey(left) === normalizeDeckIdentityKey(right)

const { data: allPlayers } = await useFetch<string[]>('/api/players')
const otherPlayers = computed(() =>
  [...(allPlayers.value ?? [])]
    .filter((name) => !sameName(name, myName.value))
    .sort((left, right) => left.localeCompare(right)),
)

// '' = you.
const selectedPlayer = ref('')
const viewingSelf = computed(() => !selectedPlayer.value || sameName(selectedPlayer.value, myName.value))
const otherTrades = ref<TradeRecord[]>([])
const otherLoading = ref(false)
const otherFailed = ref(false)
let otherRequest = 0

async function loadOtherTrades() {
  const request = ++otherRequest
  if (viewingSelf.value) {
    otherTrades.value = []
    otherLoading.value = false
    otherFailed.value = false
    return
  }
  otherLoading.value = true
  otherFailed.value = false
  try {
    const result = await $fetch<{ trades: TradeRecord[] }>('/api/trades', { query: { status: 'closed', player: selectedPlayer.value } })
    if (request === otherRequest) otherTrades.value = result.trades
  } catch {
    if (request === otherRequest) {
      otherTrades.value = []
      otherFailed.value = true
    }
  } finally {
    if (request === otherRequest) otherLoading.value = false
  }
}

watch(selectedPlayer, () => void loadOtherTrades())

// A trade notification means something changed: reload the list and the menu count.
watch(tradeRevision, () => {
  void refresh()
  void refreshOpenCount()
  if (!viewingSelf.value) void loadOtherTrades()
})

const byRecent = (left: TradeRecord, right: TradeRecord) => (right.updatedAt ?? '').localeCompare(left.updatedAt ?? '')
const openTrades = computed(() => trades.value.filter((trade) => trade.status === 'open').sort(byRecent))
// Cancelled trades are dropped: past trades lists only deals that went through.
const isPastTrade = (trade: TradeRecord) => trade.status === 'closed' && trade.outcome !== 'cancelled'
const myPastTrades = computed(() => trades.value.filter(isPastTrade).sort(byRecent))
const pastTrades = computed(() => (viewingSelf.value ? myPastTrades.value : otherTrades.value.filter(isPastTrade).sort(byRecent)))

// Free text over the past trades: card names and the two players.
const pastSearch = ref('')

/** Lower case, without accents or punctuation, so "jaces" finds "Jace's" and "lim dul" finds "Lim-Dûl". */
function searchText(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f'’]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

/** Every word has to hit the same card (or a player), so "sol ring" doesn't match "Solemn Simulacrum" plus "The One Ring". */
function matchesSearch(trade: TradeRecord, words: string[]) {
  const players = searchText([trade.requester, trade.owner].flatMap((name) => [name, displayName(name)]).join(' '))
  const cards = [...trade.requestedCards, ...trade.offeredCards].map((card) => searchText(card.name))
  if (trade.requestedPoints || trade.offeredPoints) cards.push(searchText('L-Points'))
  return ['', ...cards].some((card) => words.every((word) => card.includes(word) || players.includes(word)))
}

// Only trades whose cards the viewer still has to hand over or send.
const onlyNotExchanged = ref(false)

const shownPastTrades = computed(() => {
  const words = searchText(pastSearch.value).split(' ').filter(Boolean)
  const viewer = pastViewer.value
  return pastTrades.value.filter((trade) =>
    (!onlyNotExchanged.value || exchangedBy(trade, viewer) === false)
    && (!words.length || matchesSearch(trade, words)))
})

const pastEmpty = computed(() => {
  if (onlyNotExchanged.value && !pastSearch.value.trim()) {
    return viewingSelf.value ? 'Nothing left to exchange: all your cards are handed over.' : `${displayName(selectedPlayer.value)} has handed over all their cards.`
  }
  if (pastTrades.value.length) return `No past trades match “${pastSearch.value.trim()}”${onlyNotExchanged.value ? ' among the ones not exchanged' : ''}.`
  return viewingSelf.value ? 'No finished trades yet.' : `${displayName(selectedPlayer.value)} has no finished trades yet.`
})

const pastViewer = computed(() => (viewingSelf.value ? myName.value : selectedPlayer.value))

const sections = computed(() => [
  {
    key: 'open',
    title: 'Open trades',
    viewer: myName.value,
    trades: openTrades.value,
    loading: false,
    failed: false,
    empty: 'No open trades. Right-click a card in another player\'s cardpool to ask for it.',
  },
  {
    key: 'past',
    title: 'Past trades',
    viewer: pastViewer.value,
    trades: shownPastTrades.value,
    loading: !viewingSelf.value && otherLoading.value,
    failed: !viewingSelf.value && otherFailed.value,
    empty: pastEmpty.value,
  },
])

const toExchange = computed(() => myPastTrades.value.filter((trade) => myCardsExchanged(trade) === false).length)

const subtitle = computed(() => {
  const open = openTrades.value.length
  const pending = toExchange.value ? ` · ${toExchange.value} not exchanged` : ''
  return `${open} open trade${open === 1 ? '' : 's'} · ${myPastTrades.value.length} in the past${pending}.`
})

// ── Who is who ───────────────────────────────────────────────────────────────
// Trades read from one player's side: yours, or the player picked for past trades.

function isMe(name: string) {
  return sameName(name, myName.value)
}

/** "You" for yourself, else the player's name. */
function who(name: string) {
  return isMe(name) ? 'You' : displayName(name)
}

function isParticipant(trade: TradeRecord) {
  return isMe(trade.requester) || isMe(trade.owner)
}

function isOutgoing(trade: TradeRecord, viewer: string) {
  return sameName(trade.requester, viewer)
}

/** Opened with an offer (e.g. from a wantlist): so far the opener only gives cards. */
function tradeOpenedWithOffer(trade: TradeRecord) {
  return trade.requestedCards.length === 0 && trade.offeredCards.length > 0
}

function counterpart(trade: TradeRecord, viewer: string) {
  return isOutgoing(trade, viewer) ? trade.owner : trade.requester
}

function gets(name: string) {
  return isMe(name) ? 'You get' : `${displayName(name)} gets`
}

/** requestedCards go from owner to requester, offeredCards the other way. */
function tradeSides(trade: TradeRecord, viewer: string) {
  const outgoing = isOutgoing(trade, viewer)
  return [
    {
      key: 'get',
      label: gets(viewer),
      cards: outgoing ? trade.requestedCards : trade.offeredCards,
      points: outgoing ? trade.requestedPoints : trade.offeredPoints,
      empty: trade.paper ? 'Nothing handed over' : 'Nothing picked yet',
      // Handed over by the other player.
      exchanged: cardsExchanged(trade, !outgoing),
    },
    {
      key: 'give',
      label: gets(counterpart(trade, viewer)),
      cards: outgoing ? trade.offeredCards : trade.requestedCards,
      points: outgoing ? trade.offeredPoints : trade.requestedPoints,
      empty: trade.paper ? 'Nothing handed over' : 'Nothing picked yet',
      exchanged: cardsExchanged(trade, outgoing),
    },
  ]
}

/** Whether `player` handed over the cards they give in this trade (undefined: nothing to track). */
function exchangedBy(trade: TradeRecord, player: string) {
  return cardsExchanged(trade, isOutgoing(trade, player))
}

function myCardsExchanged(trade: TradeRecord) {
  return isParticipant(trade) ? exchangedBy(trade, myName.value) : undefined
}

// ── Handing the cards over ───────────────────────────────────────────────────

const exchanging = ref<string | null>(null)
const exchangeError = reactive<Record<string, string>>({})

async function markExchanged(trade: TradeRecord) {
  exchanging.value = trade.id
  delete exchangeError[trade.id]
  try {
    const response = await $fetch<{ trade: TradeRecord }>(`/api/trades/${encodeURIComponent(trade.id)}/exchanged`, {
      method: 'POST',
      body: { exchanged: true },
    })
    // Shown right away (see the lastChanged watcher above), and in the menu's count.
    lastChanged.value = response.trade
    void refreshOpenCount()
  } catch (error: any) {
    exchangeError[trade.id] = error?.data?.statusMessage ?? 'That did not work. Please try again.'
  } finally {
    exchanging.value = null
  }
}

/** Confirmations of an open trade, which is always one of yours. */
function confirmedBy(trade: TradeRecord) {
  const outgoing = isOutgoing(trade, myName.value)
  return {
    me: outgoing ? trade.requesterConfirmed : trade.ownerConfirmed,
    them: outgoing ? trade.ownerConfirmed : trade.requesterConfirmed,
  }
}

function statusOf(trade: TradeRecord) {
  if (trade.status === 'closed') {
    if (trade.outcome === 'completed') return { label: 'Completed', tone: 'done' }
    if (trade.outcome === 'cancelled') return { label: 'Cancelled', tone: 'closed' }
    return { label: 'Closed', tone: 'closed' }
  }
  const { me, them } = confirmedBy(trade)
  if (them && !me) return { label: 'Your turn', tone: 'turn' }
  if (me && !them) return { label: 'Waiting', tone: 'open' }
  return { label: 'Open', tone: 'open' }
}

const playerPortraits = import.meta.glob('../assets/img/*.webp', { eager: true, import: 'default' }) as Record<string, string>

function portrait(name: string) {
  return playerPortraits[`../assets/img/${name.toLowerCase()}.webp`] ?? null
}

function playerRoute(name: string) {
  return { path: `/players/${encodeURIComponent(formatPlayerName(name))}`, query: { tab: 'cardpool' } }
}

const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
function formatDate(value?: string) {
  return value ? dateFormat.format(new Date(value)) : '—'
}

/** When a past trade closed: its day on the timeline. */
function closedAt(trade: TradeRecord) {
  return trade.closedAt ?? trade.updatedAt
}

/** Closed on the same day as the trade above it: the timeline shows that day once. */
function closedSameDayAsPrevious(trades: TradeRecord[], index: number) {
  const previous = trades[index - 1]
  return Boolean(previous) && formatDate(closedAt(previous!)) === formatDate(closedAt(trades[index]!))
}

// ── Card images (in the printing the trade names) ────────────────────────────

const cardData = shallowRef(new Map<string, ScryfallCard | null>())

function identifier(card: TradeCard): ScryfallCardIdentifier {
  if (card.printing?.id) return { name: card.name, id: card.printing.id }
  if (card.printing?.set) return { name: card.name, setCode: card.printing.set }
  return { name: card.name }
}

const shownTrades = computed(() => [...trades.value, ...otherTrades.value])

watch(shownTrades, async (list) => {
  if (!import.meta.client || !list.length) return
  const identifiers = list.flatMap((trade) => [...trade.requestedCards, ...trade.offeredCards]).map(identifier)
  cardData.value = await fetchCardsByIdentifiers(identifiers)
}, { immediate: true })

function cardImage(card: TradeCard, size: 'small' | 'normal') {
  const scryfall = cardData.value.get(cardIdentifierKey(identifier(card)))
  return scryfall ? getCardImageUrl(scryfall, size) : null
}

// Hover: the card, bigger, beside the cursor.
const preview = reactive({ url: '', foil: false, x: 0, y: 0 })
const PREVIEW_WIDTH = 260
const PREVIEW_HEIGHT = Math.round(PREVIEW_WIDTH * 88 / 63)

function movePreview(event: MouseEvent) {
  const right = event.clientX + 20
  preview.x = right + PREVIEW_WIDTH > window.innerWidth ? event.clientX - 20 - PREVIEW_WIDTH : right
  preview.y = Math.min(Math.max(event.clientY - PREVIEW_HEIGHT / 2, 8), Math.max(window.innerHeight - PREVIEW_HEIGHT - 8, 8))
}

function showPreview(card: TradeCard, event: MouseEvent) {
  preview.url = cardImage(card, 'normal') ?? ''
  preview.foil = Boolean(card.foil)
  movePreview(event)
}

// A card filtered away under the cursor never fires mouseleave.
watch([pastSearch, onlyNotExchanged], () => {
  preview.url = ''
})
</script>

<style lang="scss" scoped>
$faulty-color: #e0605a;

.trades__note {
  color: $color-text-muted;
  text-align: center;

  &--error {
    color: $faulty-color;
  }
}

.trades__section {
  max-width: 1100px;
  margin: 0 auto $spacing-12;
}

.trades__section-head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: $spacing-3;
  margin-bottom: $spacing-4;
  padding-bottom: $spacing-2;
  border-bottom: 1px solid rgba($color-accent, 0.18);
}

.trades__section-title {
  display: inline-flex;
  align-items: center;
  gap: $spacing-3;
  font-size: $font-size-xl;
}

.trades__filters {
  display: flex;
  flex-wrap: wrap;
  gap: $spacing-3 $spacing-4;
}

.trades__filter {
  display: inline-flex;
  align-items: center;
  gap: $spacing-2;
}

.trades__filter-label {
  @include ui-label(0.62rem);
  color: $color-text-muted;
}

.trades__filter--toggle {
  cursor: pointer;
}

.trades__filter-check {
  width: 14px;
  height: 14px;
  margin: 0;
  accent-color: $color-accent;
  cursor: pointer;
}

.trades__filter-select,
.trades__filter-input {
  min-width: 12rem;
  padding: 6px 10px;
  border: 1px solid $border-color-strong;
  border-radius: 0;
  background: rgba(3, 3, 3, 0.85);
  color: $color-text;
  font: inherit;
  font-size: $font-size-sm;

  &:focus {
    outline: none;
    border-color: $color-accent;
  }
}

.trades__section-count {
  min-width: 26px;
  padding: 1px 8px;
  border-radius: $border-radius-full;
  background: rgba(255, 255, 255, 0.06);
  font-family: $font-family-ui;
  font-size: $font-size-sm;
  color: $color-text-muted;
  text-align: center;
}

.trades__empty {
  padding: $spacing-6;
  border: 1px dashed $border-color;
  color: $color-text-muted;
  font-size: $font-size-sm;
  text-align: center;
}

.trades__list {
  display: flex;
  flex-direction: column;
  gap: $spacing-3;
  list-style: none;
}

// Past trades: a date column on a timeline, as in a player's shop history.
.trades__list--ledger {
  position: relative;

  &::before {
    content: '';
    position: absolute;
    top: $timeline-node-y;
    bottom: 0;
    left: $timeline-spine-x;
    width: 1px;
    background: linear-gradient(180deg, rgba($color-accent, 0.45), rgba($color-accent, 0.04));
  }
}

.trades__entry {
  position: relative;
  display: grid;
  grid-template-columns: $timeline-date-width minmax(0, 1fr);
  gap: $spacing-4;

  // The diamond in the status's colour: green for a completed trade, ash for a cancelled one.
  &--done   { --timeline-tone: #8fbf73; }
  &--closed { --timeline-tone: #{$color-text-muted}; }
}

.trades__cross {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: $spacing-2 $spacing-3;
  padding: $spacing-3 $spacing-4;
  border: 1px solid $border-color;
  border-left: 3px solid rgba($color-accent, 0.7);
  background: #0b0908;
}

.trades__cross-players {
  flex: 1 1 14rem;
  min-width: 0;
  font-family: $font-family-ui;
  font-weight: $font-weight-semibold;
  color: $color-text;
}

// ── One trade ────────────────────────────────────────────────────────────────

.trade {
  display: grid;
  grid-template-columns: 72px minmax(0, 1fr);
  gap: $spacing-4;
  padding: $spacing-4;
  border: 1px solid $border-color;
  border-left: 3px solid rgba($color-accent, 0.7);
  background: #0b0908;

  &--closed {
    border-left-color: $border-color-strong;
    background: #080706;

    .trade__portrait {
      filter: grayscale(0.8) brightness(0.8);
    }
  }
}

.trade__player {
  align-self: start;
}

.trade__portrait {
  display: block;
}

.trade__main {
  display: flex;
  flex-direction: column;
  gap: $spacing-3;
  min-width: 0;
}

.trade__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px $spacing-3;
}

.trade__title {
  display: inline-flex;
  align-items: center;
  gap: $spacing-2;
  font-family: $font-family-ui;
  font-size: $font-size-base;
  font-weight: $font-weight-semibold;
  color: $color-text;

  a {
    color: $color-accent;
    text-decoration: none;

    &:hover {
      text-decoration: underline;
    }
  }
}

.trade__direction {
  color: $color-text-muted;
}

.trade__status,
.trade__paper,
.trade__demo {
  padding: 1px 8px;
  border-radius: $border-radius-full;
  @include ui-label(0.6rem);
  letter-spacing: 0.14em;
}

.trade__status {
  background: rgba($color-accent, 0.14);
  color: $color-accent;

  &--turn {
    background: $color-accent;
    color: $color-text-inverse;
  }

  &--done {
    background: rgba(#8fbf73, 0.14);
    color: #8fbf73;
  }

  &--closed {
    background: rgba(255, 255, 255, 0.06);
    color: $color-text-muted;
  }
}

.trade__paper {
  border: 1px solid rgba($color-accent, 0.6);
  color: $color-accent;
}

.trade__demo {
  border: 1px dashed $border-color-strong;
  color: $color-text-muted;
}

.trade__dates {
  margin-left: auto;
  font-size: $font-size-xs;
  color: $color-text-muted;
}

.trade__sides {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: $spacing-4;
}

.trade__side {
  min-width: 0;

  & + & {
    padding-left: $spacing-4;
    border-left: 1px solid $border-color;
  }
}

.trade__side-label {
  margin-bottom: $spacing-2;
  @include ui-label(0.62rem);
  letter-spacing: 0.16em;
  color: $color-text-muted;
}

.trade__exchange {
  margin-left: $spacing-2;
  padding: 1px 6px;
  border: 1px dashed rgba($color-accent, 0.6);
  border-radius: $border-radius-full;
  color: $color-accent;
  letter-spacing: 0.1em;

  &--done {
    border: 1px solid rgba(#6fa8d6, 0.4);
    color: #6fa8d6;
  }
}

.trade__side-empty {
  font-size: $font-size-sm;
  font-style: italic;
  color: $color-text-muted;
}

.trade__cards {
  display: flex;
  flex-wrap: wrap;
  gap: $spacing-3;
  list-style: none;
}

.trade__card {
  display: flex;
  flex-direction: column;
  gap: 4px;
  width: 92px;
  cursor: zoom-in;

  &--points {
    cursor: default;
  }
}

.trade__card-art {
  position: relative;
  display: block;
  width: 92px;
  border-radius: 4.5% / 3.2%;
}

.trade__card-img {
  display: block;
  width: 92px;
  aspect-ratio: 63 / 88;
  border-radius: 4.5% / 3.2%;
  object-fit: cover;
  background: $color-bg-elevated;
  box-shadow: 0 6px 12px -8px rgba(0, 0, 0, 0.9);

  &--plate {
    display: flex;
    align-items: flex-end;
    padding: 6px;
    font-size: $font-size-xs;
    color: $color-text-muted;
  }
}

.trade__card-name {
  overflow: hidden;
  font-size: $font-size-xs;
  line-height: 1.25;
  color: $color-text;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.trade__foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: $spacing-2 $spacing-4;
  padding-top: $spacing-3;
  border-top: 1px solid $border-color;
}

.trade__meta {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: $spacing-4;
  font-size: $font-size-xs;
  color: $color-text-muted;
}

.trade__comments {
  color: $color-text;

  span {
    color: $color-accent;
  }
}

.trade__confirms {
  display: inline-flex;
  gap: $spacing-3;
}

.trade__confirm--on {
  color: #8fbf73;
}

.trade__actions {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: $spacing-2 $spacing-3;
  margin-left: auto;
}

.trade__exchange-error {
  font-size: $font-size-xs;
  color: $faulty-color;
}

// Still to do: stands out from the quiet past-trade plate beside it.
.trade__exchange-button {
  padding: 5px 10px;
  @include button-minor(0.66rem);

  &:disabled {
    opacity: 0.6;
    cursor: wait;
  }
}

.trade__open {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 10px;
  @include button-minor(0.66rem);

  // Past trades: same plate, but dark, so finished deals read quieter.
  .trade--closed & {
    border-color: $border-color-strong;
    background: $color-bg-elevated;
    color: $color-text-muted;

    &:hover,
    &:focus-visible {
      border-color: rgba($color-accent, 0.5);
      color: $color-accent-light;
      filter: none;
    }
  }
}

.trades-preview {
  position: fixed;
  z-index: 9999;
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

@media (max-width: $breakpoint-md) {
  // Search and player each take a full row, their fields lined up.
  .trades__filters {
    width: 100%;
  }

  .trades__filter {
    flex: 1 1 100%;
  }

  .trades__filter-label {
    flex: 0 0 3.5rem;
  }

  .trades__filter--toggle .trades__filter-label {
    flex: none;
  }

  .trades__filter-select,
  .trades__filter-input {
    flex: 1;
    width: auto;
    min-width: 0;
  }

  .trades__list--ledger::before {
    display: none;
  }

  .trades__entry {
    grid-template-columns: 1fr;
    gap: $spacing-1;
  }

  .trade {
    grid-template-columns: 48px minmax(0, 1fr);
    gap: $spacing-3;
    padding: $spacing-3;
  }

  .trade__portrait {
    --portrait-size: 48px !important;
  }

  .trade__dates {
    margin-left: 0;
    flex-basis: 100%;
  }

  .trade__sides {
    grid-template-columns: minmax(0, 1fr);
  }

  .trade__side + .trade__side {
    padding-left: 0;
    padding-top: $spacing-3;
    border-left: 0;
    border-top: 1px solid $border-color;
  }
}
</style>
