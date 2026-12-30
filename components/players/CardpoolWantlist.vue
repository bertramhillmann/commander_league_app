<template>
  <!-- A player's wantlist. Your own: the cards you want and who has them.
       Someone else's: the cards on it you own, to offer them. -->
  <div class="wantlist" @mouseover="onHover" @focusin="onHover">
    <div v-if="!isOwner && tradeWith" class="wantlist-bar" role="status">
      <span class="wantlist-bar__sigil" aria-hidden="true">⇄</span>
      <p class="wantlist-bar__text">
        <span>Open trade with <strong>{{ shownPlayerName }}</strong></span>
        <span class="wantlist-bar__count">{{ offeredKeys.size }} of your {{ offeredKeys.size === 1 ? 'card' : 'cards' }} offered</span>
      </p>
      <button type="button" class="wantlist-bar__button" @click="openTrade(tradeWith.id)">Open trade →</button>
    </div>

    <!-- Someone else's wantlist: cards picked with a click, offered together. -->
    <div v-if="!isOwner && selection.size > 0" class="wantlist-bar wantlist-bar--select" role="status">
      <span class="wantlist-bar__badge">{{ selection.size }}</span>
      <p class="wantlist-bar__text">
        <strong>{{ selection.size === 1 ? 'card' : 'cards' }} picked</strong>
        <span>Click more cards to add them, or a picked card to drop it.</span>
      </p>
      <button type="button" class="wantlist-bar__quiet" :disabled="offering" @click="selection = new Set()">Clear</button>
      <button type="button" class="wantlist-bar__button" :disabled="offering" @click="offer([...selection])">
        {{ offering ? 'Offering…' : `Offer ${selection.size === 1 ? 'it' : `all ${selection.size}`} to ${shownPlayerName}` }}
      </button>
    </div>

    <p v-if="progress" class="wantlist__note" aria-live="polite">
      Loading card data… {{ progress.loaded }} / {{ progress.total }}
    </p>

    <div v-if="entries.length === 0" class="wantlist__empty">
      <svg viewBox="0 0 48 48" class="wantlist__empty-sigil" aria-hidden="true">
        <path d="M24 6 L29 18.5 L42.5 19.5 L32 28 L35.5 41 L24 33.8 L12.5 41 L16 28 L5.5 19.5 L19 18.5 Z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" />
      </svg>
      <p v-if="loading && !data">Opening the wantlist…</p>
      <p v-else-if="isOwner">
        Your wantlist is empty. Right-click a card in another player's cardpool, or on the
        <NuxtLink to="/cardpool">Cardpool</NuxtLink> page, and choose “Add to wantlist”,
        or write “@want: [Card]” in a chat.
      </p>
      <p v-else>None of the cards on {{ shownPlayerName }}'s wantlist are in your cardpool.</p>
    </div>
    <p v-else-if="visibleCards.length === 0" class="wantlist__empty">No cards match these filters.</p>

    <template v-else>
      <p class="wantlist__hint">
        <template v-if="isOwner">Right-click a card to ask a player who owns it for it, or to take it off your wantlist.</template>
        <template v-else>
          The cards {{ shownPlayerName }} wants that you own. Click cards to pick them, then offer them;
          they go into your open trade with {{ shownPlayerName }}, or start one.
          <button v-if="pickable.length > 1" type="button" class="wantlist__link" @click="selection = new Set(pickable)">Pick all {{ pickable.length }}</button>
        </template>
      </p>
      <PlayersCardpoolGrid
        v-if="viewMode === 'cards'"
        :cards="visibleCards"
        :decorate="decorate"
        class="wantlist__grid"
        :class="{ 'wantlist__grid--pickable': !isOwner }"
        @click="onPick"
        @contextmenu="onContextMenu"
      />
      <div
        v-else
        :class="{ 'wantlist__list--pickable': !isOwner }"
        @click="onPick"
        @contextmenu="onContextMenu"
      >
        <PlayersCardpoolListView :groups="listGroups" />
      </div>
    </template>

    <PlayersCardpoolContextMenu
      :open="menu.key !== null"
      :title="menuEntry?.name ?? ''"
      :items="menuItems"
      :x="menu.x"
      :y="menu.y"
      @select="onMenuSelect"
      @close="menu.key = null"
    />

    <Teleport to="body">
      <p v-if="toast" class="wantlist-toast" role="status">{{ toast }}</p>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import { playerColorMap } from '~/utils/playerColors'
