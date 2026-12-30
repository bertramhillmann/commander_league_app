<template>
  <!-- The answer to a command in a chat (utils/chatNotes), e.g. "@tasks". Only its writer sees it. -->
  <section class="chat-note" :aria-label="note.title">
    <header class="chat-note__head">
      <p class="chat-note__eyebrow">{{ note.title }}</p>
      <p class="chat-note__note">Only you see this · <time :datetime="writtenAt">{{ timeFormat.format(new Date(writtenAt)) }}</time></p>
    </header>

    <p v-if="!note.groups.length" class="chat-note__none">{{ note.empty }}</p>
    <div v-for="group in note.groups" :key="group.title" class="chat-note__group" :class="{ 'chat-note__group--admin': group.admin }">
      <p class="chat-note__title">
        <span v-if="group.admin" class="chat-note__badge">Admin</span>
        {{ group.title }}
        <span v-if="!group.full" class="chat-note__count">{{ countOf(group) }}</span>
      </p>
      <ul class="chat-note__list">
        <li v-for="(entry, index) in shown(group)" :key="index" class="chat-note__row">
          <span v-if="entry.card" class="chat-note__task">
            <GamesGameCommentText :text="`[${entry.card.name}]`" /> <small class="chat-note__detail">{{ entry.text }}</small>
          </span>
          <component
            :is="linkOf(entry) ? NuxtLink : isButton(entry) ? 'button' : 'span'"
            v-else
            v-bind="linkOf(entry) ?? (isButton(entry) ? { type: 'button' } : {})"
            class="chat-note__task"
            :class="{ 'chat-note__task--action': entry.path || isButton(entry), 'chat-note__task--waiting': entry.waiting || entry.done }"
            @click="onEntry(entry)"
          >
            <strong v-if="entry.player">{{ displayName(entry.player) }}</strong> {{ withDisplayNames(entry.text, entry.players) }}
          </component>

          <button v-if="entry.card?.side" type="button" class="chat-note__button" @click="emit('card', entry.card.name, entry.card.side)">
            {{ entry.card.side === 'gives' ? 'Offer' : 'Ask for' }}
          </button>
          <span v-else-if="entry.done" class="chat-note__done" role="status">{{ entry.done }}</span>
          <span v-else-if="entry.decide" class="chat-note__decide">
            <!-- A Looster its witness declined can be confirmed only. -->
            <button v-if="entry.decide.kind !== 'looster'" type="button" class="chat-note__button chat-note__button--danger" :disabled="busy" @click="onDecide(entry.decide, false)">Decline</button>
            <button type="button" class="chat-note__button" :disabled="busy" @click="onDecide(entry.decide, true)">Confirm</button>
          </span>
        </li>
      </ul>
      <button v-if="shown(group).length < group.entries.length" type="button" class="chat-note__more" @click="expanded.push(group.title)">
        Show all {{ countOf(group) }}
      </button>
    </div>
    <p v-if="error" class="chat-note__error" role="alert">{{ error }}</p>
  </section>
</template>

<script setup lang="ts">
import { NuxtLink } from '#components'
import type { ChatNote, NoteDecision, NoteEntry, NoteGroup } from '~/utils/chatNotes'

defineProps<{
  note: ChatNote
  /** When it was written (ISO). */
  writtenAt: string
}>()
const emit = defineEmits<{
  /** Write this command into the text field. */
  insert: [text: string]
  /** Put this card into a quick trade. */
  card: [name: string, side: 'gives' | 'gets']
  /** An admin decided this; `done` says what. */
  decided: [decision: NoteDecision, done: string]
}>()

const MAX_SHOWN = 5

const { displayName, withDisplayNames } = usePlayerNames()
const { openTrade } = useTradeDialog()
const { open: openCrossTrade } = useCrossTrade()
const { openAdminTask } = useAdminPopup()
const { decide } = useChatDecisions()
const route = useRoute()

// A page opened from the play table must not end the game there.
const linkOf = (entry: NoteEntry) => (entry.path
  ? { to: entry.path, target: route.path.startsWith('/play/table/') ? '_blank' : undefined }
  : undefined)

