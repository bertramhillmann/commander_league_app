<template>
  <div class="admin-task">
    <p v-if="loading" class="admin-task__note">Loading…</p>
    <template v-else-if="item?.length">
      <p class="admin-task__note">Newest first. Foil is only allowed for cards a player owns in foil: ask for proof, and they get a missive to show the card in person.</p>
      <ul class="admin-task__list">
        <li v-for="foil in item" :key="`${foil.player}\n${foil.card}`" class="foils-task__row">
          <span class="foils-task__date">{{ foil.foilAt ? formatDay(leagueDayOf(new Date(foil.foilAt))) : 'No date' }}</span>
          <span class="foils-task__card">
            <span class="foils-task__player">{{ displayName(foil.player) }}</span>
            <span><template v-if="foil.copies > 1">{{ foil.copies }}× </template><GamesGameCommentText :text="`[${foil.card}]`" /></span>
            <small v-if="foil.requestedAt" class="foils-task__asked">Proof asked {{ formatDay(leagueDayOf(new Date(foil.requestedAt))) }}</small>
          </span>
          <button
            type="button"
            class="admin-task__btn admin-task__btn--small"
            :class="{ 'admin-task__btn--primary': !foil.requestedAt }"
            :disabled="Boolean(busy)"
            :aria-label="`Ask ${displayName(foil.player)} for proof of their foil ${foil.card}`"
            @click="requestProof(foil)"
          >
            {{ busy === rowKey(foil) ? 'Asking…' : foil.requestedAt ? 'Ask again' : 'Request proof' }}
          </button>
        </li>
      </ul>
    </template>
    <p v-else-if="!error" class="admin-task__note">No player has marked a card as foil.</p>

    <p v-if="error" class="admin-task__error" role="alert">{{ error }}</p>
  </div>
</template>

<script setup lang="ts">
import type { AdminTask, FoilRecord } from '~/utils/adminTasks'
import { formatDay } from '~/utils/leagueTimeline'
import { leagueDayOf } from '~/utils/timeZone'

const props = defineProps<{ task: Extract<AdminTask, { kind: 'foils' }> }>()
const emit = defineEmits<{ changed: [task: AdminTask], done: [task: AdminTask, text: string] }>()

const { displayName } = usePlayerNames()

const { item, loading, busy, error, run } = useAdminTask<FoilRecord[]>(async () =>
  (await $fetch<{ foils: FoilRecord[] }>('/api/admin/foils')).foils)

const rowKey = (foil: FoilRecord) => `${foil.player}\n${foil.card}`

async function requestProof(foil: FoilRecord) {
  let requestedAt = ''
  const sent = await run(rowKey(foil), async () => {
    requestedAt = (await $fetch<{ requestedAt: string }>('/api/admin/foils/request', {
      method: 'POST',
      body: { player: foil.player, card: foil.card },
    })).requestedAt
  })
  if (!sent || !item.value) return
  item.value = item.value.map((entry) => (rowKey(entry) === rowKey(foil) ? { ...entry, requestedAt } : entry))
  emit('changed', props.task)
}
</script>

<style lang="scss" scoped>
.foils-task__row {
  display: grid;
  grid-template-columns: 6.5rem minmax(0, 1fr) auto;
  align-items: center;
  gap: $spacing-3;
}

.foils-task__date {
  color: $color-text-muted;
  font-size: $font-size-sm;
  font-variant-numeric: tabular-nums;
}

.foils-task__card {
  display: grid;
  min-width: 0;
  overflow-wrap: anywhere;
}

.foils-task__player {
  color: $color-accent-light;
  font-size: $font-size-sm;
  font-weight: $font-weight-semibold;
}

.foils-task__asked {
  color: $color-text-muted;
  font-size: $font-size-xs;
}

@media (max-width: $breakpoint-sm) {
  .foils-task__row {
    grid-template-columns: minmax(0, 1fr) auto;
  }

  .foils-task__date {
    grid-column: 1 / -1;
  }
}
</style>