import {
  cardNameKey,
  DECK_COLOR_PALETTE,
  filterCardpool,
  groupEntriesByType,
  sortCardpool,
  type CardMenuItem,
  type CardpoolColorFilter,
  type CardpoolEntry,
  type CardpoolRarity,
  type CardpoolSortKey,
  type CardpoolTypeFilter,
  type CardTileDecor,
  type TradeRecord,
} from '~/utils/cardpool'
import type { WantlistEntry, WantlistResponse } from '~/utils/wantlist'

const props = defineProps<{
  playerName: string
  data: WantlistResponse | null
  loading: boolean
  query: string
  colors: Set<CardpoolColorFilter>
  manaValues: Set<number>
  rarity: CardpoolRarity | 'all'
  cardType: CardpoolTypeFilter | 'all'
  sortKey: CardpoolSortKey
  viewMode: 'cards' | 'list'
}>()

const emit = defineEmits<{
  /** Cards left after the filters, and all cards: for the filter bar's "x / y". */
  counts: [match: number, total: number]
}>()

const { user } = useAuth()
const { displayName } = usePlayerNames()
const wantlist = useWantlist()
const { openTrades, refreshOpenCount } = useOpenTrades()
const { openTrade, lastChanged } = useTradeDialog()

const isOwner = computed(() => Boolean(props.data?.isOwner))
const shownPlayerName = computed(() => displayName(props.playerName))
const meKey = computed(() => normalizeDeckIdentityKey(user.value ?? ''))
const playerKey = computed(() => normalizeDeckIdentityKey(props.playerName))

// ── The cards ────────────────────────────────────────────────────────────────

const wanted = computed(() => props.data?.cards ?? [])
const byKey = computed(() => new Map(wanted.value.map((card) => [cardNameKey(card.name), card])))
const { progress, toEntry } = useCardpoolCardData(() => wanted.value)

function entryOf(card: WantlistEntry): CardpoolEntry {
  return toEntry({
    name: card.name,
    printing: card.printing,
    // Own wantlist: the copies other players have; someone else's: your copies.
    quantity: isOwner.value ? (card.owners ?? []).reduce((sum, owner) => sum + owner.quantity, 0) : card.quantity ?? 0,
    inDeck: isOwner.value ? undefined : card.inDeck,
    reserved: isOwner.value ? undefined : card.reserved,
  })
}

const entries = computed(() => wanted.value.map(entryOf))
const entriesByKey = computed(() => new Map(entries.value.map((entry) => [entry.id, entry])))

const colorByPlayer = computed(() => playerColorMap(props.data?.players ?? [], displayName))
const ownerColor = (name: string) => colorByPlayer.value.get(normalizeDeckIdentityKey(name)) ?? DECK_COLOR_PALETTE[0]!

// ── Trades: what you asked for, what you offered ─────────────────────────────

/** Own wantlist: cards coming to you in open trades, with whom. */
const incoming = computed(() => {
  const result = new Map<string, string[]>()
  for (const trade of openTrades.value) {
    const iAmRequester = normalizeDeckIdentityKey(trade.requester) === meKey.value
    if (!iAmRequester && normalizeDeckIdentityKey(trade.owner) !== meKey.value) continue
    const counterpart = iAmRequester ? trade.owner : trade.requester
    for (const card of iAmRequester ? trade.requestedCards : trade.offeredCards) {
      const key = cardNameKey(card.name)
      result.set(key, [...(result.get(key) ?? []), counterpart])
    }
  }
  return result
})

/** Someone else's wantlist: your open trade with them, and the cards you give in it. */
const tradeWith = computed<TradeRecord | null>(() => openTrades.value.find((trade) => {
  const sides = [trade.requester, trade.owner].map(normalizeDeckIdentityKey)
  return sides.includes(meKey.value) && sides.includes(playerKey.value)
}) ?? null)
const offeredKeys = computed(() => {
  const trade = tradeWith.value
  if (!trade) return new Set<string>()
  const mine = normalizeDeckIdentityKey(trade.requester) === meKey.value ? trade.offeredCards : trade.requestedCards
  return new Set(mine.map((card) => cardNameKey(card.name)))
})

// ── Filters ──────────────────────────────────────────────────────────────────

