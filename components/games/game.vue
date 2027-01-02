<template>
  <div class="game-card" :class="{ 'game-card--hidden': game.hidden, 'game-card--editing': isEditing, 'game-card--highlighted': highlight }">
    <!-- Winner art drawn faintly behind the body, like the commander rows -->
    <div class="game-card__backdrop" aria-hidden="true">
      <img
        v-if="winnerArt"
        :src="winnerArt"
        alt=""
        class="game-card__backdrop-art"
        loading="lazy"
        decoding="async"
      />
    </div>

    <div class="game-card__art">
      <div class="game-card__art-winner">
        <img
          v-if="winnerArt"
          :src="winnerArt"
          :alt="nightmare ? '' : winnerCommander"
          class="game-card__art-img"
          loading="lazy"
          decoding="async"
        />
        <div v-else class="game-card__art-placeholder" />
      </div>

      <div v-if="otherCommanders.length" class="game-card__art-others">
        <div
          v-for="cmd in otherCommanders"
          :key="cmd"
          class="game-card__art-other"
        >
          <img
            v-if="artUrls.get(cmd)"
            :src="artUrls.get(cmd)"
            :alt="cmd"
            class="game-card__art-img game-card__art-img--gray"
            loading="lazy"
            decoding="async"
          />
          <div v-else class="game-card__art-placeholder" />
        </div>
      </div>
    </div>

    <div class="game-card__body">
      <div class="game-card__header">
        <div class="game-card__header-meta">
          <span class="game-card__date">{{ formattedDate }}</span>
          <span class="game-card__week">Week {{ game.week }}</span>
          <span v-if="gameLength" class="game-card__length" :title="gameLengthTitle">
            <svg viewBox="0 0 16 16" width="11" height="11" aria-hidden="true">
              <circle cx="8" cy="8" r="6.25" fill="none" stroke="currentColor" stroke-width="1.5" />
              <path d="M8 4.5V8l2.4 1.6" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
            {{ gameLength }}
          </span>
          <span v-if="game.paper" class="game-card__paper" role="img" aria-label="Paper game" title="Played on paper">
            <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
              <path d="M5 11.6 3.6 12 1.5 4.3l5.8-1.6.4 1.3" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" />
              <rect x="7" y="4.5" width="6.5" height="9" rx="0.8" fill="none" stroke="currentColor" stroke-width="1.3" />
            </svg>
          </span>
          <GamesGameComments v-if="game.comments?.length" :comments="game.comments" :players="game.players.map((player) => player.name)" />
          <span v-if="game.hidden" class="game-card__hidden-pill">Hidden</span>
          <span class="game-card__id">{{ game.gameId }}</span>
        </div>

        <div v-if="canManageGame" class="game-card__admin-actions">
          <input
            v-if="isEditing"
            v-model="draftDate"
            type="date"
            class="game-card__date-input"
            aria-label="Day the game started"
          />
          <input
            v-if="isEditing"
            v-model="draftTime"
            type="time"
            class="game-card__date-input game-card__date-input--time"
            aria-label="Time the game started (German time)"
            title="Start time, German time"
          />
          <button
            type="button"
            class="game-card__admin-btn"
            :disabled="saving"
            @click="toggleHidden"
          >
            {{ game.hidden ? 'Unhide' : 'Hide' }}
          </button>
          <button
            v-if="!isEditing"
            type="button"
            class="game-card__admin-btn game-card__admin-btn--primary"
            :disabled="saving"
            @click="startEditing"
          >
            Edit
          </button>
          <button
            v-else
            type="button"
            class="game-card__admin-btn game-card__admin-btn--primary"
            :disabled="saving"
            @click="saveChanges"
          >
            {{ saving ? 'Saving…' : 'Save' }}
          </button>
          <button
            v-if="isEditing"
            type="button"
            class="game-card__admin-btn"
            :disabled="saving"
            @click="cancelEditing"
          >
            Cancel
          </button>
          <button
            v-if="isEditing"
            type="button"
            class="game-card__admin-btn game-card__admin-btn--danger"
            :disabled="saving"
            @click="confirmingDelete = true"
          >
            Delete
          </button>
        </div>
      </div>

      <p v-if="editorError" class="game-card__error">{{ editorError }}</p>

      <div v-if="!isEditing" class="game-card__players">
        <div
          v-for="player in sortedPlayers"
          :key="player.name"
          class="game-card__player"
          :class="[`game-card__player--place-${player.placement}`, { 'game-card__player--highlighted': props.highlightPlayer && player.name === props.highlightPlayer }]"
        >
          <span class="game-card__placement" :title="placementLabel(player.placement)">{{ player.placement }}</span>
          <span class="game-card__name-cell">
            <span
              v-if="playerRatingAfter(player.name) !== null"
              class="game-card__player-rating"
              :title="`Player Rating after this game: ${Math.round(playerRatingAfter(player.name)!)}`"
            ><IconsPlayerRatingIcon :size="11" />{{ Math.round(playerRatingAfter(player.name)!) }}</span>
            <NuxtLink
              class="game-card__name"
              :to="`/players/${encodeURIComponent(player.name)}`"
              @mouseenter="onPlayerEnter(player.name, $event)"
              @mousemove="onMouseMove($event)"
              @mouseleave="onPlayerLeave"
            >{{ displayName(player.name) }}</NuxtLink>
            <span
              v-if="rankDelta(player.name) !== 0"
              class="game-card__rank-delta"
              :class="rankDelta(player.name) > 0 ? 'game-card__rank-delta--up' : 'game-card__rank-delta--down'"
              :title="`Rank at game time: #${rankBefore(player.name)} → #${rankAfter(player.name)}`"
            >{{ rankDelta(player.name) > 0 ? '▲' : '▼' }}{{ Math.abs(rankDelta(player.name)) }}</span>
          </span>
          <span class="game-card__commander-cell">
            <IconsTierIcon
              v-if="playerTier(player.name, player.commander)"
              :tier="playerTier(player.name, player.commander)!"
              :size="13"
              :title="getTierMeta(player.name, player.commander)?.label"
            />
            <span
              v-if="playerCommanderMmr(player.name) !== null"
              class="game-card__commander-mmr"
              :title="`Commander MMR after this game: ${fmt(playerCommanderMmr(player.name)!)}`"
            ><IconsMmrIcon :size="11" />{{ fmt(playerCommanderMmr(player.name)!) }}</span>
            <NuxtLink
              class="game-card__commander"
              @click.prevent="goToPlayerCommander(player.name, player.commander)"
              :to="`/commanders/${encodeURIComponent(player.commander)}`"
              @mouseenter="onCommanderEnter(player.name, player.commander, $event)"
              @mousemove="onMouseMove($event)"
              @mouseleave="onCommanderLeave"
            >{{ player.commander }}</NuxtLink>
          </span>
        </div>
      </div>

      <div v-else class="game-card__editor">
        <div class="game-card__editor-hint">Drag rows to reseed placements. Name, commander, and placement remain editable.</div>
        <div
          v-for="(player, index) in draftPlayers"
          :key="`${game.gameId}-edit-${index}`"
          class="game-card__editor-row"
          @dragover.prevent
          @drop="onDrop(index)"
        >
          <button
            type="button"
            class="game-card__drag-handle"
            title="Drag to reorder"
            draggable="true"
            @dragstart="onDragStart(index)"
          >
            ⋮⋮
          </button>
          <input
            v-model="player.name"
            :list="playerOptionsId"
            type="text"
            class="game-card__editor-input"
            placeholder="Player"
          />
          <input
            v-model="player.commander"
            :list="commanderOptionsId"
            type="text"
            class="game-card__editor-input game-card__editor-input--wide"
            placeholder="Commander"
          />
          <input
            v-model.number="player.placement"
            type="number"
            min="1"
            :max="draftPlayers.length"
            class="game-card__editor-input game-card__editor-input--placement"
            @change="sortDraftByPlacement"
          />
        </div>
        <datalist :id="playerOptionsId">
          <option v-for="name in props.allPlayerOptions" :key="name" :value="name" />
        </datalist>
        <datalist :id="commanderOptionsId">
          <option v-for="name in props.allCommanderOptions" :key="name" :value="name" />
        </datalist>
      </div>
    </div>
  </div>

  <Teleport to="body">
    <div
      v-if="playerHover.visible && !isEditing"
      class="floating-panel"
      :style="{ top: `${playerHover.y}px`, left: `${playerHover.x}px` }"
    >
      <GamesGameInformation
        :player-name="playerHover.name"
        :game-id="game.gameId"
      />
    </div>
  </Teleport>

  <Teleport to="body">
    <div
      v-if="commanderHover.visible && !isEditing"
      class="floating-panel"
      :style="{ top: `${commanderHover.y}px`, left: `${commanderHover.x}px` }"
    >
      <GamesCommanderMetaInformation
        :player-name="commanderHover.playerName"
        :commander-name="commanderHover.name"
      />
    </div>
  </Teleport>

  <AdminDialog
    v-if="canManageGame"
    :id="`game-delete-${game.gameId}`"
    :open="confirmingDelete"
    eyebrow="Please confirm"
    :title="`Delete game ${game.gameId}?`"
    @close="deleting || (confirmingDelete = false)"
  >
    <p class="admin-dialog__note">
      The game from {{ formattedDate }} with {{ sortedPlayers.map((player) => displayName(player.name)).join(', ') }}
      is removed from the database for good. Points, ratings and statistics are recalculated without it.
      This cannot be undone.
    </p>
    <p v-if="deleteError" class="game-card__error">{{ deleteError }}</p>
    <template #actions>
      <button type="button" class="game-card__admin-btn" :disabled="deleting" @click="confirmingDelete = false">
        Cancel
      </button>
      <button type="button" class="game-card__admin-btn game-card__admin-btn--danger" :disabled="deleting" @click="deleteGame">
        {{ deleting ? 'Deleting…' : 'Delete game' }}
      </button>
    </template>
  </AdminDialog>

