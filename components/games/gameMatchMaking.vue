<script setup lang="ts">
import { buildFairMatchmakingResult, buildMatchmakingPlayerOptions } from '~/utils/gameMatchMaking'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import { formatPlayerName } from '~/utils/playerNames'
import type { PodPick } from '~/utils/play'

const { displayName } = usePlayerNames()

const props = withDefaults(defineProps<{
  allowCreate?: boolean
  showHeader?: boolean
}>(), {
  allowCreate: false,
  showHeader: true,
})

const { games, gameRecords, players, loading, error } = useLeagueState()
const { preloadCommanderImages, getCachedCommanderImage } = useImageCache()
const { data: retiredCommanderEntries } = await useFetch<Array<{ playerName: string; commanderName: string }>>('/api/retired-commanders')
const { data: playDecks, error: deckError, refresh: refreshPlayDecks } = await useFetch<PodPick[]>('/api/play-decks')
const { user, isAdmin } = useAuth()
const {
  you, active, pod, table, tables: liveTables, error: readyError, notice: readyNotice, locallyReady, connected, canLaunch, isHost,
  invite, uninvite, pick, toggleReady, act, deleteTable,
} = useReadyPod()

const portraitModules = import.meta.glob('../../assets/img/*.png', { eager: true, import: 'default' }) as Record<string, string>
const portraits = Object.fromEntries(
  Object.entries(portraitModules).map(([path, url]) => [path.split('/').pop()?.replace(/\.png$/i, '').toLowerCase() ?? '', url]),
)
const getPortrait = (name: string) => portraits[name.toLowerCase()] ?? null
const initials = (name: string) => displayName(name).slice(0, 2).toUpperCase()
// Partners are joined with " / "; the first one stands for the seat.
const leadCommander = (commander: string) => commander.split(' / ')[0] ?? ''

function deleteGame(game: { id: string, players: Array<{ name: string }> }) {
  const names = game.players.map(player => displayName(player.name)).join(', ')
  if (!window.confirm(`Delete the running game of ${names}? No result is recorded and the table closes for everyone.`)) return
  deleteTable(game.id)
}
// Your own games first, so rejoining after a dropped connection is one click.
const runningGames = computed(() => liveTables.value
  .map(game => ({
    ...game,
    seat: game.players.find(player => player.key === you.value),
    online: game.players.filter(player => player.online).length,
  }))
  .sort((a, b) => Number(Boolean(b.seat)) - Number(Boolean(a.seat))))
const deckNames = computed(() => {
  const names: Record<string, string[]> = Object.create(null)
  for (const deck of playDecks.value ?? []) (names[deck.name] ??= []).push(deck.commander)
  return names
})

const deckOptions = computed(() =>
  buildMatchmakingPlayerOptions(games.value, gameRecords.value, players.value, retiredCommandersByPlayer.value, deckNames.value),
)
const playerOptions = computed(() => {
  const options = new Map(deckOptions.value.map(option => [normalizeDeckIdentityKey(option.name), option]))
  const names = [...Object.values(players.value).map(player => player.name), ...active.value.map(player => player.name)]
  if (user.value) names.push(user.value)
  for (const name of names) {
    const key = normalizeDeckIdentityKey(name)
    if (!options.has(key)) options.set(key, { name, gamesPlayed: 0, overallMMR: 0, commanderCount: 0 })
  }
  return [...options.values()]
})
const activeKeys = computed(() => new Set(active.value.map(player => player.key)))
const deckReadyKeys = computed(() => new Set(deckOptions.value.map(option => normalizeDeckIdentityKey(option.name))))
const missingDecks = computed(() => selectedPlayers.value.filter(name => !deckReadyKeys.value.has(normalizeDeckIdentityKey(name))))
const needsOwnDeck = computed(() => Boolean(you.value && !deckReadyKeys.value.has(you.value)))
const ownCardpool = computed(() => `/players/${encodeURIComponent(formatPlayerName(user.value ?? ''))}?tab=cardpool`)

watch(activeKeys, (current, previous) => {
  if ([...current].some(key => !previous.has(key))) void refreshPlayDecks({ dedupe: 'defer' })
})
const retiredCommandersByPlayer = computed(() => {
  const retired: Record<string, Set<string>> = {}
  for (const entry of retiredCommanderEntries.value ?? []) {
    ;(retired[entry.playerName] ??= new Set()).add(entry.commanderName)
  }
  return retired
})

const selectedPlayers = ref<string[]>([])
const selectedCommanderByPlayer = ref<Record<string, string>>({})
const showStatsByPlayer = ref<Record<string, boolean>>({})
const placementByPlayer = ref<Record<string, number>>({})

let selectedDefaults = false
watch(
  playerOptions,
  (options) => {
    const available = new Map(options.map(option => [normalizeDeckIdentityKey(option.name), option.name]))
    const nextSelection = selectedPlayers.value.flatMap(name => {
      const currentName = available.get(normalizeDeckIdentityKey(name))
      return currentName ? [currentName] : []
    })
    if (!selectedDefaults && options.length) {
      selectedDefaults = true
      const self = options.find(option => normalizeDeckIdentityKey(option.name) === you.value)
      selectedPlayers.value = self ? [self.name] : []
    } else {
      selectedPlayers.value = nextSelection
    }
    // You are always in the pod you build.
    const self = options.find(option => normalizeDeckIdentityKey(option.name) === you.value)
    if (self && !selectedPlayers.value.includes(self.name)) selectedPlayers.value = [self.name, ...selectedPlayers.value]

  },
  { immediate: true },
)

const matchmaking = computed(() => missingDecks.value.length ? null :
  buildFairMatchmakingResult(
    selectedPlayers.value,
    selectedCommanderByPlayer.value,
    games.value,
    gameRecords.value,
    placementByPlayer.value,
    retiredCommandersByPlayer.value,
    deckNames.value,
  ),
)

watch(
  matchmaking,
  (result) => {
    if (!result) return

    const nextSelections = { ...selectedCommanderByPlayer.value }
    const nextPlacements = { ...placementByPlayer.value }
    let changed = false

    result.suggestions.forEach((suggestion, index) => {
      if (!nextSelections[suggestion.playerName]) {
        nextSelections[suggestion.playerName] = suggestion.selectedCommander
        changed = true
      }
      if (!Number.isFinite(nextPlacements[suggestion.playerName])) {
        nextPlacements[suggestion.playerName] = index + 1
        changed = true
      }
    })

    const allowedPlayers = new Set(result.selectedPlayers)
    for (const playerName of Object.keys(nextSelections)) {
      if (!allowedPlayers.has(playerName)) {
        delete nextSelections[playerName]
        changed = true
      }
    }
    for (const playerName of Object.keys(nextPlacements)) {
      if (!allowedPlayers.has(playerName)) {
        delete nextPlacements[playerName]
        changed = true
      }
    }

    if (changed) {
      selectedCommanderByPlayer.value = nextSelections
      placementByPlayer.value = nextPlacements
    }
  },
  { immediate: true },
)

