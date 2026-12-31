<template>
  <!-- One open admin task (useAdminPopup), decided on the spot. Plainer than the framed popups, and red: admin work. -->
  <Teleport to="body">
    <Transition name="admin-popup">
      <div v-if="task" class="admin-popup" @mousedown.self="closeAdminTask">
        <section ref="panel" class="admin-popup__panel" role="dialog" aria-modal="true" aria-labelledby="admin-popup-title" tabindex="-1">
          <header class="admin-popup__head">
            <span class="admin-popup__badge">Admin</span>
            <h2 id="admin-popup-title" class="admin-popup__title">{{ ADMIN_TASK_TITLES[task.kind] }}</h2>
            <span v-if="'player' in task" class="admin-popup__player">{{ displayName(task.player) }}</span>
            <button type="button" class="admin-popup__close" aria-label="Close" @click="closeAdminTask">×</button>
          </header>

          <div class="admin-popup__body">
            <template v-if="result">
              <p class="admin-popup__result" role="status">{{ result }}</p>
              <div class="admin-task__actions">
                <button ref="closeButton" type="button" class="admin-task__btn" @click="closeAdminTask">Close</button>
              </div>
            </template>
            <component :is="PANELS[task.kind]" v-else :key="adminTaskKey(task)" :task="task" @changed="onChanged" @done="onDone" />
          </div>

          <footer v-if="page" class="admin-popup__foot">
            <NuxtLink :to="page.path" :target="atTable ? '_blank' : undefined" class="admin-popup__link" @click="closeAdminTask">{{ page.label }} →</NuxtLink>
          </footer>
        </section>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
import type { Component } from 'vue'
import { ADMIN_TASK_TITLES, adminTaskKey, adminTaskPage, type AdminTask, type AdminTaskKind } from '~/utils/adminTasks'
import CardsTask from './tasks/CardsTask.vue'
import FoilsTask from './tasks/FoilsTask.vue'
import GameTask from './tasks/GameTask.vue'
import LoosterTask from './tasks/LoosterTask.vue'
import ReturnTask from './tasks/ReturnTask.vue'
import TicketTask from './tasks/TicketTask.vue'

/**
 * Each shows one task and its buttons. They emit "changed" after a decision that leaves
 * something to decide, and "done" with what happened after the last one.
 */
const PANELS: Record<AdminTaskKind, Component> = {
  cards: CardsTask,
  return: ReturnTask,
  game: GameTask,
  ticket: TicketTask,
  looster: LoosterTask,
  foils: FoilsTask,
}

const { isAdmin } = useAuth()
const { displayName } = usePlayerNames()
const { question } = useConfirmDialog()
const { openedTask, decisions, closeAdminTask } = useAdminPopup()
const route = useRoute()
// A page opened from the play table must not end the game there.
const atTable = computed(() => route.path.startsWith('/play/table/'))

const task = computed(() => (isAdmin.value ? openedTask.value : null))
const page = computed(() => (task.value ? adminTaskPage(task.value) : null))

const panel = ref<HTMLElement>()
const closeButton = ref<HTMLButtonElement>()
/** What was decided: takes the place of the task. */
const result = ref('')

useScrollLock(() => Boolean(task.value))

watch(task, async (next) => {
  result.value = ''
  if (!next) return
  await nextTick()
  panel.value?.focus()
})

function onChanged(about: AdminTask) {
  decisions.value++
  // Closed meanwhile, or on another task: nothing to focus here.
  if (task.value && adminTaskKey(task.value) === adminTaskKey(about)) panel.value?.focus()
}

async function onDone(about: AdminTask, text: string) {
  decisions.value++
  markAdminTaskDone(about)
  if (!task.value || adminTaskKey(task.value) !== adminTaskKey(about)) return
  result.value = text
  await nextTick()
  closeButton.value?.focus()
}

// While capturing: a question asked over the popup is still open then, and takes Escape itself.
function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && task.value && !question.value) closeAdminTask()
}
onMounted(() => window.addEventListener('keydown', onKeydown, true))
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown, true))
</script>

<style lang="scss" scoped>
.admin-popup {
  position: fixed;
  inset: 0;
  z-index: 1300;
  display: grid;
  place-items: center;
  padding: $spacing-6;
  overflow-y: auto;
  background: rgba(3, 3, 3, 0.78);
}