</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import type { ProcessedGame, ProcessedGamePlayer } from '~/composables/useLeagueState'
import { formatGameLength, type EditableGamePlayer, type GameDocument } from '~/utils/gameTypes'
import { TIER_META, type Tier } from '~/utils/tiers'
import { getCommanderTierFromMMR } from '~/composables/useCommanderMMR'
import { formatPlayerName } from '~/utils/playerNames'
import { iconUrl } from '~/composables/usePlayerIcons'
import { LEAGUE_TIME_ZONE, leagueDayOf, leagueTimeOf } from '~/utils/timeZone'

const { displayName } = usePlayerNames()

const props = withDefaults(defineProps<{
  game: ProcessedGame
  highlightPlayer?: string | null
  highlight?: boolean
  adminRawGame?: GameDocument | null
  allPlayerOptions?: string[]
  allCommanderOptions?: string[]
  /** NIGHTMARE WEAVER (composables/unlocks/useNightmare): Ashiok's picture instead of the winning commander's art. */
  nightmare?: boolean
}>(), {
  highlightPlayer: null,
  highlight: false,
  adminRawGame: null,
  allPlayerOptions: () => [],
  allCommanderOptions: () => [],
  nightmare: false,
})

const emit = defineEmits<{
  updated: []
}>()

const { preloadCommanderImages, getCachedCommanderImage } = useImageCache()
const { gameRecords } = useLeagueState()
const { isAdmin } = useAuth()

