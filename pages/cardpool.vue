<template>
  <!-- Every player's cards in one place. Each card is edged and dotted in its
       owners' colours; the players beside it lead to their own cardpools. -->
  <div class="page page--cardpool">
    <section
      class="pool"
      :style="{ '--cardpool-card-scale': String(cardScale) }"
      aria-labelledby="pool-title"
      @mouseover="onHover"
      @focusin="onHover"
    >
      <div class="pool__main">
        <header class="pool__header">
          <div>
            <p class="pool__eyebrow">Every player's collection</p>
            <h1 id="pool-title" class="pool__title">All Cards In The League</h1>
          </div>
          <dl class="pool__summary">
            <div v-for="item in summaryItems" :key="item.label" class="pool__summary-item">
              <dt>{{ item.label }}</dt>
              <dd :class="{ 'is-accent': 'accent' in item }">{{ item.value }}</dd>
            </div>
          </dl>
        </header>

        <div class="pool__toolbar">
          <PlayersCardpoolFilters
            v-model:query="query"
            v-model:colors="activeColors"
            v-model:mana-values="activeManaValues"
            v-model:rarity="rarity"
            v-model:sort-key="sortKey"
            v-model:card-type="cardType"
            :disabled="isEmpty"
            :match-count="filteredEntries.length"
            :total-count="allEntries.length"
            search-placeholder="Search name, type, text, set or player…"
          >
            <template #actions>
              <label
                v-if="viewMode === 'cards'"
                class="pool-card-size"
                title="Card size (double-click to reset)"
                @dblclick="cardScale = 1"
              >
                <svg viewBox="0 0 20 20" aria-hidden="true" class="pool-card-size__icon pool-card-size__icon--small">
                  <rect x="6.5" y="5" width="7" height="10" rx="1" fill="none" stroke="currentColor" stroke-width="1.5" />
                </svg>
                <input
                  v-model.number="cardScale"
                  type="range"
                  class="pool-card-size__range"
                  aria-label="Card size"
                  :min="CARD_SCALE_MIN"
                  :max="CARD_SCALE_MAX"
                  step="0.05"
                  :disabled="isEmpty"
                />
                <svg viewBox="0 0 20 20" aria-hidden="true" class="pool-card-size__icon">
                  <rect x="4" y="1.5" width="12" height="17" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.5" />
                </svg>
              </label>
              <div class="pool-view-toggle" role="group" aria-label="Show cards as">
                <button
                  type="button"
                  class="pool-view-toggle__button"
                  :class="{ 'pool-view-toggle__button--active': viewMode === 'cards' }"
                  :aria-pressed="viewMode === 'cards'"
                  title="Card images"
                  @click="viewMode = 'cards'"
                >
                  <svg viewBox="0 0 20 20" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.5"><rect x="2.5" y="3" width="6" height="8" /><rect x="11.5" y="3" width="6" height="8" /><rect x="2.5" y="13" width="6" height="4" /><rect x="11.5" y="13" width="6" height="4" /></g></svg>
                  Cards
                </button>
                <button
                  type="button"
                  class="pool-view-toggle__button"
                  :class="{ 'pool-view-toggle__button--active': viewMode === 'list' }"
                  :aria-pressed="viewMode === 'list'"
                  title="Text list"
                  @click="viewMode = 'list'"
                >
                  <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 5 H17 M3 10 H17 M3 15 H17" fill="none" stroke="currentColor" stroke-width="1.5" /></svg>
                  List
                </button>
              </div>
            </template>
          </PlayersCardpoolFilters>
        </div>

        <p v-if="cardDataProgress" class="pool__note" aria-live="polite">
          Loading card data… {{ cardDataProgress.loaded }} / {{ cardDataProgress.total }}
        </p>
        <p v-if="error" class="pool__note pool__note--error" role="alert">Could not load the cardpools.</p>

        <p v-if="isEmpty" class="pool__empty">
          {{ pending ? 'Opening the vaults…' : 'No player has any cards yet.' }}
        </p>
        <p v-else-if="visibleCards.length === 0" class="pool__empty">No cards match these filters.</p>
        <!-- Right-click a card: its owners, and the wantlist. A tap on a touch screen shows the owners. -->
        <PlayersCardpoolGrid
          v-else-if="viewMode === 'cards'"
          :cards="visibleCards"
          :decorate="decorateCard"
          class="pool__grid"
          @contextmenu="onCardContextMenu"
          @pointerdown="onCardPointerDown"
          @click="onCardClick"
        />
        <div v-else @contextmenu="onCardContextMenu" @pointerdown="onCardPointerDown" @click="onCardClick">
          <PlayersCardpoolListView :groups="listGroups" />
        </div>
      </div>

      <!-- The players: each one's colour, and a way into their own cardpool. -->
      <!-- The players: a click shows only their cards (several at once); none picked shows everyone's.
           Hovering a player offers the way into their own cardpool. -->
      <nav class="pool__aside" aria-label="Filter by player">
        <div class="pool__aside-head">
          <p class="pool__aside-title">Players</p>
          <button v-if="selectedPlayers.size" type="button" class="pool__aside-reset" @click="selectedPlayers = new Set()">
            Show all
          </button>
        </div>
        <ul class="pool-players" :class="{ 'pool-players--filtered': selectedPlayers.size > 0 }">
          <li
            v-for="player in players"
            :key="player.key"
            class="pool-player"
            :class="{ 'pool-player--selected': selectedPlayers.has(player.key) }"
            :style="{ '--player-color': player.color }"
          >
            <button
              type="button"
              class="pool-player__toggle"
              :aria-pressed="selectedPlayers.has(player.key)"
              :title="selectedPlayers.has(player.key) ? `Hide ${player.shownName}'s cards again` : `Show only ${player.shownName}'s cards (click more players to add them)`"
              @click="togglePlayer(player.key)"
            >
              <span class="pool-player__swatch" aria-hidden="true" />
              <PlayersPlayerPortrait :name="player.playerName" :size="32" />
              <span class="pool-player__text">
                <span class="pool-player__name">{{ player.shownName }}<template v-if="player.isSelf"> (you)</template></span>
                <small class="pool-player__meta">{{ player.unique }} cards · {{ player.inDeck }} in decks</small>
              </span>
              <span class="pool-player__check" aria-hidden="true">✓</span>
            </button>
            <NuxtLink
              class="pool-player__link"
              :to="{ path: `/players/${encodeURIComponent(player.playerName)}`, query: { tab: 'cardpool' } }"
              :aria-label="`${player.shownName}'s cardpool`"
            >
              Cardpool →
            </NuxtLink>
          </li>
        </ul>
      </nav>
    </section>

    <PlayersCardpoolContextMenu
      :open="cardMenu.key !== null"
      :title="cardMenuEntry?.name ?? ''"
      :items="cardMenuItems"
      :owners="cardMenuOwners"
      :x="cardMenu.x"
      :y="cardMenu.y"
      @select="onCardMenuSelect"
      @close="cardMenu.key = null"
    />

    <PlayersCardpoolOwnerPopover
      :open="ownerTapEntry !== null"
      :title="ownerTapEntry?.name ?? ''"
      :owners="ownerTapOwners"
      :x="ownerTap.x"
      :y="ownerTap.y"
      @close="ownerTap.key = null"
    />

    <Teleport to="body">
      <p v-if="toast" class="pool-toast" role="status">{{ toast }}</p>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import { formatApproxCents } from '~/utils/cardValue'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import { playerColorMap } from '~/utils/playerColors'
