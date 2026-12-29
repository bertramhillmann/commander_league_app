<template>
  <!-- The answer to "@tasks" in a chat (utils/tasks): what its writer still has to do. Only they see it. -->
  <section class="chat-tasks" aria-label="Your tasks">
    <header class="chat-tasks__head">
      <p class="chat-tasks__eyebrow">Your tasks</p>
      <p class="chat-tasks__note">Only you see this · <time :datetime="listedAt">{{ timeFormat.format(new Date(listedAt)) }}</time></p>
    </header>

    <p v-if="!groups.length" class="chat-tasks__none">Nothing left to do.</p>
    <div v-for="group in groups" :key="group.title" class="chat-tasks__group" :class="{ 'chat-tasks__group--admin': group.admin }">
      <p class="chat-tasks__title">
        <span v-if="group.admin" class="chat-tasks__badge">Admin</span>
        {{ group.title }}
        <span class="chat-tasks__count">{{ group.tasks.length }}</span>
      </p>
      <ul class="chat-tasks__list">
        <li v-for="(task, index) in shown(group)" :key="index">
          <button v-if="task.tradeId" type="button" class="chat-tasks__task" :class="{ 'chat-tasks__task--waiting': task.waiting }" @click="openTrade(task.tradeId)">
            <strong>{{ displayName(task.player) }}</strong> {{ task.text }}
          </button>
          <NuxtLink v-else :to="task.path" :target="atTable ? '_blank' : undefined" class="chat-tasks__task">
            <strong>{{ displayName(task.player) }}</strong> {{ task.text }}
          </NuxtLink>
        </li>
      </ul>
      <button v-if="shown(group).length < group.tasks.length" type="button" class="chat-tasks__more" @click="expanded.push(group.title)">
        Show all {{ group.tasks.length }}
      </button>
    </div>
  </section>
</template>

<script setup lang="ts">
import type { TaskGroup } from '~/utils/tasks'

defineProps<{
  groups: TaskGroup[]
  /** When the list was made (ISO). */
  listedAt: string
}>()

const MAX_SHOWN = 5

const { displayName } = usePlayerNames()
const { openTrade } = useTradeDialog()
const route = useRoute()
// A page opened from the play table must not end the game there.
const atTable = computed(() => route.path.startsWith('/play/table/'))

const timeFormat = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' })

/** Titles of the groups shown in full. */
const expanded = ref<string[]>([])
const shown = (group: TaskGroup) => (expanded.value.includes(group.title) ? group.tasks : group.tasks.slice(0, MAX_SHOWN))
</script>

<style lang="scss" scoped>
.chat-tasks {
  flex: none;
  padding: $spacing-2 $spacing-3;
  border: 1px dashed rgba($color-accent, 0.45);
  background: rgba(10, 9, 8, 0.5);
  font-size: $font-size-sm;
  line-height: 1.4;
}

.chat-tasks__head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 0 $spacing-2;
}

.chat-tasks__eyebrow {
  color: $color-accent;
  @include ui-label(0.62rem);
}

.chat-tasks__note {
  color: $color-text-muted;
  font-size: 0.68rem;
}

.chat-tasks__none {
  margin-top: 6px;
  color: $color-text-muted;
}

.chat-tasks__group {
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

.chat-tasks__title {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px 6px;
  color: $color-accent-light;
  @include ui-label(0.62rem);
}

.chat-tasks__badge {
  padding: 0 5px;
  background: $color-primary;
  color: #fff;
}

.chat-tasks__count {
  color: $color-text-muted;
}

.chat-tasks__list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.chat-tasks__task {
  display: block;
  width: 100%;
  padding: 3px 4px 3px 0;
  border: 0;
  background: none;
  color: $color-text;
  font: inherit;
  text-align: left;
  text-decoration: none;
  overflow-wrap: anywhere;
  cursor: pointer;

  &:hover,
  &:focus-visible {
    color: $color-accent-light;
  }

  &--waiting {
    color: $color-text-muted;
  }
}

.chat-tasks__more {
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