const canManageGame = computed(() => isAdmin.value && Boolean(props.adminRawGame))
const isEditing = ref(false)
const saving = ref(false)
const editorError = ref('')
const draftDate = ref('')
const draftTime = ref('')
const draftPlayers = ref<EditableGamePlayer[]>([])
const dragIndex = ref<number | null>(null)
const confirmingDelete = ref(false)
const deleting = ref(false)
const deleteError = ref('')

watch(confirmingDelete, (open) => {
  if (open) deleteError.value = ''
})

const playerOptionsId = computed(() => `game-player-options-${props.game.gameId}`)
const commanderOptionsId = computed(() => `game-commander-options-${props.game.gameId}`)

watch(
  () => props.adminRawGame,
  () => {
    resetDraft()
  },
  { immediate: true },
)

// Only games played on the online table know how long they took.
const gameLength = computed(() => props.game.lengthMs != null ? formatGameLength(props.game.lengthMs) : '')
const gameLengthTitle = computed(() => {
  const turns = props.game.turns
  return `Played on the online table: ${gameLength.value}${turns ? `, ${turns} turns` : ''}`
})

const formattedDate = computed(() =>
  new Date(props.game.date).toLocaleDateString('de-DE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    // The day the game counts for, whatever the zone of the device.
    timeZone: LEAGUE_TIME_ZONE,
  }),
)

const sortedPlayers = computed(() =>
  [...props.game.players]
    .map((player) => ({
      ...player,
      name: formatPlayerName(player.name),
    }))
    .sort((a, b) => a.placement - b.placement),
)