import { MISSINGNO_CARDS } from '~/utils/missingno'
import {
  cardNameKey,
  createDeckCardCounter,
  isUntradableCard,
  DECK_COLOR_PALETTE,
  DEFAULT_CARDPOOL_SORT,
  filterCardpool,
  groupEntriesByType,
  sortCardpool,
  type CardMenuItem,
  type CardOwnerRow,
  type CardpoolColorFilter,
  type CardpoolEntry,
  type CardpoolOverviewResponse,
  type CardpoolRarity,
  type CardpoolSortKey,
  type CardpoolTypeFilter,
  type CardPrinting,
  type CardTileDecor,
  withBannedMark,
  withDeckCards,
  withGameChangerMark,
} from '~/utils/cardpool'

useHead({ title: 'Cardpool' })

const { user } = useAuth()
const { displayName } = usePlayerNames()
const { cardpoolChange } = useRealtimeNotifications()
const wantlist = useWantlist()
onMounted(() => void wantlist.ensure())

const { data, pending, error, refresh } = useLazyFetch<CardpoolOverviewResponse>('/api/cardpools', {
  key: 'cardpools',
  server: false,
})

// Someone's cardpool or decks changed: load again, once the burst is over.
let reloadTimer: ReturnType<typeof setTimeout> | undefined
watch(() => cardpoolChange.value.seq, () => {
  clearTimeout(reloadTimer)
  reloadTimer = setTimeout(() => void refresh(), 400)
})
onBeforeUnmount(() => clearTimeout(reloadTimer))

