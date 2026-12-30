<script setup lang="ts">
import { buildMatchmakingPlayerOptions } from '~/utils/gameMatchMaking'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import { formatPlayerName } from '~/utils/playerNames'
import { OPEN_LOBBY_SIZE, formatLobbyOpen, type PodPick } from '~/utils/play'
import { PRESENCE_LABELS, type PlayerPresence } from '~/composables/usePlayerPresence'

const { displayName } = usePlayerNames()

const props = withDefaults(defineProps<{
  allowCreate?: boolean
  showHeader?: boolean
}>(), {
  allowCreate: false,
  showHeader: true,
})

const { games, gameRecords, players, standings, isDormant, loading, error } = useLeagueState()
const commanderStats = usePlayerCommanderStats()
const { preloadCommanderImages, getCachedCommanderImage } = useImageCache()
const { data: retiredCommanderEntries } = await useFetch<Array<{ playerName: string; commanderName: string }>>('/api/retired-commanders')
const { data: playDecks, error: deckError, refresh: refreshPlayDecks } = await useFetch<PodPick[]>('/api/play-decks')
const { user, isAdmin } = useAuth()
const {
  you, active, pod, pods: lobbyPods, joining, table, tables: liveTables, error: readyError, notice: readyNotice, locallyReady, connected,
  canLaunch, isHost, self, canInvite, canWithdraw, waitingTarget, invite, uninvite, join, openLobby, toggleReady, act, deleteTable,
  openOpenLobby, opening, lobbyOpenedAt,
} = useReadyPod()
const now = useLobbyClock()
const openFor = (id: string) => {
  const openedAt = lobbyOpenedAt(id)
  return openedAt === undefined ? '' : formatLobbyOpen(Math.max(0, now.value - openedAt))
}
const { presenceOf, isReachable } = usePlayerPresence()

const portraitModules = import.meta.glob('../../assets/img/*.webp', { eager: true, import: 'default' }) as Record<string, string>
const portraits = Object.fromEntries(
  Object.entries(portraitModules).map(([path, url]) => [path.split('/').pop()?.replace(/\.webp$/i, '').toLowerCase() ?? '', url]),
)
const getPortrait = (name: string) => portraits[name.toLowerCase()] ?? null
const initials = (name: string) => displayName(name).slice(0, 2).toUpperCase()
// Partners are joined with " / "; the first one stands for the seat.
const leadCommander = (commander: string) => commander.split(' / ')[0] ?? ''

const { askConfirm } = useConfirmDialog()
async function deleteGame(game: { id: string, players: Array<{ name: string }> }) {
  const names = game.players.map(player => displayName(player.name)).join(', ')
  const confirmed = await askConfirm({
    title: `Delete the running game of ${names}?`,
    message: 'No result is recorded and the table closes for everyone.',
    confirmLabel: 'Delete game',
  })
  if (!confirmed) return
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
  // Dormant players are not in the current league: no pods with them.
  return [...options.values()].filter(option => !isDormant(option.name))
})
// League standing per player, for the cards: rating, average and peak commander MMR, and top commander.
const leagueStats = computed(() => new Map(standings.value.map(player => [normalizeDeckIdentityKey(player.name), {
  rating: player.totalScore,
  gamesPlayed: player.gamesPlayed,
  averageMmr: commanderStats.value.get(player.name)?.averageMmr ?? null,
  peakMmr: commanderStats.value.get(player.name)?.peakMmr ?? null,
  topCommander: commanderStats.value.get(player.name)?.topCommander ?? null,
}])))
const playerCards = computed(() => playerOptions.value.map(option => ({
  ...option,
  stats: leagueStats.value.get(normalizeDeckIdentityKey(option.name)) ?? null,
})))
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

const isMine = (playerName: string) => normalizeDeckIdentityKey(playerName) === you.value

function podMember(playerName: string) {
  const key = normalizeDeckIdentityKey(playerName)
  return pod.value?.members.find(member => member.key === key)
}

// The name a player card shows, else the name the pod knows them by.
function optionName(key: string, fallback: string) {
  return playerOptions.value.find(option => normalizeDeckIdentityKey(option.name) === key)?.name ?? fallback
}

// Players picked but not invited yet: nothing is sent until Send invitations is clicked.
const picks = ref<string[]>([])