function placementLabel(p: number) {
  const suffix = p === 1 ? 'st' : p === 2 ? 'nd' : p === 3 ? 'rd' : 'th'
  return `${p}${suffix} place`
}

function goToPlayerCommander(playerName: string, commanderName: string) {
  return navigateTo({
    path: '/players/' + encodeURIComponent(playerName),
    hash: '#commander-' + commanderName.trim().toLowerCase().replace(/[\s,]+/g, ''),
  })
}

function playerTier(playerName: string, commander: string): Tier | null {
  const mmr = gameRecords.value[playerName]?.[props.game.gameId]?.commanderMMRAfter
  if (mmr == null) return null
  return getCommanderTierFromMMR(mmr) as Tier
}

function getTierMeta(playerName: string, commander: string) {
  const tier = playerTier(playerName, commander)
  return tier ? TIER_META[tier] : null
}

function playerCommanderMmr(playerName: string): number | null {
  return gameRecords.value[playerName]?.[props.game.gameId]?.commanderMMRAfter ?? null
}

function playerRatingAfter(playerName: string): number | null {
  return gameRecords.value[playerName]?.[props.game.gameId]?.ratingAfter ?? null
}

const winnerCommander = computed(
  () => (sortedPlayers.value[0] as ProcessedGamePlayer | undefined)?.commander ?? '',
)

const otherCommanders = computed(() => {
  const seen = new Set([winnerCommander.value])
  const result: string[] = []
  for (const player of sortedPlayers.value.slice(1)) {
    if (!seen.has(player.commander)) {
      seen.add(player.commander)
      result.push(player.commander)
    }
  }
  return result
})

const artUrls = ref(new Map<string, string>())
const winnerArt = computed(() => (props.nightmare ? iconUrl('ashiok') : artUrls.value.get(winnerCommander.value)) || '')

watch(
  () => [winnerCommander.value, ...otherCommanders.value],
  async (commanders) => {
    const names = commanders.filter(Boolean)
    const readArtUrls = () => new Map(names.map((name) => [name, getCachedCommanderImage(name, 'art_crop') ?? '']))

    // Show already-known art immediately (no flicker when the list remounts).
    artUrls.value = readArtUrls()
    if (names.every((name) => artUrls.value.get(name))) return

    await preloadCommanderImages(names, ['art_crop'])
    artUrls.value = readArtUrls()
  },
  { immediate: true },
)

const OFFSET_X = 16
const OFFSET_Y = 16

function calcPosition(e: MouseEvent, width: number, height: number) {
  let x = e.clientX + OFFSET_X
  let y = e.clientY + OFFSET_Y
  if (x + width > window.innerWidth) x = e.clientX - width - OFFSET_X
  if (y + height > window.innerHeight) y = e.clientY - height - OFFSET_Y
  return { x: x + window.scrollX, y: y + window.scrollY }
}

function onMouseMove(e: MouseEvent) {
  if (playerHover.visible) {
    const pos = calcPosition(e, 260, 320)
    playerHover.x = pos.x
    playerHover.y = pos.y
  }
  if (commanderHover.visible) {
    const pos = calcPosition(e, 240, 380)
    commanderHover.x = pos.x
    commanderHover.y = pos.y
  }
}

const playerHover = reactive({ visible: false, name: '', x: 0, y: 0 })

function onPlayerEnter(name: string, e: MouseEvent) {
  playerHover.name = name
  playerHover.visible = true
  const pos = calcPosition(e, 260, 320)
  playerHover.x = pos.x
  playerHover.y = pos.y
}

function onPlayerLeave() {
  playerHover.visible = false
}

const commanderHover = reactive({
  visible: false,
  playerName: '',
  name: '',
  x: 0,
  y: 0,
})

function onCommanderEnter(playerName: string, commanderName: string, e: MouseEvent) {
  commanderHover.playerName = playerName
  commanderHover.name = commanderName
  commanderHover.visible = true
  const pos = calcPosition(e, 240, 380)
  commanderHover.x = pos.x
  commanderHover.y = pos.y
}

function onCommanderLeave() {
  commanderHover.visible = false
}

function rankBefore(playerName: string): number {
  return gameRecords.value[playerName]?.[props.game.gameId]?.rankBefore ?? 0
}

function rankAfter(playerName: string): number {
  return gameRecords.value[playerName]?.[props.game.gameId]?.rankAfter ?? 0
}

function rankDelta(playerName: string): number {
  const before = rankBefore(playerName)
  const after = rankAfter(playerName)
  if (!before || !after) return 0
  return before - after
}