.admin-popup__panel {
  display: flex;
  flex-direction: column;
  width: min(100%, 560px);
  max-height: calc(100vh - #{$spacing-6 * 2});
  border: 1px solid rgba($color-primary-light, 0.5);
  border-top: 3px solid $color-primary-light;
  background: linear-gradient(180deg, #1c0a09, #0d0606 9rem);
  box-shadow: 0 2rem 4rem rgba(0, 0, 0, 0.7);
  outline: none;
}

.admin-popup__head {
  display: flex;
  flex: none;
  flex-wrap: wrap;
  align-items: center;
  gap: $spacing-1 $spacing-3;
  position: relative;
  padding: $spacing-3 3.25rem $spacing-3 $spacing-4;
  border-bottom: 1px solid rgba($color-primary-light, 0.25);
}

.admin-popup__badge {
  padding: 1px 7px;
  background: $color-primary;
  color: #fff;
  @include ui-label(0.62rem);
}

.admin-popup__title {
  margin: 0;
  color: $color-text;
  @include ui-label(0.9rem);
}

.admin-popup__player {
  color: $color-accent-light;
  font-weight: $font-weight-semibold;
}

.admin-popup__close {
  position: absolute;
  top: 50%;
  right: $spacing-3;
  width: 32px;
  height: 32px;
  border: 0;
  background: none;
  color: $color-text-muted;
  font-size: 1.5rem;
  line-height: 1;
  cursor: pointer;
  transform: translateY(-50%);

  &:hover,
  &:focus-visible {
    color: #fff;
  }
}

.admin-popup__body {
  min-height: 0;
  padding: $spacing-4;
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  scrollbar-color: rgba($color-primary-light, 0.45) transparent;
}

.admin-popup__result {
  margin: 0;
  overflow-wrap: anywhere;
}

.admin-popup__foot {
  flex: none;
  padding: $spacing-2 $spacing-4;
  border-top: 1px solid rgba($color-primary-light, 0.25);
}

.admin-popup__link {
  color: $color-text-muted;
  font-size: $font-size-xs;
  text-decoration: none;

  &:hover,
  &:focus-visible {
    color: $color-accent-light;
  }
}

// ── What the tasks (components/admin/tasks) are made of ──────────────────────

.admin-popup__body {
  :deep(.admin-task) {
    display: grid;
    gap: $spacing-3;
  }

  :deep(.admin-task p) {
    margin: 0;
  }

  :deep(.admin-task__lead) {
    font-size: $font-size-lg;
    font-weight: $font-weight-semibold;
    line-height: 1.3;
    overflow-wrap: anywhere;
  }

  :deep(.admin-task__note) {
    color: $color-text-muted;
    font-size: $font-size-sm;
  }

  :deep(.admin-task__text) {
    line-height: 1.55;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }

  :deep(.admin-task__warning) {
    padding: $spacing-2 $spacing-3;
    border-left: 3px solid $color-warning;
    background: rgba($color-warning, 0.08);
    font-size: $font-size-sm;
  }

  :deep(.admin-task__error) {
    color: #f18a8a;
    font-size: $font-size-sm;
  }

  :deep(.admin-task__list) {
    margin: 0;
    padding: 0;
    list-style: none;

    > li {
      padding: $spacing-2 0;
      border-top: 1px solid rgba($color-primary-light, 0.16);

      &:first-child {
        border-top: 0;
      }
    }
  }

  :deep(.admin-task__label) {
    display: grid;
    gap: $spacing-1;
    color: $color-text-muted;
    @include ui-label(0.62rem);
  }

  :deep(.admin-task__input) {
    width: 100%;
    padding: $spacing-2;
    border: 1px solid rgba($color-primary-light, 0.35);
    border-radius: 0;
    background: $color-bg-sunken;
    color: $color-text;
    font-family: $font-family-base;
    font-size: $font-size-sm;
    font-weight: $font-weight-normal;
    letter-spacing: normal;
    line-height: 1.5;
    text-transform: none;
    resize: vertical;

    &:focus {
      border-color: $color-primary-light;
      outline: none;
    }
  }
}

.admin-popup__body :deep(.admin-task__actions),
.admin-task__actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: $spacing-2;
  margin-top: $spacing-2;
}

.admin-popup__body :deep(.admin-task__btn),
.admin-task__btn {
  padding: 7px 14px;
  border: 1px solid rgba($color-primary-light, 0.45);
  border-radius: 0;
  background: transparent;
  color: $color-text-muted;
  @include ui-label(0.66rem);
  cursor: pointer;
  transition: color $transition-fast, border-color $transition-fast, background $transition-fast;

  &:hover:not(:disabled),
  &:focus-visible {
    border-color: $color-primary-light;
    color: #fff;
    outline: none;
  }

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
}

.admin-popup__body :deep(.admin-task__btn--primary) {
  border-color: $color-primary-light;
  background: $color-primary;
  color: #fff;

  &:hover:not(:disabled),
  &:focus-visible {
    background: $color-primary-light;
  }
}

.admin-popup__body :deep(.admin-task__btn--small) {
  padding: 4px 9px;
  font-size: 0.6rem;
}

.admin-popup-enter-active,
.admin-popup-leave-active {
  transition: opacity 140ms ease;
}

.admin-popup-enter-from,
.admin-popup-leave-to {
  opacity: 0;
}

@media (prefers-reduced-motion: reduce) {
  .admin-popup-enter-active,
  .admin-popup-leave-active {
    transition: none;
  }
}

// Full screen on phones, like the other popups.
@media (max-width: $breakpoint-sm) {
  .admin-popup {
    padding: 0;
    place-items: stretch;
  }

  .admin-popup__panel {
    width: 100%;
    max-height: 100dvh;
  }

  .admin-popup__body {
    flex: 1;
  }
}
</style>
