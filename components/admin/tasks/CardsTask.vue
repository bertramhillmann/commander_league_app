<template>
  <div class="admin-task">
    <p v-if="loading" class="admin-task__note">Loading…</p>
    <template v-else-if="item?.length">
      <p class="admin-task__note">Confirmed cards can go into decks. Declined ones leave the cardpool. {{ name }} is notified.</p>
      <ul class="admin-task__list">
        <li v-for="card in item" :key="card.name" class="cards-task__row">
          <span class="cards-task__card">
            <template v-if="card.copies > 1">{{ card.copies }}× </template><GamesGameCommentText :text="`[${card.name}]`" />
            <small v-if="card.sources.length" class="cards-task__source">{{ card.sources.join(', ') }}</small>
          </span>
          <span class="cards-task__buttons">
            <button type="button" class="admin-task__btn admin-task__btn--small" :disabled="Boolean(busy)" :aria-label="`Decline ${card.name}`" @click="decide([card], 'decline')">Decline</button>
            <button type="button" class="admin-task__btn admin-task__btn--small admin-task__btn--primary" :disabled="Boolean(busy)" :aria-label="`Confirm ${card.name}`" @click="decide([card], 'confirm')">Confirm</button>
          </span>
        </li>
      </ul>
    </template>
    <p v-else-if="!error" class="admin-task__note">No irregular card waits for a decision any more.</p>

    <p v-if="error" class="admin-task__error" role="alert">{{ error }}</p>
    <div v-if="item && item.length > 1" class="admin-task__actions cards-task__all">
      <button type="button" class="admin-task__btn" :disabled="Boolean(busy)" @click="decide(item, 'decline')">Decline all {{ item.length }}</button>
      <button type="button" class="admin-task__btn admin-task__btn--primary" :disabled="Boolean(busy)" @click="decide(item, 'confirm')">
        {{ busy === 'confirm' ? 'Confirming…' : `Confirm all ${item.length}` }}
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { AdminTask, IrregularCard, PlayerAdminTask } from '~/utils/adminTasks'
import { describeLogCards } from '~/utils/adminLog'

const props = defineProps<{ task: Extract<PlayerAdminTask, { kind: 'cards' }> }>()
const emit = defineEmits<{ changed: [task: AdminTask], done: [task: AdminTask, text: string] }>()

// The server decides at most this many at once (server/utils/adminLog: MAX_REVIEW_CARDS).
const MAX_AT_ONCE = 200

const { displayName } = usePlayerNames()
const { askConfirm } = useConfirmDialog()
const name = computed(() => displayName(props.task.player))
const playerPath = encodeURIComponent(props.task.player)

const { item, loading, busy, error, load, run } = useAdminTask<IrregularCard[]>(async () =>
  (await $fetch<{ cards: IrregularCard[] }>(`/api/admin/players/${playerPath}/irregular`)).cards)

/** How many cards were decided here, for the closing line. */
const tally = { confirm: 0, decline: 0 }

async function decide(cards: IrregularCard[], action: 'confirm' | 'decline') {
  if (busy.value) return
  if (action === 'decline' && !await askConfirm({
    title: cards.length === 1 ? `Decline ${cards[0]!.name}?` : `Decline ${cards.length} cards?`,
    message: `The irregular copies of ${describeLogCards(cards.map((card) => ({ name: card.name, quantity: card.copies })), 8)} leave ${name.value}'s cardpool. Confirmed copies stay. A card with no copy left also leaves their decks.`,
    confirmLabel: 'Decline and remove',
    danger: true,
  })) return

  const saved = await run(action, async () => {
    for (let start = 0; start < cards.length; start += MAX_AT_ONCE) {
      const batch = cards.slice(start, start + MAX_AT_ONCE)
      await $fetch(`/api/players/${playerPath}/cardpool/${action}`, { method: 'POST', body: { cardNames: batch.map((card) => card.name) } })
      tally[action] += batch.length
    }
  })
  if (!saved) return
  await load()
  if (item.value?.length || error.value) return emit('changed', props.task)
  emit('done', props.task, [
    tally.confirm ? `Confirmed ${countCards(tally.confirm)}` : '',
    tally.decline ? `Declined ${countCards(tally.decline)}` : '',
  ].filter(Boolean).join(', ') + ` for ${name.value}.`)
}

const countCards = (count: number) => `${count} card${count === 1 ? '' : 's'}`
</script>

<style lang="scss" scoped>
.cards-task__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: $spacing-3;
}

.cards-task__card {
  min-width: 0;
}

.cards-task__source {
  display: block;
  color: $color-text-muted;
  font-size: $font-size-xs;
}

// Always in reach, however long the list. The offset is the padding of the popup's body.
.cards-task__all {
  position: sticky;
  bottom: -$spacing-4;
  margin: 0 (-$spacing-4) (-$spacing-4);
  padding: $spacing-3 $spacing-4;
  border-top: 1px solid rgba($color-primary-light, 0.25);
  background: #0d0606;
}

.cards-task__buttons {
  display: flex;
  flex: none;
  gap: $spacing-1;
}
</style>