function resetDraft() {
  // The day and time the game started, in German time.
  const startedAt = props.adminRawGame?.date ?? props.game.date
  draftDate.value = leagueDayOf(startedAt)
  draftTime.value = leagueTimeOf(startedAt)
  draftPlayers.value = [...(props.adminRawGame?.players ?? props.game.players)]
    .map((player) => ({
      name: formatPlayerName(player.name),
      commander: player.commander,
      placement: player.placement,
      eliminations: player.eliminations ?? null,
      commanderCasts: player.commanderCasts ?? null,
    }))
    .sort((a, b) => a.placement - b.placement)
  editorError.value = ''
  dragIndex.value = null
}

function startEditing() {
  resetDraft()
  isEditing.value = true
}

function cancelEditing() {
  isEditing.value = false
  resetDraft()
}

function sortDraftByPlacement() {
  draftPlayers.value = [...draftPlayers.value].sort((a, b) => a.placement - b.placement)
}

function onDragStart(index: number) {
  dragIndex.value = index
}

function onDrop(index: number) {
  if (dragIndex.value === null || dragIndex.value === index) return

  const nextPlayers = [...draftPlayers.value]
  const [moved] = nextPlayers.splice(dragIndex.value, 1)
  if (!moved) return
  nextPlayers.splice(index, 0, moved)
  draftPlayers.value = nextPlayers.map((player, playerIndex) => ({
    ...player,
    placement: playerIndex + 1,
  }))
  dragIndex.value = null
}

async function toggleHidden() {
  if (!props.adminRawGame || saving.value) return

  saving.value = true
  editorError.value = ''

  try {
    await $fetch(`/api/games/${encodeURIComponent(props.game.gameId)}`, {
      method: 'PUT',
      body: { hidden: !props.game.hidden },
    })
    emit('updated')
  } catch (error: any) {
    editorError.value = error?.data?.statusMessage ?? 'Failed to update game visibility.'
  } finally {
    saving.value = false
  }
}

async function saveChanges() {
  if (!props.adminRawGame || saving.value) return

  saving.value = true
  editorError.value = ''

  try {
    await $fetch(`/api/games/${encodeURIComponent(props.game.gameId)}`, {
      method: 'PUT',
      body: {
        date: draftDate.value,
        time: draftTime.value,
        players: draftPlayers.value.map((player) => ({
          name: player.name.trim(),
          commander: player.commander.trim(),
          placement: player.placement,
          eliminations: player.eliminations,
          commanderCasts: player.commanderCasts,
        })),
      },
    })
    isEditing.value = false
    emit('updated')
  } catch (error: any) {
    editorError.value = error?.data?.statusMessage ?? 'Failed to save game.'
  } finally {
    saving.value = false
  }
}

async function deleteGame() {
  if (!props.adminRawGame || deleting.value) return

  deleting.value = true
  deleteError.value = ''

  try {
    await $fetch(`/api/games/${encodeURIComponent(props.game.gameId)}`, { method: 'DELETE' })
    confirmingDelete.value = false
    isEditing.value = false
    emit('updated')
  } catch (error: any) {
    deleteError.value = error?.data?.statusMessage ?? 'Failed to delete game.'
  } finally {
    deleting.value = false
  }
}

function fmt(n: number): string {
  if (n === 0) return '0'
  return n % 1 === 0 ? String(n) : n.toFixed(3).replace(/\.?0+$/, '')
}
</script>