// You first, then everyone in your pod, whoever invited them or if they joined on their own,
// then your picks, as far as the pod has room.
const selectedPlayers = computed(() => {
  const self = playerOptions.value.find(option => isMine(option.name))
  const members = canInvite.value
    ? (pod.value?.members ?? []).filter(member => member.key !== you.value).map(member => optionName(member.key, member.name))
    : []
  const pending = picks.value.filter(name => !isMine(name) && !podMember(name))
  return [...(self ? [self.name] : []), ...members, ...pending].slice(0, pod.value?.capacity ?? 5)
})

// Picks follow the player cards' names; players who are no longer listed drop out.
watch(playerOptions, (options) => {
  const available = new Map(options.map(option => [normalizeDeckIdentityKey(option.name), option.name]))
  picks.value = picks.value.flatMap(name => available.get(normalizeDeckIdentityKey(name)) ?? [])
})

// A pick that made it into the pod is a member now: when they leave or decline, they drop out.
// When your pod ends, so do the picks you had not sent.
watch(pod, (current, previous) => {
  if (current) picks.value = picks.value.filter(name => !podMember(name))
  else if (previous?.members.some(member => member.key === you.value && member.accepted)) picks.value = []
})

// An open lobby is opened from no pod, and not while an invitation waits for your answer.
const canOpenLobby = computed(() => !pod.value && canInvite.value)
// One short line beside the buttons; the buttons and the burning cards say the rest.
const actionHint = computed(() => {
  if (!connected.value) return 'Connecting to Play…'
  if (pendingInvites.value.length) return ''
  return canOpenLobby.value ? `Open a lobby anyone can join (up to ${OPEN_LOBBY_SIZE}), or pick players below to invite.` : ''
})
const canAddMorePlayers = computed(() => selectedPlayers.value.length < (pod.value?.capacity ?? 5))
const pendingInvites = computed(() => selectedPlayers.value.filter(name => !isMine(name) && !podMember(name)))

// Pod members you cannot take out: yourself, and players someone else invited or who accepted.
function isFixed(playerName: string) {
  return isMine(playerName) || Boolean(podMember(playerName) && !canWithdraw(normalizeDeckIdentityKey(playerName)))
}

// Selecting a player only marks them; deselecting someone already invited withdraws the invitation.
function togglePlayer(playerName: string) {
  if (!canInvite.value || isFixed(playerName)) return
  if (isSelected(playerName)) {
    picks.value = picks.value.filter((name) => name !== playerName)
    if (podMember(playerName)) uninvite(playerName)
    return
  }

  if (!canAddMorePlayers.value || !isInvitable(playerName)) return
  picks.value = [...picks.value, playerName]
  playLockSound()
}

function sendInvitations() {
  const names = pendingInvites.value.filter(isInvitable)
  if (!names.length) return
  // Commanders are chosen in the waiting window, by the host as well.
  invite(names, '')
}

function isSelected(playerName: string) {
  return selectedPlayers.value.includes(playerName)
}

function isDisabled(playerName: string) {
  if (!canInvite.value) return true
  return !isSelected(playerName) && (!canAddMorePlayers.value || !isInvitable(playerName))
}

function memberStatus(playerName: string) {
  const member = podMember(playerName)
  if (!member) return ''
  if (isReady(playerName)) return 'Ready'
  return member.accepted ? 'Choosing' : 'Invited'
}

// Other players' pods: join one while its players still choose their commanders.
const openPods = computed(() => (pod.value ? [] : lobbyPods.value.map(entry => ({
  ...entry,
  hostName: displayName(entry.members.find(member => member.key === entry.host)?.name ?? ''),
}))))

// Players in another pod, invited or seated: they cannot be invited.
const busyKeys = computed(() => new Set(lobbyPods.value.flatMap(entry => entry.members.map(member => member.key))))

function isInvitable(name: string) {
  return connected.value && isReachable(name) && !busyKeys.value.has(normalizeDeckIdentityKey(name))
}