function searchTags(entry: CardpoolEntry): string[] {
  const card = byKey.value.get(entry.id)
  const tags: string[] = []
  if (isOwner.value) {
    for (const owner of card?.owners ?? []) tags.push(displayName(owner.playerName).toLowerCase(), owner.playerName.toLowerCase())
    if (card?.owners?.some((owner) => owner.inDeck)) tags.push('in deck', 'in decks')
    if (incoming.value.has(entry.id)) tags.push('requested', 'in trade')
  } else {
    if (entry.inDeck) tags.push('in deck', 'in decks')
    if (entry.reserved) tags.push('maybeboard', 'reserved')
    if (offeredKeys.value.has(entry.id)) tags.push('offered', 'in trade')
  }
  return tags
}

const filtered = computed(() => filterCardpool(entries.value, {
  query: props.query,
  colors: props.colors,
  rarity: props.rarity,
  manaValues: props.manaValues,
  cardType: props.cardType,
  tags: searchTags,
}))
const visibleCards = computed(() => sortCardpool(filtered.value, props.sortKey))
watch(() => [filtered.value.length, entries.value.length] as const, ([match, total]) => emit('counts', match, total), { immediate: true })

// ── Tiles ────────────────────────────────────────────────────────────────────

function decorate(entry: CardpoolEntry): CardTileDecor {
  return isOwner.value ? decorateWanted(entry) : decorateOffer(entry)
}

/** Own wantlist: who has the card, in their colours, like on the Cardpool page. */
function decorateWanted(entry: CardpoolEntry): CardTileDecor {
  const card = byKey.value.get(entry.id)
  const owners = card?.owners ?? []
  const dots = owners.map((owner) => ({ color: ownerColor(owner.playerName), label: displayName(owner.playerName) }))
  const askedFrom = incoming.value.get(entry.id)
  const lines = [entry.name, ...owners.map((owner) => {
    const note = owner.inDeck ? ' · in a deck' : owner.reserved ? ' · on a Maybeboard' : ''
    return `${displayName(owner.playerName)}: ${owner.quantity}×${note}`
  })]
  if (card?.quantity) lines.push(`You own ${card.quantity} by now`)
  if (askedFrom) lines.push(`In your open trade with ${askedFrom.map(displayName).join(', ')}`)
  lines.push('Right-click to ask for it, or to take it off your wantlist')
  const trade = askedFrom ? 'In trade' : undefined

  if (owners.length === 0) {
    return { highlight: 'faulty', label: 'Nobody has it', title: lines.join('\n'), dots, trade }
  }
  const inDeck = owners.filter((owner) => owner.inDeck).length
  return {
    highlight: inDeck ? 'in-deck' : 'owner',
    label: card?.quantity ? 'You own it' : !inDeck ? '' : owners.length > 1 ? `In deck · ${inDeck}/${owners.length}` : 'In deck',
    title: lines.join('\n'),
    accentColor: owners.length === 1 ? dots[0]!.color : undefined,
    dots,
    trade,
  }
}

/** Someone else's wantlist: your copies, picked to offer them. */
function decorateOffer(entry: CardpoolEntry): CardTileDecor {
  const offered = offeredKeys.value.has(entry.id)
  const lines = [entry.name, `You own ${entry.quantity}`]
  if (entry.inDeck) lines.push('In one of your decks: it leaves the deck when the trade completes')
  else if (entry.reserved) lines.push('On one of your Maybeboards')
  lines.push(offered ? `Offered in your open trade with ${shownPlayerName.value}` : 'Click to pick it for an offer')
  return {
    highlight: entry.inDeck ? 'in-deck' : entry.reserved ? 'reserved' : null,
    label: entry.inDeck ? 'In your deck' : entry.reserved ? 'Maybe' : '',
    title: lines.join('\n'),
    dots: [],
    trade: offered ? 'Offered' : undefined,
    selected: selection.value.has(entry.id),
  }
}

const listGroups = computed(() => groupEntriesByType(visibleCards.value, decorate))

// List view: the last hovered card shows large beside the list (this list's cards, not the cardpool's).
const hoverKey = ref<string | null>(null)
function onHover(event: Event) {
  const key = (event.target as Element | null)?.closest?.('[data-card-key]')?.getAttribute('data-card-key')
  if (key) hoverKey.value = key
}
provide('cardpool-list-preview', computed(() =>
  (hoverKey.value ? entriesByKey.value.get(hoverKey.value) : undefined) ?? visibleCards.value[0] ?? null))

// ── Picking and offering (someone else's wantlist) ───────────────────────────

const selection = ref(new Set<string>())
const offering = ref(false)
const pickable = computed(() => visibleCards.value.filter((entry) => !offeredKeys.value.has(entry.id)).map((entry) => entry.id))