// ── Players and their colours ────────────────────────────────────────────────

interface PoolPlayer {
  key: string
  playerName: string
  shownName: string
  color: string
  isSelf: boolean
  unique: number
  inDeck: number
}

const selfKey = computed(() => normalizeDeckIdentityKey(user.value ?? ''))

/** By name; the colours follow that order, so a player keeps theirs from visit to visit. */
const players = computed<PoolPlayer[]>(() => {
  const colors = playerColorMap((data.value?.players ?? []).map((player) => player.playerName), displayName)
  return [...(data.value?.players ?? [])]
    .sort((left, right) => displayName(left.playerName).localeCompare(displayName(right.playerName)))
    .map((player) => {
      // Basic lands are free for everyone: they belong to no one in particular.
      const cards = player.cards.filter((card) => !card.unlimited)
      return {
        key: normalizeDeckIdentityKey(player.playerName),
        playerName: player.playerName,
        shownName: displayName(player.playerName),
        color: colors.get(normalizeDeckIdentityKey(player.playerName)) ?? DECK_COLOR_PALETTE[0]!,
        isSelf: normalizeDeckIdentityKey(player.playerName) === selfKey.value,
        unique: cards.length,
        inDeck: cards.filter((card) => card.inDeck).length,
      }
    })
})

const playerByKey = computed(() => new Map(players.value.map((player) => [player.key, player])))

// ── Player filter: none picked shows everyone; kept in the URL (?players=a,b) ─

const route = useRoute()
const router = useRouter()
const selectedPlayers = ref(new Set(
  String(route.query.players ?? '').split(',').map((key) => normalizeDeckIdentityKey(key)).filter(Boolean),
))

function togglePlayer(key: string) {
  const next = new Set(selectedPlayers.value)
  if (!next.delete(key)) next.add(key)
  selectedPlayers.value = next
}

watch(selectedPlayers, (selected) => {
  const players = selected.size ? [...selected].join(',') : undefined
  if (players === route.query.players) return
  void router.replace({ query: { ...route.query, players } })
})

// Players who left the list (dormant meanwhile) drop out of the filter.
watch(players, (list) => {
  if (!list.length) return
  const known = new Set(list.map((player) => player.key))
  const kept = [...selectedPlayers.value].filter((key) => known.has(key))
  if (kept.length !== selectedPlayers.value.size) selectedPlayers.value = new Set(kept)
})

// ── The cards, one tile per card name, with who owns how many ────────────────

interface CardOwner {
  key: string
  quantity: number
  inDeck: boolean
  reserved: boolean
  irregular: number
  foil: number
}

interface PoolCard {
  name: string
  printing?: CardPrinting
  gameChanger?: boolean
  banned?: boolean
  owners: CardOwner[]
}

const poolCards = computed(() => {
  const cards = new Map<string, PoolCard>()
  for (const player of data.value?.players ?? []) {
    const key = normalizeDeckIdentityKey(player.playerName)
    for (const card of player.cards) {
      if (card.unlimited || card.quantity <= 0) continue
      const nameKey = cardNameKey(card.name)
      const entry = cards.get(nameKey) ?? { name: card.name, printing: card.printing, owners: [] }
      entry.printing ??= card.printing
      if (card.gameChanger) entry.gameChanger = true
      if (card.banned) entry.banned = true
      entry.owners.push({
        key,
        quantity: card.quantity,
        inDeck: Boolean(card.inDeck),
        reserved: Boolean(card.reserved),
        irregular: card.irregular ?? 0,
        foil: card.foil ?? 0,
      })
      cards.set(nameKey, entry)
    }
  }
  // Owners in the sidebar's order, so the dots line up with it.
  const order = new Map(players.value.map((player, index) => [player.key, index]))
  for (const card of cards.values()) card.owners.sort((left, right) => (order.get(left.key) ?? 0) - (order.get(right.key) ?? 0))
  return cards
})

// ── Card data from Scryfall ──────────────────────────────────────────────────

const { progress: cardDataProgress, toEntry } = useCardpoolCardData(() => [...poolCards.value.values()])

/** The cards on screen: with players picked, only theirs, and only their copies counted. */
const shownPoolCards = computed(() => {
  if (selectedPlayers.value.size === 0) return poolCards.value
  const shown = new Map<string, PoolCard>()
  for (const [key, card] of poolCards.value) {
    const owners = card.owners.filter((owner) => selectedPlayers.value.has(owner.key))
    if (owners.length) shown.set(key, { ...card, owners })
  }
  return shown
})