function playerStatus(name: string): { label: string, kind: 'self' | 'member' | PlayerPresence } | null {
  if (isMine(name)) return { label: 'You', kind: 'self' }
  if (!props.allowCreate) return null
  const status = memberStatus(name)
  if (status) return { label: status, kind: 'member' }
  if (busyKeys.value.has(normalizeDeckIdentityKey(name))) return { label: 'In a pod', kind: 'offline' }
  const presence = presenceOf(name)
  return { label: PRESENCE_LABELS[presence], kind: presence }
}

watch(
  () => liveTables.value.flatMap(game => game.players.map(player => leadCommander(player.commander))),
  (commanders) => {
    const names = [...new Set(commanders.filter(Boolean))]
    if (names.length) void preloadCommanderImages(names, ['art_crop'])
  },
  { immediate: true },
)

// What a click on a player who is in no pod does, or why it does nothing.
function inviteHint(name: string) {
  const presence = presenceOf(name)
  if (presence === 'online') return 'Click to select, then send the invitations'
  if (presence === 'away') return `${displayName(name)} is away. You can still invite them: they are notified if they allow notifications`
  return presence === 'playing' ? `${displayName(name)} is in a game` : `${displayName(name)} is offline`
}

function isReady(name: string) {
  return pod.value?.ready.includes(normalizeDeckIdentityKey(name))
}
</script>