watch(() => props.playerName, () => (selection.value = new Set()))
// Cards that left the list, or are offered by now, drop out of the selection.
watch([entriesByKey, offeredKeys], () => {
  const kept = [...selection.value].filter((key) => entriesByKey.value.has(key) && !offeredKeys.value.has(key))
  if (kept.length !== selection.value.size) selection.value = new Set(kept)
})

function onPick(event: MouseEvent) {
  if (isOwner.value) return
  const key = (event.target as Element | null)?.closest?.('[data-card-key]')?.getAttribute('data-card-key')
  const entry = key ? entriesByKey.value.get(key) : undefined
  if (!key || !entry) return
  const next = new Set(selection.value)
  if (next.delete(key)) {
    selection.value = next
    return
  }
  if (offeredKeys.value.has(key)) {
    showToast(`${entry.name} is already offered in your open trade with ${shownPlayerName.value}.`)
    return
  }
  next.add(key)
  selection.value = next
}

async function offer(keys: string[]) {
  const names = keys.map((key) => entriesByKey.value.get(key)?.name).filter((name): name is string => Boolean(name))
  if (names.length === 0 || offering.value) return
  offering.value = true
  try {
    const result = await $fetch<{ created: boolean, added: string[], skipped: string[], trade: TradeRecord }>('/api/trades/offer', {
      method: 'POST',
      body: { to: props.playerName, cardNames: names },
    })
    lastChanged.value = result.trade
    await refreshOpenCount()
    selection.value = new Set()
    const added = result.added.length
    const what = added === 1 ? result.added[0] : `${added} cards`
    const skipped = result.skipped.length ? ` ${result.skipped.length} could not be offered.` : ''
    showToast(!added
      ? `Already offered in your open trade with ${shownPlayerName.value}.${skipped}`
      : result.created
        ? `Offered ${what} to ${shownPlayerName.value} in a new trade.${skipped}`
        : `Offered ${what} to ${shownPlayerName.value} in your open trade with them.${skipped}`)
  } catch (error: any) {
    showToast(error?.data?.statusMessage ?? 'Could not offer these cards.')
  } finally {
    offering.value = false
  }
}

// ── Right-click ──────────────────────────────────────────────────────────────

const menu = reactive({ key: null as string | null, x: 0, y: 0 })
const menuEntry = computed(() => (menu.key ? entriesByKey.value.get(menu.key) ?? null : null))
const requesting = ref(false)

function onContextMenu(event: MouseEvent) {
  const key = (event.target as Element | null)?.closest?.('[data-card-key]')?.getAttribute('data-card-key')
  if (!key) return
  event.preventDefault()
  menu.key = key
  menu.x = event.clientX
  menu.y = event.clientY
}

const menuItems = computed<CardMenuItem[]>(() => {
  const entry = menuEntry.value
  if (!entry) return []
  const scryfall: CardMenuItem = { key: 'scryfall', label: 'View on Scryfall', icon: '↗', disabled: !entry.scryfallUri }
  if (!isOwner.value) {
    return [
      offeredKeys.value.has(entry.id)
        ? { key: 'offer', label: 'Offered', icon: '✓', hint: `In your open trade with ${shownPlayerName.value}`, done: true, disabled: true }
        : { key: 'offer', label: `Offer to ${shownPlayerName.value}`, icon: '⇄', hint: entry.inDeck ? 'In one of your decks; it would leave it' : undefined, disabled: offering.value },
      scryfall,
    ]
  }
  const askedFrom = new Set((incoming.value.get(entry.id) ?? []).map(normalizeDeckIdentityKey))
  const asks: CardMenuItem[] = (byKey.value.get(entry.id)?.owners ?? []).map((owner) => askedFrom.has(normalizeDeckIdentityKey(owner.playerName))
    ? { key: `ask:${owner.playerName}`, label: `In your trade with ${displayName(owner.playerName)}`, icon: '✓', done: true, disabled: true }
    : {
        key: `ask:${owner.playerName}`,
        label: `Ask ${displayName(owner.playerName)} for it`,
        icon: '⇄',
        hint: owner.inDeck ? 'In one of their decks; it would leave it' : `${owner.quantity}× in their cardpool`,
        disabled: requesting.value,
      })
  return [
    ...asks,
    { key: 'unwant', label: 'Remove from wantlist', icon: '☆', danger: true, disabled: wantlist.busy.value !== null },
    scryfall,
  ]
})