function poolEntry(card: PoolCard): CardpoolEntry {
  const foilCopies = card.owners.reduce((sum, owner) => sum + owner.foil, 0)
  return toEntry({
    name: card.name,
    quantity: card.owners.reduce((sum, owner) => sum + owner.quantity, 0),
    foil: foilCopies > 0,
    foilCopies: foilCopies || undefined,
    inDeck: card.owners.some((owner) => owner.inDeck),
    reserved: card.owners.some((owner) => owner.reserved),
    irregular: card.owners.reduce((sum, owner) => sum + owner.irregular, 0) || undefined,
    gameChanger: card.gameChanger,
    banned: card.banned,
    printing: card.printing,
  })
}

const allEntries = computed(() => [...shownPoolCards.value.values()].map(poolEntry))
const isEmpty = computed(() => allEntries.value.length === 0)

const summaryItems = computed(() => [
  { label: 'Players', value: selectedPlayers.value.size || players.value.length },
  { label: 'Unique', value: allEntries.value.length },
  { label: 'Copies', value: allEntries.value.reduce((sum, entry) => sum + entry.quantity, 0) },
  { label: 'In decks', value: allEntries.value.filter((entry) => entry.inDeck).length },
  // All pools together, so only while no player is picked: one player's value is never shown.
  ...(!selectedPlayers.value.size && typeof data.value?.valueCents === 'number'
    ? [{ label: 'Total value', value: formatApproxCents(data.value.valueCents), accent: true }]
    : []),
])

// ── Filters and views ────────────────────────────────────────────────────────

const query = ref('')
const rarity = ref<CardpoolRarity | 'all'>('all')
const sortKey = ref<CardpoolSortKey>(DEFAULT_CARDPOOL_SORT)
const activeColors = ref(new Set<CardpoolColorFilter>())
const activeManaValues = ref(new Set<number>())
const cardType = ref<CardpoolTypeFilter | 'all'>('all')

/** "in deck", "reserved" … and the owners' names, so a search for a player finds their cards. */
function cardSearchTags(entry: CardpoolEntry): string[] {
  const tags: string[] = []
  if (entry.inDeck) tags.push('in deck', 'in decks')
  if (entry.reserved) tags.push('reserved', 'maybeboard')
  if (entry.irregular) tags.push('irregular', 'pending')
  if (wantlist.has(entry.name)) tags.push('wanted', 'wantlist')
  for (const owner of shownPoolCards.value.get(entry.id)?.owners ?? []) {
    const player = playerByKey.value.get(owner.key)
    if (player) tags.push(player.shownName.toLowerCase(), player.playerName.toLowerCase())
  }
  return tags
}

const filteredEntries = computed(() =>
  filterCardpool(allEntries.value, {
    query: query.value,
    colors: activeColors.value,
    rarity: rarity.value,
    manaValues: activeManaValues.value,
    cardType: cardType.value,
    tags: cardSearchTags,
  }),
)
const visibleCards = computed(() => sortCardpool(filteredEntries.value, sortKey.value))

// THE IDIOT SANDWICH (composables/unlocks/useCardSearchUnlocks): searched here too; nobody's own cardpool.
useCardSearchUnlocks(query, () => 'other')

// CORRUPTED DATA (server/api/unlocks/missingno): the whole list (no filter, no player picked, 600
// different cards or more; the server counts again) scrolled down to the bottom, then back to the top.
let reachedBottom = false
let corrupted = false
const wholeList = computed(() => !pending.value && !selectedPlayers.value.size
  && allEntries.value.length >= MISSINGNO_CARDS && filteredEntries.value.length === allEntries.value.length)
watch(wholeList, (whole) => { if (!whole) reachedBottom = false })
function checkCorruption() {
  if (corrupted || !user.value || !wholeList.value || isUnlockFound('missingno')) return
  if (!reachedBottom) {
    if (window.scrollY > 0 && window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) reachedBottom = true
    return
  }
  if (window.scrollY > 0) return
  corrupted = true
  void $fetch('/api/unlocks/missingno', { method: 'POST' }).catch(() => { corrupted = false })
}
onMounted(() => window.addEventListener('scroll', checkCorruption, { passive: true }))
onBeforeUnmount(() => window.removeEventListener('scroll', checkCorruption))