<template>
  <div class="mm">
    <div v-if="showHeader" class="mm__head">
      <div class="mm__title-block">
        <h2 class="mm__title">Play</h2>
      </div>
      <span class="mm__counter">{{ selectedPlayers.length }}<span class="mm__counter-max">/{{ pod?.capacity ?? 5 }}</span></span>
    </div>
    <header v-else class="mm__section-head mm__counter-row">
      <h2 class="mm__section-title">Choose your pod</h2>
      <span class="mm__counter" :aria-label="`${pod?.members.length ?? selectedPlayers.length} of ${pod?.capacity ?? 5} players`">
        {{ pod?.members.length ?? selectedPlayers.length }}<span class="mm__counter-max">/{{ pod?.capacity ?? 5 }}</span>
      </span>
    </header>

    <div v-if="allowCreate && (pod || table || readyError || readyNotice)" class="mm__create">
      <template v-if="pod">
        <h2>{{ !self?.accepted ? 'Pod invitation' : pod.open ? 'Your open lobby' : 'Your pod' }}</h2>
        <p v-if="pod.open && lobbyOpenedAt(pod.id) !== undefined" class="mm__lobby-time">Lobby open {{ openFor(pod.id) }}</p>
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
          <!-- Entering the lobby window is the next step until you are ready: it burns like Send invitation. -->
          <button
            v-if="!locallyReady" type="button" class="mm__invite-btn"
            :disabled="!connected || pod.starting" @click="openLobby()"
          >
            <UIPlayEmbers :speed="2" :max="30" />
            <span class="mm__invite-label">Enter lobby</span>
          </button>
          <button v-else type="button" class="mm__create-btn" :disabled="!connected || pod.starting" @click="toggleReady()">
            Unready
          </button>
          <button type="button" class="mm__create-btn" :disabled="!canLaunch" @click="act('launch')">
            {{ pod.starting ? 'Loading decks…' : 'Create Game' }}
          </button>
          <button type="button" class="mm__ghost-btn" @click="act('leave')">{{ pod.open ? (isHost ? 'Close lobby' : 'Leave lobby') : (isHost ? 'Cancel pod' : 'Leave pod') }}</button>
        </div>
      </template>
      <p v-if="readyNotice" class="mm__create-msg" role="status">{{ readyNotice }}</p>
      <p v-if="readyError" class="mm__create-msg mm__create-msg--error" role="alert">{{ readyError }}</p>
      <a v-if="table" :href="`/play/table/${table}`" target="_blank" rel="noopener" class="mm__table-link">Open your latest table ↗</a>
    </div>

    <section v-if="allowCreate && openPods.length" class="mm__open" aria-label="Open pods">
      <header class="mm__section-head">
        <h2 class="mm__section-title">Open pods <span class="mm__section-count">{{ openPods.length }}</span></h2>
      </header>
      <ul class="mm__open-list">
        <li v-for="entry in openPods" :key="entry.id" class="mm__create mm__open-pod">
          <h3 class="mm__open-title">{{ entry.hostName }}'s {{ entry.open ? 'open lobby' : 'pod' }} <span class="mm__open-count">{{ entry.members.length }}/{{ entry.capacity }}</span></h3>
          <p v-if="entry.open && lobbyOpenedAt(entry.id) !== undefined" class="mm__lobby-time">Lobby open {{ openFor(entry.id) }}</p>
          <ul class="mm__placement-grid">
            <li v-for="member in entry.members" :key="member.key" class="mm__placement-row mm__placement-row--brief">
              <span class="mm__placement-player">{{ displayName(member.name) }}</span>
              <span class="mm__presence" :class="{ 'mm__presence--active': member.accepted }">{{ member.accepted ? 'Choosing' : 'Invited' }}</span>
            </li>
          </ul>
          <button
            v-if="entry.joinable" type="button" class="mm__invite-btn"
            :disabled="!connected || Boolean(joining)" @click="join(entry.id)"
          >
            <UIPlayEmbers :speed="2" :max="30" />
            <span class="mm__invite-label">{{ joining === entry.id ? 'Joining…' : entry.open ? 'Join lobby' : 'Join pod' }}</span>
          </button>
          <p v-else class="mm__create-msg">{{ entry.members.length >= entry.capacity ? (entry.open ? 'This lobby is full.' : 'This pod is full.'): 'The game is starting.' }}</p>
        </li>
      </ul>
      <p class="mm__create-msg">Join a pod to choose your commander in the lobby window, then ready up with the others.</p>
    </section>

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

            <GamesDiscordVoice :table="game.id" :seated="!!game.seat" />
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

    <template v-if="canInvite">
    <div v-if="playerOptions.length === 0" class="mm__notice">{{ loading ? 'Loading players…' : 'No players are available.' }}</div>

    <template v-else>
      <p v-if="error" class="mm__notice">League ratings are unavailable. You can still start a table with your cardpool decks.</p>

      <!-- Above the cards, so starting a pod never needs a scroll. Both ways in sit side by side. -->
      <div v-if="allowCreate && (canOpenLobby || pendingInvites.length || missingDecks.length || deckError)" class="mm__create mm__bar">
        <div v-if="canOpenLobby || pendingInvites.length || actionHint" class="mm__bar-row">
          <!-- Both burn like the Play button in the top menu. -->
          <button
            v-if="canOpenLobby" type="button" class="mm__invite-btn"
            :disabled="!connected || opening" aria-describedby="mm-bar-hint" @click="openOpenLobby()"
          >
            <UIPlayEmbers :speed="2" :max="30" />
            <span class="mm__invite-label">{{ opening ? 'Opening…' : 'Open a lobby' }}</span>
          </button>
          <button
            v-if="pendingInvites.length" type="button" class="mm__invite-btn"
            :disabled="!connected || Boolean(pod?.starting)" @click="sendInvitations"
          >
            <UIPlayEmbers :speed="2" :max="30" />
            <span class="mm__invite-label">Send {{ pendingInvites.length === 1 ? 'invitation' : `${pendingInvites.length} invitations` }}</span>
          </button>
          <p id="mm-bar-hint" class="mm__create-msg mm__bar-hint" aria-live="polite">{{ actionHint }}</p>
        </div>
        <div v-if="missingDecks.length || deckError" class="mm__bar-row mm__bar-row--warn">
          <p class="mm__create-msg mm__create-msg--warn" :role="deckError ? 'alert' : undefined">
            <template v-if="deckError">Could not load cardpool decks.</template>
            <template v-else>
              <strong class="mm__deck-names">{{ missingDecks.join(', ') }}</strong>
              {{ missingDecks.length === 1 ? 'needs' : 'need' }} a legal Cardpool deck.
            </template>
          </p>
          <NuxtLink v-if="needsOwnDeck && !deckError" :to="ownCardpool" class="mm__cardpool-btn">Open your Cardpool</NuxtLink>
          <button type="button" class="mm__ghost-btn" @click="refreshPlayDecks()">Refresh decks</button>
        </div>
      </div>

      <div class="mm__picker" role="group" aria-label="Players">
        <button
          v-for="opt in playerCards"
          :key="opt.name"
          type="button"
          class="mm__pcard"
          :class="{
            'mm__pcard--on': isSelected(opt.name),
            'mm__pcard--self': isMine(opt.name),
            'mm__pcard--off': isDisabled(opt.name) && !isFixed(opt.name),
          }"
          :disabled="isDisabled(opt.name) || isFixed(opt.name)"
          :aria-pressed="isSelected(opt.name)"
          :title="isMine(opt.name) ? 'You are always in your own pod'
            : podMember(opt.name) ? (isFixed(opt.name) ? 'In your pod' : podMember(opt.name)!.accepted ? 'Click to take them out of the pod' : 'Click to withdraw the invitation')
            : isSelected(opt.name) ? 'Click to deselect'
            : busyKeys.has(normalizeDeckIdentityKey(opt.name)) ? `${displayName(opt.name)} is already in a pod`
            : inviteHint(opt.name)"
          @click="togglePlayer(opt.name)"
        >
          <span class="mm__pcard-portrait">
            <img v-if="getPortrait(opt.name)" :src="getPortrait(opt.name)!" alt="" class="mm__pcard-img" />
            <span v-else class="mm__pcard-fallback">{{ initials(opt.name) }}</span>
          </span>
          <!-- A chosen player catches fire, like the Play button. -->
          <span v-if="isSelected(opt.name)" class="mm__pcard-fire" aria-hidden="true">
            <UIPlayEmbers :speed="4" :max="30" />
          </span>
          <span v-if="isSelected(opt.name)" class="mm__pcard-seal" aria-hidden="true">✓</span>
          <span class="mm__pcard-body">
            <span class="mm__pcard-name">{{ displayName(opt.name) }}</span>
            <span v-if="playerStatus(opt.name)" class="mm__pcard-status" :class="`mm__pcard-status--${playerStatus(opt.name)!.kind}`">
              <i aria-hidden="true" />{{ playerStatus(opt.name)!.label }}
            </span>
            <span v-if="opt.stats?.gamesPlayed" class="mm__pcard-rating" title="Player rating">
              <IconsPlayerRatingIcon :size="22" />{{ Math.round(opt.stats.rating) }}
            </span>
            <span class="mm__pcard-stats">
              <span class="mm__pcard-stat"
                :title="opt.stats?.averageMmr?.estimated ? 'Average commander MMR (projected with fallback slots)' : 'Average commander MMR'"
              >
                <span class="mm__pcard-stat-label">Avg Cmdr MMR</span>
                <span class="mm__pcard-stat-value">{{ opt.stats?.averageMmr && opt.stats.gamesPlayed ? Math.round(opt.stats.averageMmr.value) : '—' }}</span>
              </span>
              <span class="mm__pcard-stat" title="Top commander MMR: the highest MMR any of their commanders has ever reached">
                <span class="mm__pcard-stat-label">Top Cmdr MMR</span>
                <span class="mm__pcard-stat-value">{{ opt.stats?.peakMmr != null && opt.stats.gamesPlayed ? Math.round(opt.stats.peakMmr) : '—' }}</span>
              </span>
            </span>
            <span v-if="!opt.commanderCount && !deckError" class="mm__pcard-none">Needs a deck</span>
            <span
              v-else-if="opt.stats?.topCommander" class="mm__pcard-signature"
              :title="`Top commander: ${opt.stats.topCommander.commander} (${Math.round(opt.stats.topCommander.mmr)} MMR)`"
            >
              <IconsTierIcon :tier="opt.stats.topCommander.tier" :size="16" />
              <span>{{ opt.stats.topCommander.commander }}</span>
            </span>
          </span>
        </button>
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

  // The cards fill the content width, flush with the panels above; a partly filled last row
  // starts at its left edge.
  &__picker {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(232px, 1fr));
    gap: $spacing-6;
    padding-top: $spacing-4; // room for embers rising off the top of a card
  }

  &__pcard {
    --metal: #{$color-accent-dark};
    --metal-dark: #4a361a;

    position: relative;
    display: flex;
    flex-direction: column;
    min-width: 0;
    padding: 0;
    border: 1px solid $border-color;
    background: #050404;
    color: $color-text;
    font: inherit;
    text-align: center;
    cursor: pointer;
    box-shadow: 0 20px 40px -18px rgba(0, 0, 0, 0.95);
    transition: transform $transition-base, border-color $transition-base, box-shadow $transition-base, opacity $transition-base;

    &::before {
      content: '';
      position: absolute;
      top: -1px;
      left: -1px;
      right: -1px;
      height: 3px;
      z-index: 3;
      background: linear-gradient(90deg, var(--metal-dark), var(--metal) 50%, var(--metal-dark));
      opacity: 0.55;
      transition: opacity $transition-base;
    }

    &:hover:not(:disabled) {
      transform: translateY(-5px);
      border-color: $color-accent-dark;

      &::before { opacity: 1; }
    }

    &:focus-visible {
      outline: 1px solid $color-accent;
      outline-offset: 3px;
    }

    // Chosen: the card smoulders like the Play button, a tongue of fire running round its edge.
    &--on {
      --metal: #f48034;
      --metal-dark: #{$color-primary-dark};

      border-color: rgba($color-primary-light, 0.75);
      animation: pcard-smoulder 2.4s ease-in-out infinite;

      &::before { opacity: 1; }

      &::after {
        content: '';
        position: absolute;
        inset: -1px;
        z-index: 4;
        padding: 1px;
        background: conic-gradient(
          from var(--pcard-fire-angle),
          transparent 0deg,
          transparent 160deg,
          rgba($color-primary-dark, 0.6) 230deg,
          rgba($color-primary, 0.9) 290deg,
          $color-primary-light 330deg,
          #f48034 352deg,
          transparent 360deg
        );
        -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
        -webkit-mask-composite: xor;
        mask: linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0);
        animation: pcard-fire-run 3.2s linear infinite;
        pointer-events: none;
      }

      .mm__pcard-img { filter: saturate(1.05) contrast(1.08) brightness(1.04); }

      &:hover:not(:disabled) { border-color: #f48034; }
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
    aspect-ratio: 4 / 4.4;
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
    transition: filter $transition-base, transform 600ms ease;

    .mm__pcard:hover:not(:disabled) & { transform: scale(1.04); }
  }

  &__pcard-fallback {
    display: grid;
    place-items: center;
    height: 100%;
    background: linear-gradient(160deg, #1a1714, #080707);
    font-family: $font-family-display;
    font-size: 3rem;
    color: var(--metal);
  }

  // Embers rise from coals along the bottom edge and drift up past the top of the card.
  &__pcard-fire {
    position: absolute;
    inset: -3.5rem 0 0;
    z-index: 1;
    pointer-events: none;

    :deep(.play-embers__heat) {
      top: 50%;
      mix-blend-mode: screen;
    }
  }

  &__pcard-seal {
    position: absolute;
    top: $spacing-3;
    right: $spacing-3;
    z-index: 3;
    display: grid;
    place-items: center;
    width: 34px;
    height: 34px;
    background: linear-gradient(135deg, #ffc46e, #f48034 45%, $color-primary-dark);
    color: #0b0907;
    font-size: 0.85rem;
    font-weight: $font-weight-bold;
    clip-path: polygon(50% 0, 100% 50%, 50% 100%, 0 50%);
  }

  &__pcard-body {
    position: relative;
    z-index: 2;
    display: flex;
    flex: 1;
    flex-direction: column;
    align-items: center;
    gap: 5px;
    margin-top: -2.4rem;
    padding: 0 $spacing-3 $spacing-4;
  }

  &__pcard-name {
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-family: $font-family-display;
    font-size: 1.35rem;
    font-weight: $font-weight-semibold;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: #f6eddc;
    text-shadow: 0 2px 8px rgba(0, 0, 0, 0.9);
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

    &--away { color: $color-warning; }

    &--playing { color: $color-primary-light; }

    &--offline i { opacity: 0.5; }
  }

  &__pcard-rating {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    margin-top: 2px;
    font-family: $font-family-display;
    font-size: 1.75rem;
    font-weight: $font-weight-semibold;
    line-height: 1;
    color: $color-accent-light;
    font-variant-numeric: tabular-nums;
    text-shadow: 0 0 14px rgba($color-accent, 0.35);

    .mm__pcard--on & { text-shadow: 0 0 14px rgba(#f48034, 0.55); }
  }

  &__pcard-stats {
    display: flex;
    gap: 1px;
    margin-top: $spacing-1;
    background: $border-color;
  }

  &__pcard-stat {
    display: flex;
    flex-direction: column;
    min-width: 4.6rem;
    padding: 4px 8px;
    background: rgba(7, 6, 6, 0.92);
  }

  &__pcard-stat-label {
    @include ui-label(0.56rem);
    color: $color-text-muted;
  }

  &__pcard-stat-value {
    font-family: $font-family-ui;
    font-size: $font-size-sm;
    font-weight: $font-weight-semibold;
    color: $color-mmr;
    font-variant-numeric: tabular-nums;
  }

  &__pcard-signature {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    max-width: 100%;
    margin-top: auto;
    padding-top: $spacing-1;
    font-size: $font-size-xs;
    color: $color-text-muted;

    span {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  }

  &__pcard-none {
    margin-top: auto;
    padding-top: $spacing-1;
    font-size: $font-size-xs;
    font-style: italic;
    color: $color-text-muted;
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

  &__counter-row {
    .mm__counter {
      font-family: $font-family-display;
      color: $color-accent-light;
    }
  }

  // Pod and invitation panels stay in document order, above the player cards.
  &__create {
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

  // Open a lobby and Send invitation side by side, the hint beside them; wraps on narrow screens.
  &__bar-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: $spacing-3 $spacing-4;

    .mm__invite-btn { align-self: center; }

    &--warn {
      gap: $spacing-2 $spacing-3;

      // The warning takes the room left of its buttons.
      .mm__create-msg { flex: 1 1 16rem; }
    }

    & + &--warn {
      padding-top: $spacing-3;
      border-top: 1px solid $border-color;
    }
  }

  &__bar-hint {
    flex: 1 1 14rem;

    &:empty { display: none; }
  }

  &__create-actions {
    display: flex;
    align-items: center;
    gap: $spacing-3;
    flex-wrap: wrap;

    .mm__invite-btn { align-self: center; }
  }

  &__presence {
    font-size: 11px;
    color: $color-text-muted;

    &--active { color: $color-success; }
  }

  // ── Open pods: other players' pods, to join before their game starts ───────

  &__open {
    order: -1;
    display: grid;
    gap: $spacing-2;
  }

  &__open-list {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
    gap: $spacing-4;
    list-style: none;
  }

  &__open-title {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: $spacing-2;
    @include ui-label(0.72rem);
    letter-spacing: 0.18em;
    color: $color-accent;
  }

  &__open-count {
    color: $color-text-muted;
  }

  &__lobby-time {
    color: $color-text-muted;
    font-size: $font-size-xs;
    font-variant-numeric: tabular-nums;
  }

  &__placement-row--brief {
    grid-template-columns: minmax(0, 1fr) 72px;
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

  &__cardpool-btn {
    padding: 9px 16px;
    @include button-minor(0.66rem);
  }

  &__deck-names {
    color: $color-accent-light;
    font-weight: $font-weight-semibold;
  }

  &__create-btn {
    padding: 10px 20px;
    @include button-major(0.72rem, 0.16em);
  }

  // The top menu's Play plate, scaled up: embers, a flame running round the border, a forge throb.
  &__invite-btn {
    position: relative;
    isolation: isolate;
    align-self: flex-start;
    padding: 14px 34px;
    border: 1px solid rgba($color-primary-light, 0.55);
    background: linear-gradient(180deg, rgba($color-primary, 0.45), rgba($color-primary-dark, 0.55));
    color: $color-accent-light;
    @include ui-label(0.9rem);
    letter-spacing: 0.2em;
    cursor: pointer;
    animation: invite-smoulder 2.4s ease-in-out infinite;
    transition: color $transition-fast, background $transition-fast, border-color $transition-fast, transform $transition-fast;

    &::before {
      content: '';
      position: absolute;
      inset: -1px;
      z-index: 2;
      padding: 1px;
      background: conic-gradient(
        from var(--invite-fire-angle),
        transparent 0deg,
        transparent 160deg,
        rgba($color-primary-dark, 0.6) 230deg,
        rgba($color-primary, 0.9) 290deg,
        $color-primary-light 330deg,
        #f48034 352deg,
        transparent 360deg
      );
      -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
      -webkit-mask-composite: xor;
      mask: linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0);
      animation: invite-fire-run 2.6s linear infinite;
      pointer-events: none;
    }

    &:hover:not(:disabled),
    &:focus-visible {
      transform: translateY(-2px);
      border-color: #f48034;
      background: linear-gradient(180deg, rgba($color-primary-light, 0.55), rgba($color-primary, 0.55));
      color: $color-text;
    }

    &:focus-visible {
      outline: 1px solid $color-accent;
      outline-offset: 3px;
    }

    &:disabled {
      opacity: 0.5;
      cursor: not-allowed;
      animation: none;

      &::before { animation: none; }
    }
  }

  &__invite-label {
    position: relative;
    z-index: 1;
    text-shadow: 0 0 6px rgba(0, 0, 0, 0.8);
  }

  &__create-msg {
    color: $color-text-muted;
    font-size: $font-size-sm;

    &--error { color: $color-danger; }
    &--warn { color: $color-primary-light; }
  }

  &__notice {
    padding: $spacing-6 $spacing-4;
    text-align: center;
    color: $color-text-muted;
    font-size: $font-size-sm;

    &--err { color: $color-danger; }
  }
}
@property --pcard-fire-angle {
  syntax: '<angle>';
  inherits: false;
  initial-value: 0deg;
}

@keyframes pcard-fire-run {
  to { --pcard-fire-angle: 360deg; }
}

@property --invite-fire-angle {
  syntax: '<angle>';
  inherits: false;
  initial-value: 0deg;
}

@keyframes invite-fire-run {
  to { --invite-fire-angle: 360deg; }
}

// The Play button's forge throb, a little hotter for a bigger plate.
@keyframes invite-smoulder {
  0%, 100% {
    box-shadow: inset 0 0 8px rgba($color-primary-light, 0.25), 0 0 10px rgba($color-primary, 0.35);
  }
  30% {
    box-shadow: inset 0 0 14px rgba($color-primary-light, 0.45), 0 0 22px rgba($color-primary-light, 0.5);
  }
  45% {
    box-shadow: inset 0 0 10px rgba($color-primary-light, 0.3), 0 0 12px rgba($color-primary, 0.4);
  }
  70% {
    box-shadow: inset 0 0 16px rgba(#f48034, 0.35), 0 0 26px rgba($color-primary-light, 0.55);
  }
}

// The Play button's uneven forge throb, scaled up for a card.
@keyframes pcard-smoulder {
  0%, 100% {
    box-shadow: inset 0 0 10px rgba($color-primary-light, 0.2), 0 0 14px rgba($color-primary, 0.35), 0 20px 40px -18px rgba(0, 0, 0, 0.95);
  }
  30% {
    box-shadow: inset 0 0 18px rgba($color-primary-light, 0.35), 0 0 30px rgba($color-primary-light, 0.5), 0 20px 40px -18px rgba(0, 0, 0, 0.95);
  }
  45% {
    box-shadow: inset 0 0 12px rgba($color-primary-light, 0.25), 0 0 18px rgba($color-primary, 0.4), 0 20px 40px -18px rgba(0, 0, 0, 0.95);
  }
  70% {
    box-shadow: inset 0 0 20px rgba(#f48034, 0.3), 0 0 34px rgba($color-primary-light, 0.55), 0 20px 40px -18px rgba(0, 0, 0, 0.95);
  }
}

@media (max-width: $breakpoint-sm) {
  // Stacked full width, so the two ways in read as a pair.
  .mm__bar-row .mm__invite-btn {
    flex: 1 1 100%;
    padding-inline: $spacing-4;
  }

  .mm__bar-row--warn {
    align-items: stretch;
  }

  .mm__bar-row--warn .mm__cardpool-btn,
  .mm__bar-row--warn .mm__ghost-btn {
    flex: 1 1 0;
    display: grid;
    place-items: center;
    text-align: center;
  }

  .mm__picker {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: $spacing-3;
  }

  .mm__pcard-rating { font-size: 1.4rem; }

  .mm__pcard-stat { min-width: 0; padding: 3px 6px; }
}

@media (prefers-reduced-motion: reduce) {
  .mm__pcard--on,
  .mm__pcard--on::after,
  .mm__invite-btn,
  .mm__invite-btn::before {
    animation: none;
  }
}
</style>