<style lang="scss" scoped>
.game-card {
  position: relative;
  display: flex;
  min-height: 190px;
  background: #050404;
  box-shadow: $shadow-md;
  overflow: hidden;
  isolation: isolate;
  transition: box-shadow $transition-base;

  // Gilt strip along the top edge, shown on hover / highlight.
  &::before {
    content: '';
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    z-index: 4;
    height: 2px;
    background: linear-gradient(90deg, transparent, rgba($color-accent, 0.75) 20%, $color-accent-light 50%, rgba($color-accent, 0.75) 80%, transparent);
    opacity: 0;
    pointer-events: none;
    transition: opacity $transition-base;
  }

  &:hover {
    box-shadow: 0 20px 40px -18px rgba(0, 0, 0, 0.95);

    &::before {
      opacity: 1;
    }
  }

  &--hidden {
    opacity: 0.62;

    .game-card__art {
      filter: grayscale(0.7);
    }
  }

  &--editing::before,
  &--highlighted::before {
    opacity: 1;
  }

  &--editing {
    box-shadow: 0 0 0 1px rgba($color-primary-light, 0.5), $shadow-md;
  }

  &--highlighted {
    box-shadow: 0 0 0 1px rgba($color-accent, 0.7), 0 0 26px -6px rgba($color-accent, 0.5);
  }

  // ── Backdrop: winner art drawn faintly behind the body ──────────────────
  &__backdrop {
    position: absolute;
    inset: 0;
    z-index: -1;
    background:
      radial-gradient(60% 90% at 85% 10%, rgba($color-primary-dark, 0.28), transparent 70%),
      #050404;

    &::after {
      content: '';
      position: absolute;
      inset: 0;
      background:
        linear-gradient(90deg, rgba(5, 4, 4, 0.98) 0%, rgba(5, 4, 4, 0.88) 45%, rgba(5, 4, 4, 0.7) 75%, rgba(5, 4, 4, 0.88) 100%),
        linear-gradient(180deg, rgba(5, 4, 4, 0.2) 0%, rgba(5, 4, 4, 0.85) 100%);
    }
  }

  &__backdrop-art {
    position: absolute;
    top: 0;
    right: 0;
    width: 55%;
    height: 100%;
    object-fit: cover;
    object-position: center 25%;
    filter: saturate(0.7) contrast(1.1) brightness(0.75);
    opacity: 0.5;
    mask-image: linear-gradient(90deg, transparent 0%, #000 55%);
  }

  // ── Commander art (left column) ─────────────────────────────────────────
  &__art {
    flex-shrink: 0;
    width: 150px;
    display: flex;
    flex-direction: column;
    background: #0b0908;
    border-right: 1px solid rgba($color-accent, 0.18);
  }

  &__art-winner {
    position: relative;
    flex: 1;
    min-height: 120px;
    overflow: hidden;

    // Darken the lower edge so it melts into the strip below.
    &::after {
      content: '';
      position: absolute;
      inset: 0;
      pointer-events: none;
      background:
        radial-gradient(120% 55% at 30% 105%, rgba($color-accent, 0.22), transparent 70%),
        linear-gradient(180deg, transparent 55%, rgba(5, 4, 4, 0.75) 100%);
    }

    .game-card__art-img {
      position: absolute;
      inset: 0;
      transition: transform 0.6s ease;
    }
  }

  &:hover &__art-winner .game-card__art-img {
    transform: scale(1.05);
  }

  &__art-others {
    display: flex;
    gap: 1px;
    height: 46px;
    border-top: 1px solid rgba($color-accent, 0.25);
    background: rgba($color-accent, 0.12);
  }

  &__art-other {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    background: #0b0908;
  }

  &__art-img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: center 20%;
    filter: saturate(0.95) contrast(1.05);

    &--gray {
      filter: grayscale(85%) brightness(0.6);
      transition: filter $transition-base;
    }
  }

  &:hover &__art-img--gray {
    filter: grayscale(40%) brightness(0.8);
  }

  &__art-placeholder {
    width: 100%;
    height: 100%;
    background: linear-gradient(160deg, #1a1714, #080707);
  }

  // ── Body ────────────────────────────────────────────────────────────────
  &__body {
    flex: 1;
    min-width: 0;
    padding: $spacing-3 $spacing-4 $spacing-4;
  }

  &__header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: $spacing-3;
    margin-bottom: $spacing-2;
    padding-bottom: $spacing-2;
    border-bottom: 1px solid rgba($color-accent, 0.16);
  }

  &__header-meta {
    display: flex;
    align-items: center;
    gap: $spacing-2 $spacing-3;
    flex-wrap: wrap;
    min-width: 0;
  }

  &__date {
    font-family: $font-family-display;
    font-size: 1rem;
    font-weight: $font-weight-semibold;
    letter-spacing: 0.06em;
    font-variant-numeric: tabular-nums;
    color: $color-accent;
  }

  &__week,
  &__hidden-pill {
    padding: 2px 7px;
    border: 1px solid rgba($color-accent, 0.28);
    background: rgba(5, 4, 4, 0.7);
    @include ui-label(0.58rem);
    letter-spacing: 0.18em;
    color: $color-text-muted;
  }

  // Blood-red plate with gilt lettering, like the major buttons.
  &__week {
    border-color: rgba($color-primary-light, 0.45);
    background: linear-gradient(180deg, #7a0b0b, #4a0606);
    color: $color-accent;
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.08);
  }

  &__hidden-pill {
    border-color: rgba($color-danger, 0.5);
    color: #f18a8a;
  }

  // Quiet next to the week plate: the time a game played on the online table took.
  &__length {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-size: 0.78rem;
    font-variant-numeric: tabular-nums;
    letter-spacing: 0.04em;
    color: $color-text-muted;
    cursor: default;

    svg {
      flex-shrink: 0;
      color: rgba($color-accent, 0.75);
    }
  }

  // Two cards: the game was played on paper and entered by hand.
  &__paper {
    display: inline-flex;
    align-items: center;
    color: rgba($color-accent, 0.75);
    cursor: default;
  }

  &__id {
    font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace;
    font-size: 0.66rem;
    color: rgba($color-text-muted, 0.6);
  }

  &__admin-actions {
    display: flex;
    align-items: center;
    gap: 4px;
    flex-wrap: wrap;
    justify-content: flex-end;
    flex-shrink: 0;
  }

  &__admin-btn {
    padding: 5px 10px;
    border: 1px solid $border-color-strong;
    border-radius: 0;
    background: $color-bg-sunken;
    color: $color-text-muted;
    @include ui-label(0.6rem);
    cursor: pointer;
    transition: color $transition-fast, border-color $transition-fast;

    &:hover:not(:disabled) {
      color: $color-accent-light;
      border-color: $color-accent;
    }

    &:disabled {
      opacity: 0.55;
      cursor: not-allowed;
    }

    &--primary {
      @include button-minor(0.6rem);
      padding: 5px 12px;
    }

    // Same red as the game list's "Clear all games" tool.
    &--danger {
      border-color: rgba($color-danger, 0.55);
      color: #f18a8a;

      &:hover:not(:disabled) {
        color: #fff;
        border-color: $color-danger;
        background: rgba($color-danger, 0.2);
      }
    }
  }

  &__date-input,
  &__editor-input {
    appearance: none;
    min-width: 0;
    padding: 6px 9px;
    border: 1px solid rgba($color-accent, 0.22);
    border-radius: 0;
    background: rgba(5, 4, 4, 0.9);
    color: $color-text;
    font: inherit;
    font-size: $font-size-sm;
    transition: border-color $transition-fast;

    &:focus-visible {
      outline: none;
      border-color: rgba($color-accent, 0.6);
    }
  }

  &__date-input {
    width: 150px;
    padding-block: 4px;
    color-scheme: dark;

    &--time { width: 100px; }
  }

  &__error {
    margin: 0 0 $spacing-3;
    padding: $spacing-1 $spacing-3;
    box-shadow: inset 3px 0 0 $color-danger;
    color: #f18a8a;
    font-size: $font-size-xs;
    font-weight: $font-weight-semibold;
  }

  // ── Player rows ─────────────────────────────────────────────────────────
  &__players {
    display: flex;
    flex-direction: column;
  }

  &__player {
    --metal: transparent;

    display: grid;
    grid-template-columns: 1.75rem minmax(9rem, 14rem) minmax(0, 1fr);
    align-items: center;
    gap: $spacing-3;
    padding: 5px $spacing-2;
    border-bottom: 1px solid rgba($border-color, 0.7);
    font-size: $font-size-sm;
    transition: background $transition-fast;

    &:last-child {
      border-bottom: 0;
    }

    &:hover {
      background: linear-gradient(90deg, rgba($color-accent, 0.08), rgba($color-accent, 0.01));
    }

    &--place-1 {
      --metal: #f3cd8a;
      background: linear-gradient(90deg, rgba($color-accent, 0.1), transparent 70%);

      .game-card__name {
        color: $color-accent-light;
      }
    }

    &--place-2 { --metal: #e6e8ec; }
    &--place-3 { --metal: #e9a774; }

    // Player picked in the page filter: gilt bar on the left.
    &--highlighted,
    &--highlighted:hover {
      background: linear-gradient(90deg, rgba($color-accent, 0.16), rgba($color-accent, 0.02));
      box-shadow: inset 3px 0 0 $color-accent;
    }
  }

  &__placement {
    font-family: $font-family-display;
    font-size: 1.05rem;
    font-weight: $font-weight-semibold;
    line-height: 1;
    text-align: center;
    font-variant-numeric: tabular-nums;
    color: $color-text-muted;
  }

  &__player--place-1 &__placement,
  &__player--place-2 &__placement,
  &__player--place-3 &__placement {
    color: var(--metal);
  }

  &__name-cell {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    overflow: hidden;
  }

  &__name {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-family: $font-family-display;
    font-size: 0.88rem;
    font-weight: $font-weight-semibold;
    letter-spacing: 0.05em;
    text-transform: uppercase;
    color: $color-text;
    text-decoration: none;
    transition: color $transition-fast;

    &:hover {
      color: $color-accent-light;
    }
  }

  &__player-rating {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    flex-shrink: 0;
    min-width: 2.6rem;
    color: $color-primary-light;
    font-size: $font-size-xs;
    font-weight: $font-weight-semibold;
    font-variant-numeric: tabular-nums;
  }

  &__rank-delta {
    flex-shrink: 0;
    font-size: 0.62rem;
    font-weight: $font-weight-semibold;
    line-height: 1;
    font-variant-numeric: tabular-nums;

    &--up { color: #72d6a2; }
    &--down { color: #f18a8a; }
  }

  &__commander-cell {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
  }

  &__commander-mmr {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    flex-shrink: 0;
    color: $color-mmr;
    font-size: 0.68rem;
    font-weight: $font-weight-semibold;
    letter-spacing: 0.04em;
    font-variant-numeric: tabular-nums;
  }

  &__commander {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: rgba($color-text, 0.88);
    font-size: $font-size-sm;
    text-decoration: none;
    transition: color $transition-fast;

    &:hover {
      color: $color-accent-light;
      text-decoration: underline dotted rgba($color-accent, 0.6);
      text-underline-offset: 0.2em;
    }
  }

  // ── Editor ──────────────────────────────────────────────────────────────
  &__editor {
    display: flex;
    flex-direction: column;
    gap: 1px;
  }

  &__editor-hint {
    margin-bottom: $spacing-2;
    @include ui-label(0.6rem);
    letter-spacing: 0.14em;
    color: $color-text-muted;
  }

  &__editor-row {
    display: grid;
    grid-template-columns: 34px minmax(120px, 1fr) minmax(180px, 1.4fr) 70px;
    gap: $spacing-2;
    align-items: center;
    padding: $spacing-2;
    background: rgba(255, 255, 255, 0.015);
  }

  &__drag-handle {
    appearance: none;
    height: 32px;
    border: 1px dashed rgba($color-accent, 0.3);
    border-radius: 0;
    background: transparent;
    color: $color-accent;
    font-size: 15px;
    line-height: 1;
    cursor: grab;

    &:hover {
      border-color: rgba($color-accent, 0.7);
    }
  }

  &__editor-input--placement {
    text-align: center;
  }
}

@media (max-width: $breakpoint-sm) {
  .game-card {
    &__art {
      width: 92px;
    }

    &__art-others {
      height: 36px;
    }

    &__body {
      padding: $spacing-2 $spacing-3 $spacing-3;
    }

    &__player {
      grid-template-columns: 1.4rem minmax(0, 1fr);
      gap: 2px $spacing-2;
    }

    // Commander moves under the name on narrow screens.
    &__commander-cell {
      grid-column: 2;
    }

    &__header {
      flex-direction: column;
      align-items: flex-start;
    }

    &__admin-actions {
      width: 100%;
      justify-content: flex-start;
    }

    &__editor-row {
      grid-template-columns: 32px 1fr;
    }

    &__editor-input--wide,
    &__editor-input--placement {
      grid-column: 2;
    }
  }
}

@media (max-width: 400px) {
  .game-card {
    flex-direction: column;

    &__art {
      width: 100%;
      flex-direction: row;
      height: 80px;
      border-right: 0;
      border-bottom: 1px solid rgba($color-accent, 0.18);
    }

    &__art-winner {
      min-height: 0;
    }

    &__art-others {
      flex-direction: column;
      width: 60px;
      height: 100%;
      border-top: 0;
      border-left: 1px solid rgba($color-accent, 0.25);
    }
  }
}
</style>

<style lang="scss">
.floating-panel {
  position: absolute;
  z-index: 9999;
  pointer-events: none;
}

.card-preview__img {
  width: 245px;
  border-radius: 12px;
  display: block;
  filter: drop-shadow(0 8px 24px rgba(0, 0, 0, 0.8));
}
</style>
