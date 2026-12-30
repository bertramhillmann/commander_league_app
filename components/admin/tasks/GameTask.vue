<template>
  <div class="admin-task">
    <p v-if="loading" class="admin-task__note">Loading…</p>
    <template v-else-if="item">
      <p class="admin-task__lead">{{ formatDay(leagueDayOf(item.date)) }}, {{ leagueTimeOf(item.date) }}</p>
      <ol class="admin-task__list">
        <li v-for="player in players" :key="player.name" class="game-task__player">
          <strong class="game-task__place">{{ player.placement }}.</strong>
          <span>
            {{ displayName(player.name) }} <span class="admin-task__note">{{ player.commander }}</span>
            <small v-if="detailsOf(player)" class="game-task__details">{{ detailsOf(player) }}</small>
          </span>
        </li>
      </ol>
      <p v-for="(comment, index) in item.comments" :key="index" class="admin-task__note">
        {{ displayName(comment.author) }}: <GamesGameCommentText :text="comment.text" :players="item.players.map((player) => player.name)" />
      </p>
    </template>
    <p v-else-if="!error" class="admin-task__note">This game was decided or withdrawn already.</p>

    <p v-if="error" class="admin-task__error" role="alert">{{ error }}</p>
    <div v-if="item" class="admin-task__actions">
      <button type="button" class="admin-task__btn" :disabled="Boolean(busy)" @click="decline">{{ busy === 'decline' ? 'Declining…' : 'Decline' }}</button>
      <button type="button" class="admin-task__btn admin-task__btn--primary" :disabled="Boolean(busy)" @click="decide('approve')">{{ busy === 'approve' ? 'Saving…' : 'Approve' }}</button>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { AdminTask, AdminTaskWithId } from '~/utils/adminTasks'
import type { PendingGameEntry } from '~/utils/gameTypes'
import { formatDay } from '~/utils/leagueTimeline'
import { leagueDayOf, leagueTimeOf } from '~/utils/timeZone'

const props = defineProps<{ task: AdminTaskWithId }>()
const emit = defineEmits<{ changed: [task: AdminTask], done: [task: AdminTask, text: string] }>()

const { displayName } = usePlayerNames()
const { byPlace, detailsOf, decideGame, confirmDecline } = usePendingGameReview()
const leagueState = useLeagueState()

const { item, loading, busy, error, run } = useAdminTask(async () =>
  (await $fetch<PendingGameEntry[]>('/api/games/pending')).find((game) => game.id === props.task.id))
const players = computed(() => (item.value ? byPlace(item.value) : []))

async function decide(action: 'approve' | 'decline') {
  const saved = await run(action, () => decideGame(props.task.id, action))
  if (!saved) return
  // It is a league game now: work the league out again.
  if (action === 'approve' && leagueState.loaded.value) void leagueState.refresh()
  emit('done', props.task, action === 'approve' ? 'Approved: the game counts now.' : 'Declined: the game is removed and never counts.')
}

async function decline() {
  if (await confirmDecline(props.task.player)) await decide('decline')
}
</script>

<style lang="scss" scoped>
.game-task__player {
  display: flex;
  gap: $spacing-2;
}

.game-task__place {
  color: $color-accent;
}

.game-task__details {
  display: block;
  color: $color-text-muted;
  font-size: $font-size-xs;
}
</style>