const canAddMorePlayers = computed(() => selectedPlayers.value.length < 5)
const isMine = (playerName: string) => normalizeDeckIdentityKey(playerName) === you.value
const ownCommander = computed(() => {
  const self = selectedPlayers.value.find(isMine)
  return self ? selectedCommanderByPlayer.value[self] ?? '' : ''
})

// Players picked but not invited yet: nothing is sent until Send invitations is clicked.
const pendingInvites = computed(() => selectedPlayers.value.filter(name => !isMine(name) && !podMember(name)))

// Selecting a player only marks them; deselecting someone already invited withdraws the invitation.
function togglePlayer(playerName: string) {
  if ((pod.value && !isHost.value) || isMine(playerName)) return
  if (isSelected(playerName)) {
    selectedPlayers.value = selectedPlayers.value.filter((name) => name !== playerName)
    const nextSelections = { ...selectedCommanderByPlayer.value }
    delete nextSelections[playerName]
    selectedCommanderByPlayer.value = nextSelections
    if (podMember(playerName)) uninvite(playerName)
    return
  }

  if (!canAddMorePlayers.value || !connected.value || !isPresent(playerName)) return
  selectedPlayers.value = [...selectedPlayers.value, playerName]
}

function sendInvitations() {
  const names = pendingInvites.value.filter(isPresent)
  if (!names.length || !connected.value) return
  invite(names, ownCommander.value)
}

function isSelected(playerName: string) {
  return selectedPlayers.value.includes(playerName)
}

function isDisabled(playerName: string) {
  if (pod.value && !isHost.value) return true
  return !isSelected(playerName) && (!canAddMorePlayers.value || !connected.value || !isPresent(playerName))
}

function podMember(playerName: string) {
  const key = normalizeDeckIdentityKey(playerName)
  return pod.value?.members.find(member => member.key === key)
}

function memberStatus(playerName: string) {
  const member = podMember(playerName)
  if (!member) return ''
  if (isReady(playerName)) return 'Ready'
  return member.accepted ? 'Choosing' : 'Invited'
}

// Keep the cards in step with the pod: players who declined drop out, and each
// invitee's own commander choice replaces the suggestion.
watch(pod, (current, previous) => {
  if (!current) {
    if (previous && previous.host === you.value) selectedPlayers.value = selectedPlayers.value.filter(isMine)
    return
  }
  if (current.host !== you.value) return
  // Players who left or declined drop out; picks you have not sent yet stay selected.
  const keys = new Set(current.members.map(member => member.key))
  const previousKeys = new Set(previous?.members.map(member => member.key) ?? [])
  const kept = selectedPlayers.value.filter((name) => {
    const key = normalizeDeckIdentityKey(name)
    return keys.has(key) || (!previousKeys.has(key) && !isMine(name))
  })
  if (kept.length !== selectedPlayers.value.length) selectedPlayers.value = kept
  const chosen = { ...selectedCommanderByPlayer.value }
  let changed = false
  for (const member of current.members) {
    const name = kept.find(entry => normalizeDeckIdentityKey(entry) === member.key)
    if (name && member.commander && chosen[name] !== member.commander && !isMine(name)) {
      chosen[name] = member.commander
      changed = true
    }
  }
  if (changed) selectedCommanderByPlayer.value = chosen
})

function selectCommander(playerName: string, commanderName: string) {
  // Invited players choose their own commander in their waiting window.
  if (!isMine(playerName) && pod.value) return
  selectedCommanderByPlayer.value = {
    ...selectedCommanderByPlayer.value,
    [playerName]: commanderName,
  }
  if (isMine(playerName) && pod.value) pick(commanderName)
}

function cycleCommander(playerName: string, commanders: Array<{ commander: string }>, direction: -1 | 1) {
  if (commanders.length < 2) return
  const currentCommander = selectedCommanderByPlayer.value[playerName] ?? commanders[0].commander
  const currentIndex = Math.max(0, commanders.findIndex((entry) => entry.commander === currentCommander))
  const nextIndex = (currentIndex + direction + commanders.length) % commanders.length
  selectCommander(playerName, commanders[nextIndex].commander)
}

function adjacentCommander(
  selectedCommander: string,
  commanders: Array<{ commander: string }>,
  direction: -1 | 1,
) {
  if (commanders.length < 2) return ''
  const currentIndex = Math.max(0, commanders.findIndex((entry) => entry.commander === selectedCommander))
  return commanders[(currentIndex + direction + commanders.length) % commanders.length].commander
}

function toggleStats(playerName: string) {
  showStatsByPlayer.value = {
    ...showStatsByPlayer.value,
    [playerName]: !showStatsByPlayer.value[playerName],
  }
}

function fmt(value: number) {
  return value % 1 === 0 ? String(value) : value.toFixed(2).replace(/\.?0+$/, '')
}

function pct(value: number) {
  return Math.round(value * 100)
}

function fmtAdj(value: number) {
  return `${value > 0 ? '+' : ''}${fmt(value)}`
}


function isPresent(name: string) {
  return activeKeys.value.has(normalizeDeckIdentityKey(name))
}

function playerStatus(name: string): { label: string, kind: 'self' | 'member' | 'online' | 'offline' } | null {
  if (isMine(name)) return { label: 'You', kind: 'self' }
  if (!props.allowCreate) return null
  const status = memberStatus(name)
  if (status) return { label: status, kind: 'member' }
  return isPresent(name) ? { label: 'Online', kind: 'online' } : { label: 'Offline', kind: 'offline' }
}

watch(
  () => liveTables.value.flatMap(game => game.players.map(player => leadCommander(player.commander))),
  (commanders) => {
    const names = [...new Set(commanders.filter(Boolean))]
    if (names.length) void preloadCommanderImages(names, ['art_crop'])
  },
  { immediate: true },
)

function isReady(name: string) {
  return pod.value?.ready.includes(normalizeDeckIdentityKey(name))
}

const artUrls = ref(new Map<string, string>())

watch(
  () => matchmaking.value?.suggestions.flatMap((suggestion) =>
    suggestion.availableCommanders.map((entry) => entry.commander),
  ) ?? [],
  async (commanders) => {
    const names = [...new Set(commanders.filter(Boolean))]
    if (!names.length) return
    await preloadCommanderImages(names, ['art_crop'])
    const next = new Map<string, string>()
    for (const name of names) {
      const url = getCachedCommanderImage(name, 'art_crop')
      if (url) next.set(name, url)
    }
    artUrls.value = next
  },
  { immediate: true },
)
</script>

