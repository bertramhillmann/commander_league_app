<template>
  <!-- The picture other players see (utils/unlocks): the portrait, or an unlocked icon. -->
  <div class="icon-picker">
    <button
      type="button"
      class="icon-picker__current"
      :aria-label="`Player icon: ${currentLabel}. Choose another`"
      title="Choose your player icon"
      @click="dialogOpen = true"
    >
      <PlayersPlayerPortrait :name="loginName" :src="currentUrl" :size="72" alt="" />
    </button>
    <div class="icon-picker__text">
      <span class="account-field__label">Player icon</span>
      <strong class="icon-picker__name">{{ currentLabel }}</strong>
      <span class="account-field__hint">
        What other players see next to your name. Click it to choose another.
      </span>
    </div>

    <AdminDialog id="player-icon-dialog" :open="dialogOpen" eyebrow="Identity" title="Choose your player icon" @close="dialogOpen = false">
      <p class="admin-dialog__note">
        Some icons are hidden in the league. Each one can be found only once: whoever finds it first keeps it.
      </p>
      <p v-if="lockedText" class="admin-dialog__note icon-picker__locked" role="status">{{ lockedText }}</p>
      <ul class="icon-picker__grid" role="listbox" aria-label="Your player icons">
        <li v-for="option in options" :key="option.id || 'portrait'">
          <button
            type="button"
            role="option"
            class="icon-picker__option"
            :class="{ 'icon-picker__option--chosen': option.id === icon }"
            :aria-selected="option.id === icon"
            :disabled="saving || Boolean(lockedText)"
            @click="choose(option.id)"
          >
            <PlayersPlayerPortrait :name="loginName" :src="option.url" :size="64" :tone="option.id === icon ? 'gold' : 'default'" alt="" />
            <span class="icon-picker__option-label">{{ option.label }}</span>
            <span v-if="option.number !== null" class="icon-picker__option-number">#{{ option.number }}</span>
          </button>
        </li>
      </ul>
      <p class="icon-picker__tally">
        <NuxtLink to="/unlocks" class="icon-picker__tally-link" @click="dialogOpen = false">
          {{ owned.length }} / {{ FINDABLE_IDS.length }} icons unlocked
        </NuxtLink>
      </p>
      <p v-if="!owned.length" class="admin-dialog__note icon-picker__empty">You have not found any icons yet.</p>
      <p v-if="error" class="icon-picker__error" role="alert">{{ error }}</p>
      <template #actions>
        <button type="button" class="admin-dialog__btn" @click="dialogOpen = false">Close</button>
      </template>
    </AdminDialog>
  </div>
</template>

<script setup lang="ts">
import { FINDABLE_IDS, unlockNumber, type UnlockId } from '~/utils/unlocks'
import { iconUrl, ownPortraitOf } from '~/composables/usePlayerIcons'
import { loadUnlockTexts, unlockLabel } from '~/composables/unlocks/useUnlockTexts'

const props = defineProps<{ loginName: string }>()

const { owned, icon, iconLockedUntil, refresh, chooseIcon } = useUnlocks()

// NAZGUL (server/utils/oneRing): the ring chose their icon, and keeps it for a while.
const lockFormat = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' })
const lockedText = computed(() => (iconLockedUntil.value && iconLockedUntil.value > Date.now()
  ? `The ring has chosen your icon. It lets go on ${lockFormat.format(new Date(iconLockedUntil.value))}.`
  : ''))
const { setIcon } = usePlayerIcons()
onMounted(() => {
  void refresh()
  void loadUnlockTexts()
})

const dialogOpen = ref(false)
const saving = ref(false)
const error = ref('')

// The portrait first, without a number; then the icons by their number (utils/unlocks `unlockNumber`:
// the place in the registry from 1, IN THE BEGINNING... is 0).
const options = computed(() => [
  { id: '' as const, number: null as number | null, label: 'Your portrait', url: ownPortraitOf(props.loginName) },
  ...owned.value
    .map(id => ({ id, number: unlockNumber(id) as number | null, label: unlockLabel(id), url: iconUrl(id) }))
    .sort((a, b) => a.number! - b.number!),
])
const current = computed(() => options.value.find(option => option.id === icon.value) ?? options.value[0]!)
const currentUrl = computed(() => current.value.url)
const currentLabel = computed(() => current.value.label)

async function choose(next: UnlockId | '') {
  if (saving.value) return
  if (next === icon.value) {
    dialogOpen.value = false
    return
  }
  saving.value = true
  error.value = ''
  try {
    const saved = await chooseIcon(next)
    setIcon(props.loginName, saved || null)
    dialogOpen.value = false
  } catch (failure: any) {
    error.value = failure?.data?.statusMessage ?? 'Could not change your icon. Try again.'
  } finally {
    saving.value = false
  }
}
</script>

<style lang="scss" scoped>
@use './account-form.scss';

.icon-picker {
  display: flex;
  align-items: center;
  gap: $spacing-4;
  margin-bottom: $spacing-6;
}

.icon-picker__current {
  flex: none;
  padding: 0;
  border: 0;
  background: none;
  cursor: pointer;
  transition: transform $transition-fast, filter $transition-fast;

  &:hover,
  &:focus-visible {
    transform: scale(1.06);
    filter: drop-shadow(0 0 10px rgba($color-accent, 0.45));
  }
}

.icon-picker__text {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.icon-picker__name {
  color: $color-text;
  font-size: $font-size-sm;
}

.icon-picker__grid {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: $spacing-4;
  margin: $spacing-6 0 $spacing-2;
  padding: 0;
  list-style: none;
}

.icon-picker__option {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: $spacing-2;
  width: 7rem;
  padding: $spacing-3 $spacing-2;
  border: 1px solid transparent;
  background: none;
  color: $color-text-muted;
  cursor: pointer;
  transition: border-color $transition-fast, color $transition-fast;

  &:hover:not(:disabled),
  &:focus-visible {
    border-color: rgba($color-accent, 0.4);
    color: $color-text;
  }

  &--chosen {
    border-color: rgba($color-accent, 0.7);
    color: $color-accent-light;
  }

  &:disabled {
    cursor: default;
  }
}

.icon-picker__option-label {
  @include ui-label(0.62rem);
}

.icon-picker__option-number {
  font-family: $font-family-ui;
  font-size: $font-size-xs;
  font-variant-numeric: tabular-nums;
  color: $color-text-muted;
  opacity: 0.8;

  .icon-picker__option--chosen & {
    color: $color-accent;
    opacity: 1;
  }
}

.icon-picker__tally-link {
  color: inherit;
  text-decoration: underline;
  text-decoration-color: rgba($color-accent, 0.35);
  text-underline-offset: 4px;
  transition: color $transition-fast, text-decoration-color $transition-fast;

  &:hover,
  &:focus-visible {
    color: $color-accent-light;
    text-decoration-color: $color-accent;
  }
}

.icon-picker__tally {
  margin: 0 0 $spacing-2;
  @include ui-label(0.66rem);
  letter-spacing: 0.14em;
  color: $color-text-muted;
  text-align: center;
}

.icon-picker__empty {
  margin-top: 0;
}

.icon-picker__locked {
  color: #e0a85c;
  text-align: center;
}

.icon-picker__error {
  color: #e06a5c;
  font-size: $font-size-xs;
  text-align: center;
}
</style>