// The same view and card size as on a player's cardpool, kept in this browser.
const VIEW_STORAGE_KEY = 'cardpool:view:v1'
const CARD_SCALE_STORAGE_KEY = 'cardpool:card-scale:v1'
const CARD_SCALE_MIN = 0.6
const CARD_SCALE_MAX = 2.4
const viewMode = ref<'cards' | 'list'>('cards')
const cardScale = ref(1)
onMounted(() => {
  try {
    if (localStorage.getItem(VIEW_STORAGE_KEY) === 'list') viewMode.value = 'list'
    const stored = Number(localStorage.getItem(CARD_SCALE_STORAGE_KEY))
    if (stored >= CARD_SCALE_MIN && stored <= CARD_SCALE_MAX) cardScale.value = stored
  } catch {
    // Blocked storage only costs the remembered view.
  }
})
watch(viewMode, (mode) => {
  try { localStorage.setItem(VIEW_STORAGE_KEY, mode) } catch { /* see above */ }
})
watch(cardScale, (scale) => {
  try { localStorage.setItem(CARD_SCALE_STORAGE_KEY, String(scale)) } catch { /* see above */ }
})
provide('cardpool-card-scale', cardScale)

// List view: the last hovered card shows large beside the list.
const hoverKey = ref<string | null>(null)
function onHover(event: Event) {
  const key = (event.target as Element | null)?.closest?.('[data-card-key]')?.getAttribute('data-card-key')
  if (key) hoverKey.value = key
}
const entriesByKey = computed(() => new Map(allEntries.value.map((entry) => [entry.id, entry])))
provide('cardpool-list-preview', computed(() =>
  (hoverKey.value ? entriesByKey.value.get(hoverKey.value) : undefined) ?? visibleCards.value[0] ?? null))

// ── Tiles: the owners' colours and the "In deck" tag ─────────────────────────

/** An owner's copies, and where they are: "2× · in a deck". */
function ownerNote(owner: CardOwner) {
  return [
    `${owner.quantity}×`,
    owner.inDeck ? 'in a deck' : owner.reserved ? 'on a Maybeboard' : '',
    owner.irregular ? `${owner.irregular} pending` : '',
  ].filter(Boolean).join(' · ')
}

/** Everyone who owns the card, also players the filter leaves out. */
function ownerRows(key: string): CardOwnerRow[] {
  return (poolCards.value.get(key)?.owners ?? []).map((owner) => {
    const player = playerByKey.value.get(owner.key)
    return {
      key: owner.key,
      name: `${player?.shownName ?? owner.key}${player?.isSelf ? ' (you)' : ''}`,
      color: player?.color ?? DECK_COLOR_PALETTE[0]!,
      note: ownerNote(owner),
    }
  })
}

/**
 * One owner: the tile is edged in their colour. Several: the neutral edge, a
 * dot per owner tells whose it is. "In deck" when any owner's deck plays it.
 */
function decorateCard(entry: CardpoolEntry): CardTileDecor {
  const owners = shownPoolCards.value.get(entry.id)?.owners ?? []
  const dots = owners.map((owner) => {
    const player = playerByKey.value.get(owner.key)
    return { color: player?.color ?? DECK_COLOR_PALETTE[0]!, label: player?.shownName ?? owner.key }
  })
  const lines = [entry.name, ...owners.map((owner) =>
    `${playerByKey.value.get(owner.key)?.shownName ?? owner.key}: ${ownerNote(owner)}`)]
  const inDeckOwners = owners.filter((owner) => owner.inDeck).length
  const decor = withBannedMark(entry, withGameChangerMark(entry, {
    wanted: wantlist.has(entry.name),
    highlight: entry.inDeck ? 'in-deck' : 'owner',
    label: !entry.inDeck ? '' : owners.length > 1 ? `In deck · ${inDeckOwners}/${owners.length}` : 'In deck',
    title: lines.join('\n'),
    accentColor: owners.length === 1 ? dots[0]!.color : undefined,
    dots,
  }))
  return cardType.value === 'Commander' ? withDeckCards(decor, countOwnDeckCards.value([entry]), 'your') : decor
}

/** Whoever owns the commander: how many cards of your own cardpool could go into its deck. */
const countOwnDeckCards = computed(() => createDeckCardCounter(
  [...poolCards.value.values()].flatMap((card) => {
    const owners = card.owners.filter((owner) => owner.key === selfKey.value)
    return owners.length ? [poolEntry({ ...card, owners })] : []
  }),
))

const listGroups = computed(() => groupEntriesByType(visibleCards.value, decorateCard))

// ── Right-click: the owners and the wantlist ────────────────────────────────────────────────

const cardMenu = reactive({ key: null as string | null, x: 0, y: 0 })
const cardMenuEntry = computed(() => (cardMenu.key ? entriesByKey.value.get(cardMenu.key) ?? null : null))
const cardMenuOwners = computed(() => (cardMenu.key ? ownerRows(cardMenu.key) : []))