<template>
  <div class="mm">
    <div v-if="showHeader" class="mm__head">
      <div class="mm__title-block">
        <h2 class="mm__title">Play</h2>
      </div>
      <span class="mm__counter">{{ selectedPlayers.length }}<span class="mm__counter-max">/5</span></span>
    </div>
    <header v-else class="mm__section-head mm__counter-row">
      <h2 class="mm__section-title">Choose your pod</h2>
      <span class="mm__counter" :aria-label="`${pod?.members.length ?? selectedPlayers.length} of 5 players`">
        {{ pod?.members.length ?? selectedPlayers.length }}<span class="mm__counter-max">/5</span>
      </span>
    </header>

    <div v-if="allowCreate && (pod || table || readyError || readyNotice)" class="mm__create">
      <template v-if="pod">
        <h2>{{ isHost ? 'Your pod' : 'Pod invitation' }}</h2>
        <ul class="mm__placement-grid">
          <li v-for="member in pod.members" :key="member.key" class="mm__placement-row">
            <span class="mm__placement-player">{{ displayName(member.name) }}</span>
            <span class="mm__placement-commander">{{ member.commander || (member.accepted ? 'Choosing a commander…' : 'Invitation sent') }}</span>
            <span class="mm__presence" :class="{ 'mm__presence--active': pod.ready.includes(member.key) }">
              {{ pod.ready.includes(member.key) ? 'Ready' : member.accepted ? 'Accepted' : 'Invited' }}
            </span>
          </li>
        </ul>
        <div class="mm__create-actions">
          <button type="button" class="mm__create-btn" :disabled="!connected || pod.starting" @click="toggleReady(ownCommander)">
            {{ locallyReady ? 'Unready' : isHost || pod.members.find(member => member.key === you)?.accepted ? 'Ready' : 'Accept and ready' }}
          </button>
          <button type="button" class="mm__create-btn" :disabled="!canLaunch" @click="act('launch')">
            {{ pod.starting ? 'Loading decks…' : 'Create Game' }}
          </button>
          <button type="button" class="mm__ghost-btn" @click="act('leave')">{{ isHost ? 'Cancel pod' : 'Leave pod' }}</button>
        </div>
        <p class="mm__create-msg">Ready opens a waiting window, where you can still change your commander.</p>
      </template>
      <p v-if="readyNotice" class="mm__create-msg" role="status">{{ readyNotice }}</p>
      <p v-if="readyError" class="mm__create-msg mm__create-msg--error" role="alert">{{ readyError }}</p>
      <a v-if="table" :href="`/play/table/${table}`" target="_blank" rel="noopener" class="mm__table-link">Open your latest table ↗</a>
    </div>

    <section v-if="runningGames.length" class="mm__live" aria-label="Running games">
      <header class="mm__section-head">
        <h2 class="mm__section-title">Running games <span class="mm__section-count">{{ runningGames.length }}</span></h2>
      </header>
      <ul class="mm__live-list">
        <li
          v-for="game in runningGames" :key="game.id"
          class="mm__live-game"
          :class="{ 'mm__live-game--mine': game.seat, 'mm__live-game--paused': game.paused }"
        >
          <div class="mm__live-art" aria-hidden="true">
            <span
              v-for="player in game.players" :key="player.key"
              class="mm__live-art-slice" :class="{ 'mm__live-art-slice--out': player.conceded }"
            >
              <img
                v-if="getCachedCommanderImage(leadCommander(player.commander), 'art_crop')"
                :src="getCachedCommanderImage(leadCommander(player.commander), 'art_crop')!"
                alt="" loading="lazy" decoding="async"
              />
            </span>
          </div>

          <div class="mm__live-top">
            <span class="mm__live-badge" :class="{ 'mm__live-badge--paused': game.paused }">
              <i aria-hidden="true" />{{ game.paused ? 'Saved' : 'Live' }}
            </span>
            <span v-if="game.seat" class="mm__live-badge mm__live-badge--seat">Your seat</span>
            <button
              v-if="isAdmin"
              type="button"
              class="mm__live-delete"
              :disabled="!connected"
              title="Delete this game (admin)"
              :aria-label="`Delete the game of ${game.players.map(player => displayName(player.name)).join(', ')}`"
              @click="deleteGame(game)"
            >
              <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square">
                <path d="M2.5 4h11M6 4V2.5h4V4M4 4l.7 9.5h6.6L12 4M6.6 6.5v4.5M9.4 6.5v4.5" />
              </svg>
            </button>
          </div>

          <div class="mm__live-body">
            <p class="mm__live-turn">
              <span class="mm__live-turn-num">Turn {{ game.turnNumber }}</span>
              <span><strong>{{ game.turn }}</strong> to play</span>
            </p>

            <ul class="mm__live-seats">
              <li
                v-for="player in game.players" :key="player.key"
                class="mm__live-seat"
                :class="{
                  'mm__live-seat--out': player.conceded,
                  'mm__live-seat--away': !player.online && !player.conceded,
                  'mm__live-seat--turn': player.name === game.turn,
                }"
              >
                <PlayersPlayerPortrait :name="player.name" :src="getPortrait(player.name)" :size="34" alt="" class="mm__live-avatar" />
                <span class="mm__live-seat-text">
                  <strong>{{ displayName(player.name) }}</strong>
                  <span>{{ player.conceded ? 'Conceded' : player.commander }}</span>
                </span>
                <i
                  v-if="!game.paused && !player.conceded"
                  class="mm__live-dot"
                  :title="player.online ? 'At the table' : 'Away'"
                  aria-hidden="true"
                />
              </li>
            </ul>

            <footer class="mm__live-foot">
              <span class="mm__live-info">
                <template v-if="game.paused">Saved checkpoint</template>
                <template v-else>{{ game.online }}/{{ game.players.length }} at the table<template v-if="game.spectators"> · {{ game.spectators }} watching</template></template>
              </span>
              <a
                :href="`/play/table/${game.id}`" target="_blank" rel="noopener"
                class="mm__live-btn" :class="{ 'mm__live-btn--primary': game.seat && !game.seat.conceded }"
              >{{ game.paused ? 'Resume' : !game.seat ? 'Watch' : !game.seat.online ? 'Rejoin' : 'Open table' }} ↗</a>
            </footer>
          </div>
        </li>
      </ul>
    </section>

    <template v-if="!pod || isHost">
    <div v-if="playerOptions.length === 0" class="mm__notice">{{ loading ? 'Loading players…' : 'No players are available.' }}</div>

    <template v-else>
      <p v-if="error" class="mm__notice">League ratings are unavailable. You can still start a table with your cardpool decks.</p>
      <p v-if="deckError" class="mm__notice mm__notice--err" role="alert">Could not load cardpool decks.</p>
      <div class="mm__picker" role="group" aria-label="Players">
        <button
          v-for="opt in playerOptions"
          :key="opt.name"
          type="button"
          class="mm__pcard"
          :class="{
            'mm__pcard--on': isSelected(opt.name),
            'mm__pcard--self': isMine(opt.name),
            'mm__pcard--off': isDisabled(opt.name) && !isMine(opt.name),
          }"
          :disabled="isDisabled(opt.name) || isMine(opt.name)"
          :aria-pressed="isSelected(opt.name)"
          :title="isMine(opt.name) ? 'You are always in your own pod' : podMember(opt.name) ? 'Click to withdraw the invitation' : isSelected(opt.name) ? 'Click to deselect' : isPresent(opt.name) ? 'Click to select, then send the invitations' : `${displayName(opt.name)} is offline`"
          @click="togglePlayer(opt.name)"
        >
          <span class="mm__pcard-portrait">
            <img v-if="getPortrait(opt.name)" :src="getPortrait(opt.name)!" alt="" class="mm__pcard-img" />
            <span v-else class="mm__pcard-fallback">{{ initials(opt.name) }}</span>
          </span>
          <span v-if="isSelected(opt.name)" class="mm__pcard-seal" aria-hidden="true">✓</span>
          <span class="mm__pcard-body">
            <span class="mm__pcard-name">{{ displayName(opt.name) }}</span>
            <span v-if="playerStatus(opt.name)" class="mm__pcard-status" :class="`mm__pcard-status--${playerStatus(opt.name)!.kind}`">
              <i aria-hidden="true" />{{ playerStatus(opt.name)!.label }}
            </span>
            <span v-if="opt.commanderCount" class="mm__pcard-mmr">
              <IconsMmrIcon :size="14" />{{ Math.round(opt.overallMMR) }}
            </span>
            <span v-else-if="!deckError" class="mm__pcard-mmr mm__pcard-mmr--none">Needs a deck</span>
          </span>
        </button>
      </div>

      <div v-if="allowCreate && (selectedPlayers.length || deckError)" class="mm__create">
        <p class="mm__create-msg" aria-live="polite">
          {{ !connected ? 'Connecting to Play…'
            : pendingInvites.length ? `${pendingInvites.join(', ')} selected. Send the invitations when your pod is complete.`
            : selectedPlayers.length < 2 ? 'Select online players, then send the invitations. Each one accepts and picks their own commander.'
            : 'Invitations sent. Ready up once everyone has accepted.' }}
        </p>
        <button
          v-if="pendingInvites.length" type="button" class="mm__create-btn mm__invite-btn"
          :disabled="!connected || Boolean(pod?.starting)" @click="sendInvitations"
        >
          Send {{ pendingInvites.length === 1 ? 'invitation' : `${pendingInvites.length} invitations` }}
        </button>
        <template v-if="missingDecks.length && !deckError">
          <p class="mm__create-msg">
            <strong>{{ missingDecks.join(', ') }}</strong>
            {{ missingDecks.length === 1 ? 'needs' : 'need' }} a saved Cardpool deck with a commander and main-deck cards.
          </p>
          <NuxtLink v-if="needsOwnDeck" :to="ownCardpool" class="mm__table-link">Open your Cardpool</NuxtLink>
        </template>
        <button v-if="missingDecks.length || deckError" type="button" class="mm__refresh-decks" @click="refreshPlayDecks()">Refresh decks</button>
      </div>

      <div v-if="matchmaking" class="mm__layout">
        <aside class="mm__bar" aria-label="Pod overview">
          <div class="mm__bar-stat">
            <span class="mm__bar-val">{{ fmt(matchmaking.averageMMR) }}</span>
            <span class="mm__bar-key">Pod avg MMR</span>
          </div>
          <div class="mm__bar-divider" />
          <div class="mm__bar-stat">
            <span class="mm__bar-val">{{ fmt(matchmaking.fairnessSpreadBefore) }}</span>
            <span class="mm__bar-key">Player spread</span>
          </div>
          <div class="mm__bar-divider" />
          <div class="mm__bar-stat">
            <span
              class="mm__bar-val mm__bar-val--after"
              :class="matchmaking.fairnessSpreadAfter < matchmaking.fairnessSpreadBefore ? 'mm__bar-val--good' : 'mm__bar-val--bad'"
            >{{ fmt(matchmaking.fairnessSpreadAfter) }}</span>
            <span class="mm__bar-key">Commander spread</span>
          </div>
        </aside>

        <div class="mm__main">
          <div class="mm__cards">
        <article
          v-for="suggestion in matchmaking.suggestions"
          :key="suggestion.playerName"
          class="mm__card"
          :data-tooltip="suggestion.explanation"
        >
          <div class="mm__art">
            <img
              loading="lazy"
              decoding="async"
              v-if="artUrls.get(adjacentCommander(suggestion.selectedCommander, suggestion.availableCommanders, -1))"
              :src="artUrls.get(adjacentCommander(suggestion.selectedCommander, suggestion.availableCommanders, -1))"
              :alt="`Previous commander: ${adjacentCommander(suggestion.selectedCommander, suggestion.availableCommanders, -1)}`"
              class="mm__art-preview mm__art-preview--previous"
            />
            <img
              loading="lazy"
              decoding="async"
              v-if="artUrls.get(adjacentCommander(suggestion.selectedCommander, suggestion.availableCommanders, 1))"
              :src="artUrls.get(adjacentCommander(suggestion.selectedCommander, suggestion.availableCommanders, 1))"
              :alt="`Next commander: ${adjacentCommander(suggestion.selectedCommander, suggestion.availableCommanders, 1)}`"
              class="mm__art-preview mm__art-preview--next"
            />
            <img
              loading="lazy"
              decoding="async"
              v-if="artUrls.get(suggestion.selectedCommander)"
              :src="artUrls.get(suggestion.selectedCommander)"
              :alt="suggestion.selectedCommander"
              class="mm__art-img mm__art-img--current"
            />
            <div v-else class="mm__art-placeholder mm__art-img--current" />
            <div class="mm__art-scrim" />
            <button
              type="button"
              class="mm__art-cycle mm__art-cycle--previous"
              :disabled="suggestion.availableCommanders.length < 2 || (Boolean(pod) && !isMine(suggestion.playerName))"
              aria-label="Show previous commander"
              @click.stop="cycleCommander(suggestion.playerName, suggestion.availableCommanders, -1)"
            >‹</button>
            <button
              type="button"
              class="mm__art-cycle mm__art-cycle--next"
              :disabled="suggestion.availableCommanders.length < 2 || (Boolean(pod) && !isMine(suggestion.playerName))"
              aria-label="Show next commander"
              @click.stop="cycleCommander(suggestion.playerName, suggestion.availableCommanders, 1)"
            >›</button>
          </div>

            <div class="mm__content">
              <div class="mm__content-top">
                <div class="mm__player-block">
                  <div class="mm__player-row">
                    <div class="mm__player">{{ displayName(suggestion.playerName) }}</div>
                    <span v-if="!isMine(suggestion.playerName) && memberStatus(suggestion.playerName)" class="mm__member-status">
                      {{ memberStatus(suggestion.playerName) }}
                    </span>
                  </div>
                  <p v-if="!isMine(suggestion.playerName) && podMember(suggestion.playerName) && !podMember(suggestion.playerName)?.commander" class="mm__member-note">
                    Suggested pick · {{ displayName(suggestion.playerName) }} chooses their own commander
                  </p>
              </div>

              <div
                class="mm__adj"
                :class="suggestion.adjustment <= 0 ? 'mm__adj--down' : 'mm__adj--up'"
              >
                {{ fmtAdj(suggestion.adjustment) }}
              </div>
            </div>

            <div class="mm__commander-row">
              <label class="mm__commander-select">
                <select
                  :value="suggestion.selectedCommander"
                  :disabled="Boolean(pod) && !isMine(suggestion.playerName)"
                  @change="selectCommander(suggestion.playerName, ($event.target as HTMLSelectElement).value)"
                >
                  <option
                    v-for="commander in suggestion.availableCommanders"
                    :key="commander.commander"
                    :value="commander.commander"
                  >{{ commander.commander }}</option>
                </select>
                <span class="mm__commander-select-arrow" aria-hidden="true">▾</span>
              </label>
              <span class="mm__tier" :class="`tier-text--${suggestion.tier}`">
                <IconsTierIcon :tier="suggestion.tier" :size="12" />
                {{ suggestion.tierLabel }}
              </span>
              <span class="mm__mmr">{{ fmt(suggestion.selectedMMR) }} MMR</span>
              <button
                type="button"
                class="mm__stats-toggle"
                :class="{ 'mm__stats-toggle--active': showStatsByPlayer[suggestion.playerName] }"
                :aria-expanded="Boolean(showStatsByPlayer[suggestion.playerName])"
                aria-label="Toggle commander details"
                @click="toggleStats(suggestion.playerName)"
              >⚙</button>
            </div>

            <div v-if="suggestion.isOverride" class="mm__recommended">
              Recommended: {{ suggestion.recommendedCommander }}
            </div>

            <div v-if="showStatsByPlayer[suggestion.playerName]" class="mm__stats">
              <div class="mm__stat">
                <span class="mm__stat-v">{{ fmt(suggestion.overallMMR) }}</span>
                <span class="mm__stat-k">Player MMR</span>
              </div>
              <div class="mm__stat">
                <span class="mm__stat-v">{{ fmt(suggestion.targetMMR) }}</span>
                <span class="mm__stat-k">Target MMR</span>
              </div>
              <div class="mm__stat">
                <span class="mm__stat-v">{{ suggestion.commanderPlays }}</span>
                <span class="mm__stat-k">Plays</span>
              </div>
              <div class="mm__stat">
                <span class="mm__stat-v">{{ pct(suggestion.commanderWinRate) }}%</span>
                <span class="mm__stat-k">Win rate</span>
              </div>
            </div>

            <div v-if="showStatsByPlayer[suggestion.playerName]" class="mm__stats">
              <div class="mm__stat">
                <span class="mm__stat-v">{{ fmt(suggestion.commanderAvgPoints) }}</span>
                <span class="mm__stat-k">Avg pts</span>
              </div>
              <div class="mm__stat">
                <span class="mm__stat-v">{{ fmt(suggestion.commanderPlacement) }}</span>
                <span class="mm__stat-k">Avg place</span>
              </div>
              <div class="mm__stat">
                <span class="mm__stat-v">{{ pct(suggestion.confidence) }}%</span>
                <span class="mm__stat-k">Sample</span>
              </div>
              <div class="mm__stat">
                <span class="mm__stat-v">{{ suggestion.placementOutcomes.length }}</span>
                <span class="mm__stat-k">Outcomes</span>
              </div>
            </div>

          </div>
        </article>
      </div>
        </div>
      </div>

    </template>
    </template>

  </div>