/** Opens or writes something here, instead of leading to a page. */
const isButton = (entry: NoteEntry) => Boolean(entry.tradeId || entry.crossTradeId || entry.adminTask || entry.insert)

const timeFormat = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' })

/** Titles of the groups shown in full. */
const expanded = ref<string[]>([])
/** Without the entry that decides all cards at once. */
const countOf = (group: NoteGroup) => group.entries.filter(({ decide }) => decide?.kind !== 'cards' || decide.cards.length === 1).length
const shown = (group: NoteGroup) => (group.full || expanded.value.includes(group.title) ? group.entries : group.entries.slice(0, MAX_SHOWN))

function onEntry(entry: NoteEntry) {
  if (entry.tradeId) openTrade(entry.tradeId)
  else if (entry.crossTradeId) {
    error.value = ''
    openCrossTrade(entry.crossTradeId).catch(() => { error.value = 'Could not open this cross trade. Please try again.' })
  }
  else if (entry.adminTask) openAdminTask(entry.adminTask)
  else if (entry.insert) emit('insert', entry.insert)
}

const busy = ref(false)
const error = ref('')

async function onDecide(decision: NoteDecision, approve: boolean) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  const result = await decide(decision, approve)
  busy.value = false
  error.value = result.error
  if (result.done) emit('decided', decision, result.done)
}
</script>

<style lang="scss" scoped>
.chat-note {
  flex: none;
  padding: $spacing-2 $spacing-3;
  border: 1px dashed rgba($color-accent, 0.45);
  background: rgba(10, 9, 8, 0.5);
  font-size: $font-size-sm;
  line-height: 1.4;
}

.chat-note__head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 0 $spacing-2;
}

.chat-note__eyebrow {
  color: $color-accent;
  @include ui-label(0.62rem);
}

.chat-note__note {
  color: $color-text-muted;
  font-size: 0.68rem;
}

.chat-note__none {
  margin-top: 6px;
  color: $color-text-muted;
}

.chat-note__group {
  margin-top: $spacing-2;
  padding-left: $spacing-2;
  border-left: 2px solid rgba($color-accent, 0.5);

  &--admin {
    padding-top: 4px;
    padding-bottom: 4px;
    border-left-color: $color-primary-light;
    background: rgba($color-primary-light, 0.1);
  }
}

.chat-note__title {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px 6px;
  color: $color-accent-light;
  @include ui-label(0.62rem);
}

.chat-note__badge {
  padding: 0 5px;
  background: $color-primary;
  color: #fff;
}

.chat-note__count {
  color: $color-text-muted;
}

.chat-note__list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.chat-note__row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 6px;
}

.chat-note__task {
  flex: 1;
  min-width: 0;
  padding: 3px 0;
  border: 0;
  background: none;
  color: $color-text;
  font: inherit;
  text-align: left;
  text-decoration: none;
  overflow-wrap: anywhere;
  white-space: pre-line;

  &--waiting {
    color: $color-text-muted;
  }

  &--action {
    cursor: pointer;

    &:hover,
    &:focus-visible {
      color: $color-accent-light;
    }
  }
}

.chat-note__detail,
.chat-note__done {
  color: $color-text-muted;
  font-size: $font-size-xs;
}

.chat-note__done {
  padding: 4px 0;
}

.chat-note__decide {
  display: flex;
  flex: none;
  gap: 4px;
}

.chat-note__button {
  flex: none;
  margin-top: 2px;
  padding: 3px 7px;
  border: 1px solid rgba($color-accent, 0.5);
  background: none;
  color: $color-accent-light;
  cursor: pointer;
  @include ui-label(0.58rem);

  &:hover:not(:disabled),
  &:focus-visible {
    background: rgba($color-accent, 0.16);
  }

  &:disabled {
    opacity: 0.5;
    cursor: default;
  }

  &--danger {
    border-color: rgba(#e0605a, 0.6);
    color: #e0605a;
  }
}

.chat-note__error {
  margin-top: 6px;
  color: #e0605a;
  font-size: $font-size-xs;
}

.chat-note__more {
  padding: 2px 0;
  border: 0;
  background: none;
  color: $color-accent;
  cursor: pointer;
  @include ui-label(0.6rem);

  &:hover,
  &:focus-visible {
    color: $color-accent-light;
  }
}
</style>
