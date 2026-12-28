<template>
  <div class="push">
    <div class="push__device" :class="{ 'push__device--on': access === 'on', 'push__device--denied': access === 'denied' }">
      <svg class="push__icon" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15zM10 20.5h4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
      <span class="push__text">
        <strong>{{ busy ? 'One moment…' : device.label }}</strong>
        <small>{{ device.hint }}</small>
      </span>
      <template v-if="access === 'on'">
        <button type="button" class="account-button" :disabled="busy || testing" @click="sendTest">{{ testing ? 'Sending…' : 'Send a test' }}</button>
        <button type="button" class="account-button" :disabled="busy" @click="run(disable)">Turn off</button>
      </template>
      <button v-else-if="access === 'off' || access === 'denied'" type="button" class="account-button account-button--primary" :disabled="busy" @click="run(enable)">
        {{ access === 'denied' ? 'Ask again' : 'Turn on' }}
      </button>
    </div>

    <fieldset class="push__list">
      <legend class="push__legend">Send me</legend>
      <label v-for="category in categories" :key="category.id" class="push__row">
        <span class="push__text">
          <strong>{{ category.label }}</strong>
          <small>{{ category.hint }}</small>
        </span>
        <input
          type="checkbox"
          role="switch"
          class="push__switch"
          :checked="shown[category.id]"
          :disabled="saving === category.id"
          @change="save(category.id, ($event.target as HTMLInputElement).checked)"
        />
      </label>
    </fieldset>

    <p v-if="status" class="account-status" :class="`account-status--${status.tone}`" role="status">{{ status.text }}</p>
  </div>
</template>

<script setup lang="ts">
import { PUSH_CATEGORIES, type PushCategory, type PushPreferences } from '~/utils/missives'
import type { PushAccess } from '~/composables/usePushNotifications'

const props = defineProps<{ configured: boolean, preferences: PushPreferences }>()

const { isAdmin } = useAuth()
const { access, busy, inBrowser, refresh, enable, disable } = usePushNotifications()

const shown = ref({ ...props.preferences })
const saving = ref<PushCategory | null>(null)
const testing = ref(false)
const status = ref<{ tone: 'ok' | 'error', text: string } | null>(null)

const categories = computed(() => PUSH_CATEGORIES.filter((category) => !('adminOnly' in category) || isAdmin.value))

// A browser only gets game invitations; the app gets every category.
const BROWSER_TEXTS: Partial<Record<PushAccess, { label: string, hint: string }>> = {
  off: { label: 'Off in this browser', hint: 'Turn them on to hear about game invitations while you are away. Other missives need the Android app.' },
  denied: { label: 'Blocked by the browser', hint: 'Allow notifications for this site in the browser\'s site settings.' },
  on: { label: 'On in this browser', hint: 'Game invitations reach you while you are away. Other missives need the Android app.' },
}

const device = computed(() => (inBrowser.value && BROWSER_TEXTS[access.value]) || ({
  unknown: { label: 'Push notifications', hint: 'Checking this device…' },
  website: { label: 'Not in this browser', hint: 'It cannot receive notifications; the Android app can. Your choices below count for every phone you turn notifications on with.' },
  outdated: { label: 'Update the app', hint: 'This version of the app cannot receive push notifications yet.' },
  unconfigured: { label: 'Not available yet', hint: 'The league organiser still has to set up push notifications on the server.' },
  off: { label: 'Off on this phone', hint: 'Turn them on to get missives while the app is closed.' },
  denied: { label: 'Blocked by Android', hint: 'If asking again does nothing, allow notifications in the app\'s Android settings.' },
  on: { label: 'On for this phone', hint: 'Missives reach you while the app is closed.' },
})[access.value])

onMounted(() => void refresh(props.configured))

async function run(action: () => Promise<void>) {
  status.value = null
  try {
    await action()
  } catch (error: any) {
    status.value = { tone: 'error', text: error?.data?.statusMessage ?? error?.message ?? 'That did not work. Try again.' }
  }
}

async function save(id: PushCategory, value: boolean) {
  status.value = null
  saving.value = id
  shown.value[id] = value
  try {
    await $fetch('/api/account/push', { method: 'PUT', body: { preferences: { [id]: value } } })
  } catch {
    shown.value[id] = !value
    status.value = { tone: 'error', text: 'Could not save your choice. Try again.' }
  } finally {
    saving.value = null
  }
}

async function sendTest() {
  testing.value = true
  await run(async () => {
    // Android shows nothing while the app itself is open, so the server waits a moment.
    status.value = { tone: 'ok', text: inBrowser.value ? 'It comes in 5 seconds.' : 'It comes in 5 seconds. Leave the app now to see it.' }
    await $fetch('/api/account/push/test', { method: 'POST' })
    status.value = { tone: 'ok', text: 'Sent.' }
  })
  testing.value = false
}
</script>

<style lang="scss" scoped>
@use './account-form.scss';

.push {
  display: flex;
  flex-direction: column;
  gap: $spacing-4;
}

.push__device {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: $spacing-3;

  &--on .push__icon {
    color: $color-accent;
  }

  &--denied .push__icon,
  &--denied .push__text strong {
    color: #e06a5c;
  }
}

.push__icon {
  flex-shrink: 0;
  width: 28px;
  height: 28px;
  color: $color-text-muted;
}

.push__text {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 2px;
  min-width: 12rem;

  strong {
    @include ui-label(0.74rem);
  }

  small {
    color: $color-text-muted;
    font-size: $font-size-xs;
  }
}

.push__list {
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
}

.push__legend {
  padding: 0 0 $spacing-1;
  @include ui-label(0.62rem);
  color: $color-text-muted;
}

.push__row {
  display: flex;
  align-items: center;
  gap: $spacing-3;
  padding: $spacing-3 0;
  border-top: 1px solid rgba($color-accent, 0.15);
  cursor: pointer;
}

.push__switch {
  position: relative;
  flex-shrink: 0;
  width: 42px;
  height: 24px;
  margin: 0;
  appearance: none;
  border: 1px solid $border-color-strong;
  border-radius: 12px;
  background: rgba(3, 3, 3, 0.75);
  cursor: pointer;
  transition: border-color $transition-fast, background $transition-fast;

  &::after {
    content: '';
    position: absolute;
    top: 3px;
    left: 3px;
    width: 16px;
    height: 16px;
    border-radius: 50%;
    background: $color-text-muted;
    transition: transform $transition-fast, background $transition-fast;
  }

  &:checked {
    border-color: $color-accent;
    background: rgba($color-accent, 0.25);

    &::after {
      transform: translateX(18px);
      background: $color-accent;
    }
  }

  &:focus-visible {
    outline: 2px solid $color-accent;
    outline-offset: 2px;
  }

  &:disabled {
    opacity: 0.5;
  }
}
</style>