</template>

<style lang="scss" scoped>
.mm {
  display: flex;
  flex-direction: column;
  gap: $spacing-4;

  &__head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: $spacing-3;
  }

  &__label {
    display: block;
    font-size: 10px;
    text-transform: uppercase;
    letter-spacing: 0.14em;
    color: $color-primary-light;
    font-weight: $font-weight-semibold;
    margin-bottom: $spacing-1;
  }

  &__title {
    font-size: $font-size-xl;
    font-weight: $font-weight-semibold;
    color: $color-text;
    margin: 0;
  }

  &__counter {
    font-size: $font-size-2xl;
    font-weight: $font-weight-bold;
    color: $color-text;
    line-height: 1;
    padding-top: 2px;
  }

  &__counter-max {
    font-size: $font-size-sm;
    color: $color-text-muted;
    font-weight: $font-weight-normal;
  }

  // ── Section heads (same rule as the dashboard's) ───────────────────────────

  &__section-head {
    display: flex;
    align-items: center;
    gap: $spacing-4;
    margin-bottom: $spacing-1;
  }

  &__section-title {
    display: flex;
    flex: 1 1 auto;
    align-items: center;
    gap: $spacing-3;
    margin: 0;
    @include ui-label(0.78rem);
    letter-spacing: 0.22em;
    color: $color-accent;

    &::after {
      content: '';
      flex: 1;
      min-width: 2rem;
      height: 1px;
      background: linear-gradient(90deg, rgba($color-accent, 0.4), transparent);
    }
  }

  &__section-count {
    color: $color-text-muted;
  }

  // ── Player cards (after the /players podium) ───────────────────────────────

  &__picker {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
    gap: $spacing-3;
  }

  &__pcard {
    --metal: #{$color-accent-dark};
    --metal-dark: #4a361a;

    position: relative;
    display: flex;
    flex-direction: column;
    padding: 0;
    border: 1px solid $border-color;
    background: #050404;
    color: $color-text;
    font: inherit;
    text-align: center;
    cursor: pointer;
    box-shadow: 0 16px 32px -18px rgba(0, 0, 0, 0.95);
    transition: transform $transition-base, border-color $transition-base, box-shadow $transition-base, opacity $transition-base;

    &::before {
      content: '';
      position: absolute;
      top: -1px;
      left: -1px;
      right: -1px;
      height: 3px;
      z-index: 2;
      background: linear-gradient(90deg, var(--metal-dark), var(--metal) 50%, var(--metal-dark));
      opacity: 0.55;
      transition: opacity $transition-base;
    }

    &:hover:not(:disabled) {
      transform: translateY(-4px);
      border-color: $color-accent-dark;

      &::before { opacity: 1; }
    }

    &:focus-visible {
      outline: 1px solid $color-accent;
      outline-offset: 2px;
    }

    &--on {
      --metal: #{$color-accent-light};
      --metal-dark: #{$color-accent-dark};

      border-color: rgba($color-accent, 0.7);
      box-shadow: 0 0 0 1px rgba($color-accent, 0.25), 0 0 26px -8px rgba($color-accent, 0.55), 0 16px 32px -18px rgba(0, 0, 0, 0.95);

      &::before { opacity: 1; }
    }

    &--self {
      cursor: default;
    }

    &--off {
      opacity: 0.42;
      cursor: not-allowed;

      .mm__pcard-img { filter: grayscale(1) brightness(0.7); }
    }
  }

  &__pcard-portrait {
    position: relative;
    display: block;
    aspect-ratio: 1;
    overflow: hidden;

    &::after {
      content: '';
      position: absolute;
      inset: 0;
      background: linear-gradient(180deg, transparent 45%, rgba(5, 4, 4, 0.96) 100%);
    }
  }

  &__pcard-img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: center top;
    filter: saturate(0.9) contrast(1.05);
    transition: filter $transition-base;
  }

  &__pcard-fallback {
    display: grid;
    place-items: center;
    height: 100%;
    background: linear-gradient(160deg, #1a1714, #080707);
    font-family: $font-family-display;
    font-size: 2.4rem;
    color: var(--metal);
  }

  &__pcard-seal {
    position: absolute;
    top: $spacing-2;
    right: $spacing-2;
    z-index: 2;
    display: grid;
    place-items: center;
    width: 30px;
    height: 30px;
    background: linear-gradient(135deg, $color-accent-light, $color-accent-dark);
    color: #0b0907;
    font-size: 0.8rem;
    font-weight: $font-weight-bold;
    clip-path: polygon(50% 0, 100% 50%, 50% 100%, 0 50%);
  }

  &__pcard-body {
    position: relative;
    z-index: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 3px;
    margin-top: -1.9rem;
    padding: 0 $spacing-2 $spacing-3;
  }

  &__pcard-name {
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-family: $font-family-display;
    font-size: 1.05rem;
    font-weight: $font-weight-semibold;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: #f6eddc;
  }

  &__pcard-status {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    @include ui-label(0.6rem);
    color: $color-text-muted;

    i {
      width: 6px;
      height: 6px;
      transform: rotate(45deg);
      background: currentColor;
    }

    &--online,
    &--self {
      color: $color-secondary;

      i { box-shadow: 0 0 6px rgba($color-secondary, 0.7); }
    }

    &--member { color: $color-accent; }

    &--offline i { opacity: 0.5; }
  }

  &__pcard-mmr {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    margin-top: 2px;
    font-family: $font-family-display;
    font-size: 1.15rem;
    font-weight: $font-weight-semibold;
    line-height: 1;
    color: $color-mmr;
    font-variant-numeric: tabular-nums;

    &--none {
      font-family: $font-family-base;
      font-size: $font-size-xs;
      font-weight: $font-weight-normal;
      font-style: italic;
      color: $color-text-muted;
    }
  }

  &__ghost-btn {
    padding: 9px 16px;
    border: 1px solid $border-color-strong;
    background: $color-bg-sunken;
    color: $color-text-muted;
    @include ui-label(0.66rem);
    cursor: pointer;
    transition: color $transition-fast, border-color $transition-fast;

    &:hover {
      color: $color-accent-light;
      border-color: $color-accent;
    }
  }

  &__bar {
    display: flex;
    position: absolute;
    top: 0;
    left: calc(100% + #{$spacing-3});
    width: 170px;
    flex-direction: column;
    align-items: stretch;
    gap: $spacing-2;
    padding: $spacing-3;
    background: rgba($color-bg-elevated, 0.45);
    border-radius: $border-radius-lg;
  }

  &__bar-stat {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 2px;
    padding: $spacing-1 $spacing-2;
  }

  &__bar-divider {
    width: 100%;
    height: 1px;
    background: rgba($border-color, 0.7);
    flex-shrink: 0;
  }

  &__bar-val {
    font-size: $font-size-base;
    font-weight: $font-weight-semibold;
    color: $color-text;

    &--good { color: $color-success; }
    &--bad { color: $color-danger; }
  }

  &__bar-key {
    font-size: 10px;
    text-transform: uppercase;
    letter-spacing: 0.07em;
    color: $color-text-muted;
  }

  &__counter-row {
    .mm__counter {
      font-family: $font-family-display;
      color: $color-accent-light;
    }
  }

  &__layout {
    position: relative;
  }

  &__main {
    display: flex;
    flex-direction: column;
    gap: $spacing-4;
    min-width: 0;
  }

  &__counter-label {
    font-size: $font-size-xs;
    text-transform: uppercase;
    letter-spacing: 0.1em;
    color: $color-text-muted;
    font-weight: $font-weight-semibold;
  }

  &__cards {
    order: 1;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
    gap: $spacing-3;
  }

  &__create {
    order: 2;
    display: flex;
    flex-direction: column;
    gap: $spacing-3;
    position: relative;
    padding: $spacing-3 $spacing-4;
    border: 1px solid $border-color;
    background: $color-bg-card;

    &::before {
      content: '';
      position: absolute;
      top: -1px;
      left: 0;
      right: 0;
      @include rule($color-accent, 0.5);
    }

    h2 {
      @include ui-label(0.72rem);
      letter-spacing: 0.18em;
      color: $color-accent;
    }
  }

  &__placement-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
    gap: $spacing-2;
  }

  &__placement-row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) 72px;
    gap: $spacing-2;
    align-items: center;
    padding: $spacing-2;
    border-radius: $border-radius-md;
    background: rgba(0, 0, 0, 0.2);
  }

  &__placement-player {
    font-size: $font-size-xs;
    font-weight: $font-weight-semibold;
    color: $color-text;
  }

  &__placement-commander {
    font-size: 11px;
    color: $color-text-muted;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  &__create-actions {
    display: flex;
    align-items: center;
    gap: $spacing-3;
    flex-wrap: wrap;
  }

  &__presence {
    font-size: 11px;
    color: $color-text-muted;

    &--active { color: $color-success; }
  }

  // ── Running games ──────────────────────────────────────────────────────────

  &__live {
    order: -1;
    display: grid;
    gap: $spacing-2;
  }

  &__live-list {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
    gap: $spacing-4;
    list-style: none;
  }

  &__live-game {
    --metal: #{$color-accent-dark};

    position: relative;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    border: 1px solid $border-color;
    background: #050404;
    box-shadow: 0 20px 40px -18px rgba(0, 0, 0, 0.95);
    transition: border-color $transition-base, transform $transition-base;

    &::before {
      content: '';
      position: absolute;
      top: 0;
      left: 0;
      right: 0;
      height: 3px;
      z-index: 3;
      background: linear-gradient(90deg, transparent, var(--metal) 50%, transparent);
    }

    &:hover {
      transform: translateY(-2px);
      border-color: $color-accent-dark;
    }

    &--mine {
      --metal: #{$color-accent-light};

      border-color: rgba($color-accent, 0.55);
      box-shadow: 0 0 26px -10px rgba($color-accent, 0.5), 0 20px 40px -18px rgba(0, 0, 0, 0.95);
    }
  }

  // Each seat's commander art, side by side, fading into the card.
  &__live-art {
    position: relative;
    display: flex;
    height: 92px;
    background: linear-gradient(160deg, #1a1714, #080707);

    &::after {
      content: '';
      position: absolute;
      inset: 0;
      background: linear-gradient(180deg, rgba(5, 4, 4, 0.15) 0%, rgba(5, 4, 4, 0.55) 55%, #050404 100%);
    }
  }

  &__live-art-slice {
    flex: 1;
    min-width: 0;
    overflow: hidden;

    & + & { box-shadow: -1px 0 0 rgba(0, 0, 0, 0.8); }

    img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      object-position: center 25%;
      filter: saturate(0.85);
    }

    &--out img { filter: grayscale(1) brightness(0.55); }
  }

  .mm__live-game--paused .mm__live-art-slice img {
    filter: saturate(0.4) brightness(0.75);
  }

  &__live-top {
    position: absolute;
    top: $spacing-3;
    left: $spacing-3;
    right: $spacing-3;
    z-index: 2;
    display: flex;
    align-items: center;
    gap: $spacing-2;
  }

  &__live-badge {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 3px 8px;
    border: 1px solid rgba($color-secondary, 0.45);
    background: rgba(3, 3, 3, 0.8);
    color: $color-secondary;
    @include ui-label(0.58rem);
    letter-spacing: 0.16em;

    i {
      width: 6px;
      height: 6px;
      transform: rotate(45deg);
      background: currentColor;
      box-shadow: 0 0 6px currentColor;
    }

    &--paused {
      border-color: rgba($color-accent, 0.45);
      color: $color-accent;

      i { box-shadow: none; }
    }

    &--seat {
      border-color: rgba($color-accent-light, 0.5);
      color: $color-accent-light;
    }
  }

  &__live-delete {
    display: grid;
    place-items: center;
    width: 28px;
    height: 28px;
    margin-left: auto;
    padding: 0;
    border: 1px solid rgba($color-danger, 0.45);
    background: rgba(3, 3, 3, 0.8);
    color: rgba($color-danger, 0.9);
    cursor: pointer;
    transition: background $transition-fast, color $transition-fast, border-color $transition-fast;

    &:hover:not(:disabled),
    &:focus-visible {
      border-color: $color-primary-light;
      background: $color-primary-dark;
      color: $color-text;
    }

    &:disabled {
      opacity: 0.4;
      cursor: not-allowed;
    }
  }

  &__live-body {
    position: relative;
    z-index: 1;
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: $spacing-3;
    margin-top: -1.6rem;
    padding: 0 $spacing-4 $spacing-4;
  }

  &__live-turn {
    display: flex;
    align-items: baseline;
    gap: $spacing-3;
    margin: 0;
    color: $color-text-muted;
    font-size: $font-size-sm;

    strong {
      font-family: $font-family-display;
      font-weight: $font-weight-semibold;
      color: $color-accent-light;
    }
  }

  &__live-turn-num {
    font-family: $font-family-display;
    font-size: 1.35rem;
    font-weight: $font-weight-semibold;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: #f6eddc;
  }

  &__live-seats {
    display: grid;
    gap: 1px;
    background: $border-color;
    list-style: none;
  }

  &__live-seat {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: center;
    gap: $spacing-3;
    padding: 6px $spacing-2;
    background: #070606;

    &--turn {
      background: linear-gradient(90deg, rgba($color-accent, 0.12), #070606 70%);
      box-shadow: inset 2px 0 0 $color-accent;
    }

    &--out { opacity: 0.45; }
  }

  &__live-avatar {
    flex-shrink: 0;
  }

  &__live-seat-text {
    display: flex;
    flex-direction: column;
    min-width: 0;
    line-height: 1.25;

    strong {
      font-family: $font-family-ui;
      font-size: $font-size-sm;
      font-weight: $font-weight-semibold;
      color: $color-text;
    }

    span {
      overflow: hidden;
      color: $color-text-muted;
      font-size: $font-size-xs;
      white-space: nowrap;
      text-overflow: ellipsis;
    }
  }

  &__live-dot {
    width: 7px;
    height: 7px;
    margin-right: 4px;
    transform: rotate(45deg);
    background: $color-secondary;
    box-shadow: 0 0 6px rgba($color-secondary, 0.7);

    .mm__live-seat--away & {
      background: $color-text-muted;
      box-shadow: none;
      opacity: 0.5;
    }
  }

  &__live-foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: $spacing-3;
    margin-top: auto;
  }

  &__live-info {
    @include ui-label(0.6rem);
    color: $color-text-muted;
  }

  &__live-btn {
    flex-shrink: 0;
    padding: 7px 14px;
    text-decoration: none;
    @include button-minor(0.64rem);

    &--primary {
      @include button-major(0.66rem, 0.16em);
    }
  }

  &__table-link {
    width: fit-content;
    color: $color-accent;
    text-decoration: underline;
  }

  &__refresh-decks {
    align-self: flex-start;
    color: $color-text-muted;
    text-decoration: underline;
    cursor: pointer;
  }

  &__create-btn {
    padding: 10px 20px;
    @include button-major(0.72rem, 0.16em);
  }

  &__invite-btn { align-self: flex-start; }

  &__create-msg {
    color: $color-text-muted;
    font-size: $font-size-sm;

    &--error { color: $color-danger; }
  }

  &__card {
    position: relative;
    display: flex;
    flex-direction: column;
    border-radius: $border-radius-lg;
    background: rgba(12, 10, 9, 0.85);
    overflow: hidden;
    transition: border-color $transition-fast, transform $transition-fast;

    &:hover {
      border-color: rgba($color-primary-light, 0.35);
      transform: translateY(-2px);
    }

    &[data-tooltip]::after {
      content: attr(data-tooltip);
      position: absolute;
      bottom: calc(100% + 6px);
      left: 0;
      right: 0;
      padding: $spacing-2 $spacing-3;
      border-radius: $border-radius-md;
      background: rgba(22, 18, 15, 0.97);
      border: 1px solid rgba($color-primary-light, 0.22);
      box-shadow: $shadow-lg;
      color: $color-text-muted;
      font-size: $font-size-xs;
      line-height: 1.55;
      white-space: normal;
      z-index: 10;
      pointer-events: none;
      opacity: 0;
      transform: translateY(4px);
      transition: opacity $transition-fast, transform $transition-fast;
    }

    &[data-tooltip]:hover::after {
      opacity: 1;
      transform: translateY(0);
    }
  }

  &__art {
    width: 100%;
    aspect-ratio: 4/3;
    position: relative;
    overflow: hidden;
    isolation: isolate;
    background: rgba(4, 3, 8, 0.85);
  }

  &__art-img {
    object-fit: cover;
    object-position: center 20%;
    display: block;

    &--current {
      position: absolute;
      z-index: 2;
      top: 5%;
      left: 50%;
      width: 72%;
      height: 90%;
      transform: translateX(-50%);
      border-radius: $border-radius-sm;
      box-shadow: 0 10px 20px rgba(0, 0, 0, 0.42);
    }
  }

  &__art-preview {
    position: absolute;
    z-index: 1;
    top: 10%;
    width: 64%;
    height: 80%;
    object-fit: cover;
    object-position: center 20%;
    border-radius: $border-radius-sm;
    filter: blur(2px) saturate(0.7);
    opacity: 0.48;
    pointer-events: none;

    &--previous {
      left: -27%;
      transform: rotate(-5deg);
    }

    &--next {
      right: -27%;
      transform: rotate(5deg);
    }
  }

  &__art-placeholder {
    background: linear-gradient(160deg, rgba($color-primary-dark, 0.4), rgba(0, 0, 0, 0.6));
  }

  &__art-scrim {
    position: absolute;
    z-index: 3;
    inset: 0;
    background: linear-gradient(to bottom, transparent 40%, rgba(12, 10, 9, 0.85));
  }

  &__art-cycle {
    position: absolute;
    z-index: 4;
    top: 50%;
    width: 28px;
    height: 36px;
    border: 0;
    border-radius: $border-radius-sm;
    background: rgba(8, 7, 6, 0.58);
    color: $color-text;
    font-size: 28px;
    line-height: 1;
    cursor: pointer;
    transform: translateY(-50%);
    transition: background $transition-fast, color $transition-fast, opacity $transition-fast;

    &:hover:not(:disabled) {
      background: rgba($color-primary, 0.82);
      color: white;
    }

    &:disabled {
      cursor: default;
      opacity: 0.25;
    }

    &--previous { left: $spacing-2; }
    &--next { right: $spacing-2; }
  }

  &__content {
    flex: 1;
    min-width: 0;
    padding: $spacing-3;
    display: flex;
    flex-direction: column;
    gap: $spacing-2;
  }

  &__content-top {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: $spacing-2;
  }

  &__player-block {
    min-width: 0;
    flex: 1;
  }

  &__player-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: $spacing-2;
    flex-wrap: wrap;
  }

  &__player {
    font-size: $font-size-xs;
    color: $color-text-muted;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    font-weight: $font-weight-semibold;
    margin-bottom: 4px;
  }

  &__toggle-commanders {
    padding: 4px 10px;
    border-radius: $border-radius-full;
    border: 1px solid rgba($border-color, 0.72);
    background: rgba($color-bg-elevated, 0.52);
    color: $color-text-muted;
    font-size: 10px;
    font-weight: $font-weight-semibold;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    cursor: pointer;
    transition: color $transition-fast, border-color $transition-fast, background $transition-fast;

    &:hover {
      color: $color-accent;
      border-color: rgba($color-accent, 0.45);
      background: rgba($color-bg-elevated, 0.8);
    }
  }

  &__select-wrap {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  &__select-label {
    font-size: 10px;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    color: rgba($color-text-muted, 0.75);
  }

  &__select {
    width: 100%;
    border-radius: $border-radius-md;
    border: 1px solid rgba($border-color, 0.85);
    background: rgba(0, 0, 0, 0.28);
    color: $color-text;
    padding: 7px 10px;
    font-size: $font-size-sm;
  }

  &__adj {
    font-size: $font-size-sm;
    font-weight: $font-weight-bold;
    padding: 2px 7px;
    border-radius: $border-radius-full;
    white-space: nowrap;
    flex-shrink: 0;

    &--up { color: $color-success; background: rgba($color-success, 0.12); }
    &--down { color: $color-danger; background: rgba($color-danger, 0.12); }
  }

  &__commander-row {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
  }

  &__commander-select {
    position: relative;
    width: 100%;
    min-width: 0;

    select {
      width: 100%;
      padding: 0 16px 0 0;
      border: 0;
      appearance: none;
      background: transparent;
      color: $color-accent;
      color-scheme: dark;
      cursor: pointer;
      font: inherit;
      font-size: $font-size-base;
      font-weight: $font-weight-semibold;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;

      &:focus-visible {
        outline: 1px solid rgba($color-primary-light, 0.75);
        outline-offset: 3px;
      }

      option {
        background: $color-bg-elevated;
        color: $color-text;
      }
    }
  }

  &__commander-select-arrow {
    position: absolute;
    top: 50%;
    right: 2px;
    color: rgba($color-accent, 0.8);
    font-size: 10px;
    pointer-events: none;
    transform: translateY(-45%);
  }

  &__tier {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-size: $font-size-xs;
    font-weight: $font-weight-semibold;
  }

  &__mmr {
    font-size: $font-size-sm;
    color: $color-text;
    font-variant-numeric: tabular-nums;
  }

  &__stats-toggle {
    display: inline-grid;
    place-items: center;
    width: 22px;
    height: 22px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: transparent;
    color: $color-text-muted;
    cursor: pointer;
    font-size: 14px;
    line-height: 1;
    transition: color $transition-fast, background $transition-fast, transform $transition-fast;

    &:hover,
    &--active {
      background: rgba($color-primary, 0.18);
      color: $color-primary-light;
    }

    &--active { transform: rotate(45deg); }
  }

  &__recommended {
    font-size: $font-size-xs;
    color: rgba($color-text-muted, 0.88);
  }

  &__stats {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: $spacing-1;
  }

  &__stat {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 1px;
    padding: 4px $spacing-1;
    background: rgba(0, 0, 0, 0.25);
    border-radius: $border-radius-sm;
  }

  &__stat-v {
    font-size: $font-size-xs;
    font-weight: $font-weight-semibold;
    color: $color-text;
    font-variant-numeric: tabular-nums;
  }

  &__stat-k {
    font-size: 9px;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: $color-text-muted;
  }

  // An invited player's answer, on their card.
  &__member-status {
    padding: 1px 7px;
    border: 1px solid rgba($color-accent, 0.45);
    color: $color-accent;
    @include ui-label(0.58rem);
    white-space: nowrap;
  }

  &__member-note {
    margin-top: 2px;
    color: $color-text-muted;
    font-size: $font-size-xs;
    font-style: italic;
  }

  &__notice {
    padding: $spacing-6 $spacing-4;
    text-align: center;
    color: $color-text-muted;
    font-size: $font-size-sm;

    &--err { color: $color-danger; }
  }

  @media (max-width: 720px) {
    &__layout {
      grid-template-columns: 1fr;
    }

    &__bar {
      position: static;
      width: auto;
      flex-direction: row;
      align-items: center;
      padding: $spacing-3 $spacing-4;
    }

    &__bar-stat {
      flex: 1;
      align-items: center;
      padding: 0;
    }

    &__bar-divider {
      width: 1px;
      height: 28px;
    }
  }
}
</style>