function cardKeyAt(event: Event) {
  return (event.target as Element | null)?.closest?.('[data-card-key]')?.getAttribute('data-card-key') ?? null
}

function onCardContextMenu(event: MouseEvent) {
  const key = cardKeyAt(event)
  if (!key) return
  event.preventDefault()
  ownerTap.key = null
  cardMenu.key = key
  cardMenu.x = event.clientX
  cardMenu.y = event.clientY
}

/** Players other than you who own the card. */
function otherOwners(key: string) {
  return (poolCards.value.get(key)?.owners ?? []).filter((owner) => owner.key !== selfKey.value)
}

const cardMenuItems = computed<CardMenuItem[]>(() => {
  const entry = cardMenuEntry.value
  if (!entry) return []
  const scryfall: CardMenuItem = { key: 'scryfall', label: 'View on Scryfall', icon: '↗', disabled: !entry.scryfallUri }
  if (isUntradableCard(entry.name)) {
    return [{ key: 'own', label: 'Not tradable', icon: '⇄', hint: 'This card stays with its player', disabled: true }, scryfall]
  }
  if (otherOwners(entry.id).length === 0) {
    return [{ key: 'own', label: 'Only in your cardpool', icon: '★', hint: 'Nobody else has it to trade', disabled: true }, scryfall]
  }
  const busy = wantlist.busy.value !== null
  return [
    wantlist.has(entry.name)
      ? { key: 'unwant', label: 'Remove from wantlist', icon: '☆', danger: true, disabled: busy }
      : { key: 'want', label: 'Add to wantlist', icon: '★', hint: 'Players who own it can offer it to you', disabled: busy },
    scryfall,
  ]
})

async function onCardMenuSelect(action: string) {
  const entry = cardMenuEntry.value
  cardMenu.key = null
  if (!entry) return
  if (action === 'scryfall' && entry.scryfallUri) {
    window.open(entry.scryfallUri, '_blank', 'noopener')
    return
  }
  if (action !== 'want' && action !== 'unwant') return
  try {
    if (action === 'want') {
      await wantlist.add(entry.name)
      showToast(`${entry.name} is on your wantlist now.`)
    } else {
      await wantlist.remove(entry.name)
      showToast(`${entry.name} is off your wantlist.`)
    }
  } catch (error: any) {
    showToast(error?.data?.statusMessage ?? 'Could not change your wantlist.')
  }
}

// ── Tap (touch screens): the owners, beside the finger ───────────────────────

const ownerTap = reactive({ key: null as string | null, x: 0, y: 0 })
const ownerTapEntry = computed(() => (ownerTap.key ? entriesByKey.value.get(ownerTap.key) ?? null : null))
const ownerTapOwners = computed(() => (ownerTap.key ? ownerRows(ownerTap.key) : []))

// Not every browser tells on the click itself whether it was a finger or a mouse.
let lastPointerType = ''
function onCardPointerDown(event: PointerEvent) {
  lastPointerType = event.pointerType
}

function onCardClick(event: MouseEvent) {
  const key = lastPointerType === 'touch' ? cardKeyAt(event) : null
  // A second tap on the same card closes it again.
  ownerTap.key = key === ownerTap.key ? null : key
  ownerTap.x = event.clientX
  ownerTap.y = event.clientY
}

const toast = ref('')
let toastTimer: ReturnType<typeof setTimeout> | undefined
function showToast(message: string) {
  toast.value = message
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => (toast.value = ''), 4000)
}
onBeforeUnmount(() => clearTimeout(toastTimer))
</script>

