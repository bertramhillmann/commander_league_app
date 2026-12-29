<template>
  <div class="admin-task">
    <p v-if="loading" class="admin-task__note">Loading…</p>
    <template v-else-if="item">
      <p class="admin-task__lead">{{ item.purchase.name }}</p>
      <p class="admin-task__note">
        <template v-if="item.purchase.setName || item.purchase.set">{{ item.purchase.setName || item.purchase.set.toUpperCase() }} · </template>{{ formatLoosterPoints(item.purchase.cost) }} L-Points<template v-if="item.purchase.priceEuro > 0"> · {{ formatEuro(item.purchase.priceEuro) }}</template>
        · bought {{ item.purchase.date ? formatDay(item.purchase.date) : 'on an unknown date' }}
      </p>
      <p>If confirmed: {{ describeReturnEffect(item.purchase, name) }}</p>
      <p v-if="item.blocker" class="admin-task__warning">{{ item.blocker }} It cannot be confirmed as things stand.</p>
      <p v-else-if="item.status === 'processing'" class="admin-task__warning">Another admin is confirming it right now.</p>
      <label class="admin-task__label">
        Reason for denying it (optional, {{ name }} sees it)
        <textarea v-model="note" class="admin-task__input" rows="2" :maxlength="MAX_RETURN_NOTE_LENGTH" />
      </label>
    </template>
    <p v-else-if="!error" class="admin-task__note">This return was decided or withdrawn already.</p>

    <p v-if="error" class="admin-task__error" role="alert">{{ error }}</p>
    <div v-if="item" class="admin-task__actions">
      <button type="button" class="admin-task__btn" :disabled="Boolean(busy) || item.status !== 'pending'" @click="decide('deny')">
        {{ busy === 'deny' ? 'Denying…' : 'Deny' }}
      </button>
      <button type="button" class="admin-task__btn admin-task__btn--primary" :disabled="Boolean(busy) || Boolean(item.blocker) || item.status !== 'pending'" @click="decide('confirm')">
        {{ busy === 'confirm' ? 'Refunding…' : 'Confirm and refund' }}
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { AdminTask, AdminTaskWithId } from '~/utils/adminTasks'
import { formatDay } from '~/utils/leagueTimeline'
import { formatLoosterPoints } from '~/utils/loosterPoints'
import { formatEuro } from '~/utils/prizePoolDebt'
import { describeReturnEffect, MAX_RETURN_NOTE_LENGTH, type ShopReturnEntry } from '~/utils/shopReturns'

const props = defineProps<{ task: AdminTaskWithId }>()
const emit = defineEmits<{ changed: [task: AdminTask], done: [task: AdminTask, text: string] }>()

const { displayName } = usePlayerNames()
const { askConfirm } = useConfirmDialog()
const name = computed(() => displayName(props.task.player))
const note = ref('')

const { item, loading, busy, error, run } = useAdminTask(async () =>
  (await $fetch<{ pending: ShopReturnEntry[] }>('/api/admin/returns')).pending.find((entry) => entry.id === props.task.id))

async function decide(action: 'confirm' | 'deny') {
  const entry = item.value
  if (!entry || busy.value) return
  if (!await askConfirm(action === 'confirm'
    ? { title: `Refund ${entry.purchase.name}?`, message: `${describeReturnEffect(entry.purchase, name.value)} ${name.value} is notified.`, confirmLabel: 'Confirm and refund' }
    : { title: `Deny the return of ${entry.purchase.name}?`, message: `The purchase stays in ${name.value}'s shop history, and they cannot ask again. They are notified.`, confirmLabel: 'Deny return', danger: true })) return
  if (await run(action, () => $fetch(`/api/admin/returns/${encodeURIComponent(entry.id)}/${action}`, {
    method: 'POST',
    ...(action === 'deny' ? { body: { note: note.value } } : {}),
  }))) {
    emit('done', props.task, action === 'confirm'
      ? `Returned ${entry.purchase.name}: ${name.value} got ${formatLoosterPoints(entry.purchase.cost)} L-Points back.`
      : `Denied ${name.value}'s return of ${entry.purchase.name}.`)
  }
}
</script>