async function onMenuSelect(action: string) {
  const entry = menuEntry.value
  menu.key = null
  if (!entry) return
  if (action === 'scryfall' && entry.scryfallUri) {
    window.open(entry.scryfallUri, '_blank', 'noopener')
  } else if (action === 'offer') {
    await offer([entry.id])
  } else if (action === 'unwant') {
    try {
      await wantlist.remove(entry.name)
      showToast(`${entry.name} is off your wantlist.`)
    } catch (error: any) {
      showToast(error?.data?.statusMessage ?? 'Could not change your wantlist.')
    }
  } else if (action.startsWith('ask:')) {
    await ask(action.slice(4), entry)
  }
}

/** Own wantlist: asks a player who owns the card for it, like "Request for trade" in their cardpool. */
async function ask(owner: string, entry: CardpoolEntry) {
  requesting.value = true
  try {
    const result = await $fetch<{ alreadyRequested: boolean, trade: TradeRecord }>('/api/trades', {
      method: 'POST',
      body: { owner, cardName: entry.name },
    })
    lastChanged.value = result.trade
    await refreshOpenCount()
    showToast(result.alreadyRequested
      ? `${entry.name} is already in your open trade with ${displayName(owner)}.`
      : `Requested ${entry.name} from ${displayName(owner)}. It's in your open trade with them.`)
  } catch (error: any) {
    showToast(error?.data?.statusMessage ?? 'Could not request this card.')
  } finally {
    requesting.value = false
  }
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
.wantlist {
  display: flex;
  flex-direction: column;
  gap: $spacing-4;

  &__note,
  &__hint {
    color: $color-text-muted;
    font-size: $font-size-sm;
  }

  &__note {
    font-size: $font-size-xs;
  }

  &__link {
    margin-left: 4px;
    padding: 0;
    border: 0;
    background: none;
    color: $color-accent;
    font: inherit;
    text-decoration: underline;
    cursor: pointer;

    &:hover {
      color: $color-accent-light;
    }
  }

  &__empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: $spacing-2;
    padding: $spacing-12 $spacing-6;
    background:
      radial-gradient(60% 80% at 50% 0%, rgba($color-accent, 0.06), transparent 70%),
      $color-bg-card;
    color: $color-text-muted;
    font-size: $font-size-sm;
    text-align: center;

    p {
      max-width: 34rem;
    }

    a {
      color: $color-accent;
    }
  }

  &__empty-sigil {
    width: 56px;
    height: 56px;
    color: rgba($color-accent, 0.6);
  }

  &__grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, calc(160px * var(--cardpool-card-scale, 1))), 1fr));
    gap: $spacing-3;
    list-style: none;

    &--pickable :deep(.card-tile) {
      cursor: pointer;
    }
  }

  &__list--pickable :deep(.card-list__row) {
    cursor: pointer;
  }
}

.wantlist-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: $spacing-2 $spacing-4;
  padding: $spacing-3 $spacing-4;
  border: 1px solid rgba($color-accent, 0.45);
  border-left: 3px solid $color-accent;
  background: linear-gradient(90deg, rgba(#1c160e, 0.97), rgba(#0c0a08, 0.97));

  &__sigil {
    color: $color-accent;
    font-size: 1.2rem;
  }

  &__badge {
    display: grid;
    place-items: center;
    min-width: 28px;
    height: 28px;
    padding: 0 6px;
    border-radius: $border-radius-full;
    background: $color-accent;
    color: $color-text-inverse;
    font-family: $font-family-ui;
    font-weight: $font-weight-bold;
  }

  &__text {
    display: flex;
    flex: 1 1 240px;
    flex-direction: column;
    gap: 2px;
    color: $color-text-muted;
    font-size: $font-size-sm;

    strong {
      color: $color-text;
    }
  }

  &__count {
    @include ui-label(0.6rem);
    color: $color-accent;
  }

  &__button,
  &__quiet {
    padding: 8px 14px;
    border: 1px solid $color-accent;
    background: $color-accent;
    color: $color-text-inverse;
    @include ui-label(0.64rem);
    cursor: pointer;

    &:hover:not(:disabled) {
      background: $color-accent-light;
    }

    &:disabled {
      cursor: progress;
      opacity: 0.7;
    }
  }

  &__quiet {
    border-color: $border-color-strong;
    background: transparent;
    color: $color-text-muted;

    &:hover:not(:disabled) {
      background: rgba($color-accent, 0.1);
      color: $color-text;
    }
  }
}

.wantlist-toast {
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