<style lang="scss" scoped>
$menu-bottom: 66px;
$sticky-top: calc(#{$menu-bottom} + #{$spacing-3});

.page--cardpool {
  max-width: 2080px;

  // Wider than other pages: keep clear of the players rail at the window's right edge
  // (PlayersWidget). Smaller screens have no rail and keep the page's own padding.
  @media (min-width: #{$breakpoint-lg + 1px}) {
    padding-inline: max(#{$spacing-8}, calc(var(--players-rail-width, 0px) + #{$spacing-3}));
  }
}

.pool {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 260px;
  align-items: start;
  gap: $spacing-6;

  &__main {
    display: flex;
    flex-direction: column;
    gap: $spacing-4;
    min-width: 0;
  }

  &__header {
    display: flex;
    justify-content: space-between;
    align-items: flex-end;
    flex-wrap: wrap;
    gap: $spacing-4;
    padding-bottom: $spacing-3;
    border-bottom: 1px solid $border-color;
  }

  &__eyebrow {
    @include ui-label(0.68rem);
    letter-spacing: 0.24em;
    color: $color-text-muted;
  }

  &__title {
    font-size: $font-size-2xl;
  }

  &__summary {
    display: flex;
    gap: 1px;
    background: $border-color;
  }

  &__summary-item {
    min-width: 5.5rem;
    padding: $spacing-2 $spacing-3;
    background: $color-bg-card;
    text-align: center;

    dt {
      @include ui-label(0.62rem);
      color: $color-text-muted;
    }

    dd {
      font-family: $font-family-ui;
      font-size: $font-size-lg;
      font-weight: $font-weight-semibold;
      color: $color-text;

      &.is-accent {
        color: $color-accent;
      }
    }
  }

  &__toolbar {
    position: sticky;
    top: $sticky-top;
    z-index: 6;
    // Folded, the filters leave only a button at the right: the cards beside it stay clickable.
    pointer-events: none;
  }

  &__note {
    font-size: $font-size-xs;
    color: $color-text-muted;

    &--error {
      color: $color-danger;
    }
  }

  &__empty {
    padding: $spacing-12 $spacing-6;
    background: $color-bg-card;
    color: $color-text-muted;
    font-size: $font-size-sm;
    text-align: center;
  }

  &__grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, calc(160px * var(--cardpool-card-scale, 1))), 1fr));
    gap: $spacing-3;
    list-style: none;
  }

  &__aside {
    position: sticky;
    top: $sticky-top;
    display: flex;
    flex-direction: column;
    gap: $spacing-2;
    max-height: calc(100vh - #{$menu-bottom} - #{$spacing-6});
    overflow-y: auto;
  }

  &__aside-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: $spacing-2;
  }

  &__aside-reset {
    padding: 0;
    border: 0;
    background: none;
    color: $color-accent;
    @include ui-label(0.6rem);
    cursor: pointer;

    &:hover {
      color: $color-accent-light;
    }
  }

  &__aside-title {
    @include ui-label(0.68rem);
    letter-spacing: 0.24em;
    color: $color-text-muted;
  }
}

.pool-players {
  display: flex;
  flex-direction: column;
  gap: 1px;
  list-style: none;
  background: $border-color;
}

