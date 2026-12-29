<template>
  <div class="admin-task">
    <p v-if="loading" class="admin-task__note">Loading…</p>
    <template v-else-if="item">
      <p class="admin-task__lead">{{ item.name || 'Looster' }}</p>
      <p class="admin-task__note">
        {{ [item.set_name || item.set.toUpperCase(), item.date && formatDay(item.date), `${formatLoosterPoints(item.cost)} L-Points`].filter(Boolean).join(' · ') }}
      </p>
      <p class="admin-task__warning">{{ displayName(item.witness?.player) }} declined to confirm it as its witness.</p>
      <p v-if="item.cards.length">
        <template v-for="(card, index) in item.cards" :key="index"><template v-if="index">, </template><GamesGameCommentText :text="`[${card}]`" /></template>
      </p>
      <p class="admin-task__note">
        {{ item.cards.length ? `Once you confirm it, its ${item.cards.length === 1 ? 'card joins' : `${item.cards.length} cards join`} ${name}'s cardpool.` : `It has no cards yet. Once you confirm it, ${name} can add them.` }}
      </p>
    </template>
    <p v-else-if="!error" class="admin-task__note">This Looster is confirmed or gone already.</p>

    <p v-if="error" class="admin-task__error" role="alert">{{ error }}</p>
    <div v-if="item" class="admin-task__actions">
      <button type="button" class="admin-task__btn admin-task__btn--primary" :disabled="Boolean(busy)" @click="confirm">{{ busy ? 'Confirming…' : 'Confirm Looster' }}</button>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { AdminTask, AdminTaskWithId } from '~/utils/adminTasks'
import { formatDay } from '~/utils/leagueTimeline'
import { formatLoosterPoints } from '~/utils/loosterPoints'
import type { LoosterPurchaseRecord } from '~/utils/loosterPurchases'

const props = defineProps<{ task: AdminTaskWithId }>()
const emit = defineEmits<{ changed: [task: AdminTask], done: [task: AdminTask, text: string] }>()

const { displayName } = usePlayerNames()
const { refreshPendingLoosters } = usePendingLoosters()
const name = computed(() => displayName(props.task.player))

const { item, loading, busy, error, run } = useAdminTask(async () =>
  (await $fetch<{ purchases: LoosterPurchaseRecord[] }>('/api/purchases/pending')).purchases.find((purchase) => purchase.id === props.task.id))

async function confirm() {
  const purchase = item.value
  if (!purchase) return
  const saved = await run('confirm', () => $fetch(`/api/players/${encodeURIComponent(purchase.playerName)}/purchases/${encodeURIComponent(purchase.id)}/witness`, {
    method: 'POST',
    body: { action: 'confirm' },
  }))
  if (!saved) return
  void refreshPendingLoosters()
  emit('done', props.task, `${name.value}'s Looster is confirmed.${purchase.cards.length ? ' Its cards joined their cardpool.' : ''}`)
}
</script>
