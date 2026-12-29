<template>
  <!-- Paper games players entered: they do not count until an admin approves them. -->
  <section class="pending-games" aria-labelledby="pending-games-title">
    <h2 id="pending-games-title" class="pending-games__title">
      Waits for approval <span>{{ games.length }}</span>
    </h2>

    <article v-for="game in games" :key="game.id" class="pending-game">
      <header class="pending-game__head">
        <span class="pending-game__chip">Waits for approval</span>
        <time :datetime="game.date">{{ whenOf(game) }}</time>
        <GamesGameComments v-if="game.comments.length" :comments="game.comments" :players="game.players.map((player) => player.name)" />
        <span class="pending-game__by">Entered by {{ displayName(game.submittedBy) }}</span>
      </header>

      <ol class="pending-game__players">
        <li v-for="player in byPlace(game)" :key="player.name">
          <strong>{{ player.placement }}.</strong>
          <span>
            {{ displayName(player.name) }} <em>{{ player.commander }}</em>
            <small v-if="detailsOf(player)">{{ detailsOf(player) }}</small>
          </span>
        </li>
      </ol>

      <div v-if="isAdmin || isOwn(game)" class="pending-game__actions">
        <button v-if="isOwn(game)" type="button" class="pending-game__btn" :disabled="Boolean(busyId)" @click="withdraw(game)">Withdraw</button>
        <template v-if="isAdmin">
          <button type="button" class="pending-game__btn pending-game__btn--danger" :disabled="Boolean(busyId)" @click="decline(game)">Decline</button>
          <button type="button" class="pending-game__btn pending-game__btn--primary" :disabled="Boolean(busyId)" @click="approve(game)">
            {{ busyId === game.id ? 'Saving…' : 'Approve' }}
          </button>
        </template>
      </div>
      <p v-if="failed?.id === game.id" class="pending-game__error" role="alert">{{ failed.message }}</p>
    </article>
  </section>
</template>

<script setup lang="ts">
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import type { PendingGameEntry } from '~/utils/gameTypes'
import { formatDay } from '~/utils/leagueTimeline'
import { leagueDayOf, leagueTimeOf } from '~/utils/timeZone'

defineProps<{ games: PendingGameEntry[] }>()
/** approved: a new league game exists now. */
const emit = defineEmits<{ decided: [approved: boolean] }>()

const { user, isAdmin } = useAuth()
const { displayName } = usePlayerNames()
const { askConfirm } = useConfirmDialog()

const isOwn = (game: PendingGameEntry) => normalizeDeckIdentityKey(game.submittedBy) === normalizeDeckIdentityKey(user.value ?? '')
const byPlace = (game: PendingGameEntry) => [...game.players].sort((left, right) => left.placement - right.placement)
const whenOf = (game: PendingGameEntry) => `${formatDay(leagueDayOf(game.date))}, ${leagueTimeOf(game.date)}`

/** "eliminated by Franz · commander cast 3×" */
function detailsOf(player: PendingGameEntry['players'][number]) {
  return [
    player.eliminatedBy ? `eliminated by ${displayName(player.eliminatedBy)}` : '',
    player.commanderCasts !== null ? `commander cast ${player.commanderCasts}×` : '',
  ].filter(Boolean).join(' · ')
}

const busyId = ref('')
const failed = ref<{ id: string, message: string } | null>(null)

async function run(game: PendingGameEntry, request: () => Promise<unknown>, approved = false) {
  if (busyId.value) return
  busyId.value = game.id
  failed.value = null
  try {
    await request()
    emit('decided', approved)
  } catch (error: any) {
    failed.value = { id: game.id, message: error?.data?.statusMessage ?? 'That did not work. Try again.' }
    // Someone else decided it meanwhile: load what is still waiting.
    if (error?.statusCode === 409) emit('decided', true)
  } finally {
    busyId.value = ''
  }
}

const decide = (game: PendingGameEntry, action: 'approve' | 'decline') =>
  $fetch(`/api/games/pending/${game.id}`, { method: 'PUT', body: { action } })

function approve(game: PendingGameEntry) {
  return run(game, () => decide(game, 'approve'), true)
}

async function decline(game: PendingGameEntry) {
  if (await askConfirm({
    title: 'Decline this game?',
    message: `The game ${displayName(game.submittedBy)} entered is removed and never counts. They are told about it.`,
    confirmLabel: 'Decline',
    danger: true,
  })) await run(game, () => decide(game, 'decline'))
}

async function withdraw(game: PendingGameEntry) {
  if (await askConfirm({
    title: 'Withdraw this game?',
    message: 'It is removed without counting. You can enter it again.',
    confirmLabel: 'Withdraw',
    danger: true,
  })) await run(game, () => $fetch(`/api/games/pending/${game.id}`, { method: 'DELETE' }))
}
</script>

<style lang="scss" scoped>
.pending-games {
  display: grid;
  gap: $spacing-3;
}

.pending-games__title {
  margin: 0;
  @include ui-label(0.78rem);
  color: $color-warning;
  letter-spacing: 0.22em;

  span { color: $color-text-muted; }
}

.pending-game {
  display: grid;
  gap: $spacing-3;
  padding: $spacing-3 $spacing-4;
  border: 1px dashed rgba($color-warning, 0.45);
  background: rgba(5, 4, 4, 0.75);
}

.pending-game__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: $spacing-2 $spacing-3;
  color: $color-text-muted;
  font-size: $font-size-sm;
}

.pending-game__chip {
  padding: 1px 7px;
  border: 1px solid rgba($color-warning, 0.6);
  @include ui-label(0.6rem);
  color: $color-warning;
}

.pending-game__by { margin-left: auto; }

.pending-game__players {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 17rem), 1fr));
  gap: $spacing-2 $spacing-4;
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: $font-size-sm;

  li {
    display: flex;
    gap: $spacing-2;
  }

  strong { color: $color-accent; }

  em {
    color: $color-text-muted;
    font-style: normal;
  }

  small {
    display: block;
    color: $color-text-muted;
    font-size: $font-size-xs;
  }
}

.pending-game__actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: $spacing-2;
}

.pending-game__btn {
  padding: 6px $spacing-3;
  border: 1px solid $border-color-strong;
  background: $color-bg-sunken;
  @include ui-label(0.66rem);
  color: $color-text-muted;
  cursor: var(--cursor-pointer, pointer);

  &:hover:not(:disabled) { border-color: $color-accent; color: $color-accent-light; }
  &:disabled { opacity: 0.5; cursor: var(--cursor-disabled, not-allowed); }

  &--primary { border-color: rgba($color-accent, 0.6); color: $color-accent; }
  &--danger { border-color: rgba($color-danger, 0.5); color: $color-danger; }
}

.pending-game__error {
  margin: 0;
  color: $color-danger;
  font-size: $font-size-sm;
}
</style>