.pool-player {
  position: relative;
  background: $color-bg-card;

  &__toggle {
    display: flex;
    align-items: center;
    gap: $spacing-3;
    width: 100%;
    padding: $spacing-2 $spacing-3 $spacing-2 0;
    border: 0;
    background: transparent;
    color: $color-text;
    font: inherit;
    text-align: left;
    cursor: pointer;
    transition: background $transition-fast, opacity $transition-fast;
  }

  &:hover &__toggle,
  &__toggle:focus-visible {
    background: color-mix(in srgb, var(--player-color) 12%, #{$color-bg-card});
  }

  // Players picked: the others fade, the picked ones are tinted in their colour.
  .pool-players--filtered &:not(.pool-player--selected) &__toggle {
    opacity: 0.45;
  }

  .pool-players--filtered &:not(.pool-player--selected):hover &__toggle {
    opacity: 0.8;
  }

  &--selected &__toggle {
    background: color-mix(in srgb, var(--player-color) 20%, #{$color-bg-card});
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--player-color) 60%, transparent);
  }

  &__swatch {
    align-self: stretch;
    flex-shrink: 0;
    width: 4px;
    background: var(--player-color);
  }

  &__text {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 0;
  }

  &__name {
    overflow: hidden;
    font-family: $font-family-ui;
    font-weight: $font-weight-semibold;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &__meta {
    overflow: hidden;
    color: $color-text-muted;
    font-size: $font-size-xs;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  // Room for the "Cardpool →" button in the bottom corner: the second line shortens instead of hiding under it.
  &:hover &__meta,
  &:focus-within &__meta {
    padding-right: 56px;
  }

  // Top right, so the "Cardpool →" button fits in the corner below it.
  &__check {
    display: grid;
    flex-shrink: 0;
    align-self: flex-start;
    place-items: center;
    width: 20px;
    height: 20px;
    border: 1px solid color-mix(in srgb, var(--player-color) 70%, transparent);
    border-radius: 50%;
    color: transparent;
    font-size: 0.7rem;
    transition: background $transition-fast, color $transition-fast;
  }

  &--selected &__check {
    background: var(--player-color);
    color: #0a0908;
  }

  // Into the player's own cardpool: shows while the row is hovered (or focused).
  &__link {
    position: absolute;
    right: 6px;
    bottom: 6px;
    padding: 2px 8px;
    border: 1px solid var(--player-color);
    background: #0a0908;
    color: var(--player-color);
    @include ui-label(0.6rem);
    letter-spacing: 0.12em;
    text-decoration: none;
    white-space: nowrap;
    opacity: 0;
    pointer-events: none;
    transform: translateX(4px);
    transition: opacity $transition-fast, transform $transition-fast, background $transition-fast;

    &:hover,
    &:focus-visible {
      background: color-mix(in srgb, var(--player-color) 18%, #0a0908);
    }
  }

  &:hover &__link,
  &:focus-within &__link {
    opacity: 1;
    pointer-events: auto;
    transform: none;
  }

  // No hover on touch screens: the way into the cardpool stays visible.
  @media (hover: none) {
    &__link {
      opacity: 1;
      pointer-events: auto;
      transform: none;
    }

    &__meta {
      padding-right: 56px;
    }
  }
}

.pool-card-size {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 31px;
  padding: 0 10px;
  border: 1px solid rgba($color-accent, 0.3);
  background: rgba(3, 3, 3, 0.85);
  color: $color-text-muted;
  cursor: pointer;

  &:hover,
  &:focus-within {
    color: $color-accent;
  }

  &__icon {
    flex-shrink: 0;
    width: 16px;
    height: 16px;

    &--small {
      width: 13px;
      height: 13px;
    }
  }

  &__range {
    width: 96px;
    height: 16px;
    margin: 0;
    background: transparent;
    cursor: pointer;
    appearance: none;

    &:focus {
      outline: none;
    }

    &:disabled {
      cursor: not-allowed;
      opacity: 0.5;
    }

    &::-webkit-slider-runnable-track {
      height: 2px;
      background: rgba($color-accent, 0.35);
    }

    &::-moz-range-track {
      height: 2px;
      background: rgba($color-accent, 0.35);
    }

    // A gilt diamond, like the legends of the filter bar.
    &::-webkit-slider-thumb {
      width: 10px;
      height: 10px;
      margin-top: -4px;
      border: 0;
      background: $color-accent;
      transform: rotate(45deg);
      appearance: none;
    }

    &::-moz-range-thumb {
      width: 10px;
      height: 10px;
      border: 0;
      border-radius: 0;
      background: $color-accent;
      transform: rotate(45deg);
    }

    &:focus-visible::-webkit-slider-thumb {
      box-shadow: 0 0 0 3px rgba($color-accent, 0.3);
    }

    &:focus-visible::-moz-range-thumb {
      box-shadow: 0 0 0 3px rgba($color-accent, 0.3);
    }
  }
}

.pool-view-toggle {
  display: inline-flex;
  border: 1px solid rgba($color-accent, 0.3);

  &__button {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 7px 12px;
    border: 0;
    background: rgba(3, 3, 3, 0.85);
    color: $color-text-muted;
    @include ui-label(0.62rem);
    letter-spacing: 0.14em;
    cursor: pointer;

    & + & {
      border-left: 1px solid rgba($color-accent, 0.3);
    }

    svg {
      width: 15px;
      height: 15px;
    }

    &:hover {
      color: $color-text;
    }

    &--active {
      background: rgba($color-accent, 0.16);
      color: $color-accent;
    }
  }
}

.pool-toast {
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

// Narrow screens: the players move above the cards, in a row that scrolls sideways.
@media (max-width: 960px) {
  .pool {
    grid-template-columns: minmax(0, 1fr);
  }

  .pool__aside {
    position: static;
    order: -1;
    max-height: none;
  }

  // The full filter bar is too tall to stay pinned on a phone; folded down to its button it is not.
  .pool__toolbar:not(:has(.filters--collapsed)) {
    position: static;
  }

  .pool-players {
    flex-direction: row;
    overflow-x: auto;
  }

  .pool-player {
    flex-shrink: 0;

    &__toggle {
      padding-right: $spacing-3;
    }

    &:hover .pool-player__meta,
    &:focus-within .pool-player__meta {
      padding-right: 0;
    }

    // The button sits below the chip's text here: no room to keep free.
    &__meta {
      padding-right: 0;
      white-space: nowrap;
    }

    // In the sideways row: below the name instead of over it.
    &__link {
      position: static;
      display: block;
      margin: 0 $spacing-2 $spacing-2;
      text-align: center;
      opacity: 1;
      pointer-events: auto;
      transform: none;
    }

    &:hover &__link,
    &:focus-within &__link {
      transform: none;
    }
  }
}
</style>
