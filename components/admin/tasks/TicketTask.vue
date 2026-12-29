<template>
  <div class="admin-task">
    <p v-if="loading" class="admin-task__note">Loading…</p>
    <template v-else-if="item">
      <p class="admin-task__note">{{ TICKET_CATEGORY_LABELS[item.category] }} · filed {{ formatDay(leagueDayOf(item.createdAt)) }}</p>
      <p class="admin-task__lead">{{ item.title }}</p>
      <p v-if="item.description" class="admin-task__text">{{ item.description }}</p>
      <label class="admin-task__label">
        What was done, how and where (everyone sees it)
        <textarea v-model="note" class="admin-task__input" rows="3" :maxlength="TICKET_RESOLUTION_MAX_LENGTH" />
      </label>
    </template>
    <p v-else-if="!error" class="admin-task__note">This ticket is done or deleted already.</p>

    <p v-if="error" class="admin-task__error" role="alert">{{ error }}</p>
    <div v-if="item" class="admin-task__actions">
      <button v-if="noteChanged" type="button" class="admin-task__btn" :disabled="Boolean(busy)" @click="saveNote">{{ busy === 'note' ? 'Saving…' : 'Save note' }}</button>
      <button type="button" class="admin-task__btn admin-task__btn--primary" :disabled="Boolean(busy)" @click="finish">{{ busy === 'done' ? 'Saving…' : 'Mark as done' }}</button>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { AdminTask, AdminTaskWithId } from '~/utils/adminTasks'
import { formatDay } from '~/utils/leagueTimeline'
import { TICKET_CATEGORY_LABELS, TICKET_RESOLUTION_MAX_LENGTH, type TicketRecord } from '~/utils/tickets'
import { leagueDayOf } from '~/utils/timeZone'

const props = defineProps<{ task: AdminTaskWithId }>()
const emit = defineEmits<{ changed: [task: AdminTask], done: [task: AdminTask, text: string] }>()

const { item, loading, busy, error, run } = useAdminTask(async () =>
  (await $fetch<{ tickets: TicketRecord[] }>('/api/tickets')).tickets.find((ticket) => ticket.id === props.task.id && ticket.status === 'open'))

const note = ref('')
// The note already there. Loading again after an error keeps what was written.
watch(item, (ticket, previous) => {
  if (ticket && !previous) note.value = ticket.resolution ?? ''
})
const noteChanged = computed(() => note.value.trim() !== (item.value?.resolution ?? '').trim())

const save = (change: { status?: 'done' }) => $fetch<{ ticket: TicketRecord }>(`/api/tickets/${encodeURIComponent(props.task.id)}`, {
  method: 'PUT',
  body: { ...change, resolution: note.value },
})

async function saveNote() {
  if (await run('note', async () => { item.value = (await save({})).ticket })) emit('changed', props.task)
}

async function finish() {
  const title = item.value?.title
  if (await run('done', () => save({ status: 'done' }))) emit('done', props.task, `“${title}” is done.`)
}
</script>
