<script setup lang="ts">
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import type { PodPick } from '~/utils/play'

const { displayName } = usePlayerNames()

// Mounted once in app.vue: keeps the Play lobby connected on every page, shows
// incoming invitations and drives the waiting tab.
startPlayLobby()
const {
  you, pod, active, connected, canLaunch, locallyReady, error, notice, waitingTarget, invitation, self, isHost,
  accept, decline, pick, toggleReady, act,
} = useReadyPod()
const { preloadCommanderImages, getCachedCommanderImage } = useImageCache()

// Your own saved decks, loaded once you are in a pod, for the commander picker.
const decks = ref<PodPick[]>([])
const decksLoading = ref(false)
const commanders = computed(() => [...new Set(decks.value
  .filter(deck => normalizeDeckIdentityKey(deck.name) === you.value)
  .map(deck => deck.commander))].sort((a, b) => a.localeCompare(b)))
const art = ref<Record<string, string>>({})

watch(() => pod.value?.id, async (id) => {
  if (!id) return
  decksLoading.value = true
  try {
    decks.value = await $fetch<PodPick[]>('/api/play-decks')
  } catch {
    decks.value = []
  } finally {
    decksLoading.value = false
  }
  await preloadCommanderImages(commanders.value, ['art_crop'])
  art.value = Object.fromEntries(commanders.value.flatMap((name) => {
    const url = getCachedCommanderImage(name, 'art_crop')
    return url ? [[name, url]] : []
  }))
}, { immediate: true })

// Invitees start with no commander: suggest the first one so Ready is one click away.
watch([self, commanders], ([member, options]) => {
  if (member?.accepted && !member.commander && options[0]) pick(options[0])
})

const hostMember = computed(() => invitation.value?.members.find(member => member.key === invitation.value?.host))
const hostName = computed(() => (hostMember.value ? displayName(hostMember.value.name) : 'A player'))
const others = computed(() => invitation.value?.members
  .filter(member => member.key !== you.value && member.key !== invitation.value?.host)
  .map(member => displayName(member.name)) ?? [])

// Short notices (someone declined, an invitation was withdrawn) fade on their own.
let noticeTimer: ReturnType<typeof setTimeout> | undefined
watch(notice, (message) => {
  clearTimeout(noticeTimer)
  if (message) noticeTimer = setTimeout(() => (notice.value = ''), 8000)
})
onBeforeUnmount(() => clearTimeout(noticeTimer))
</script>

<template>
  <GamesPlayReadyWindow
    v-if="waitingTarget" :target="waitingTarget" :pod="pod" :active="active" :you="you" :is-host="isHost"
    :connected="connected" :can-launch="canLaunch" :locally-ready="locallyReady" :error="error"
    :commanders="commanders" :art="art" :decks-loading="decksLoading"
    @launch="act('launch')" @toggle-ready="toggleReady" @pick="pick" @leave="act('leave')"
  />

  <Transition name="invite">
    <aside v-if="invitation" class="invite" role="alertdialog" aria-labelledby="invite-title" aria-describedby="invite-body">
      <p class="invite__eyebrow">Commander invitation</p>
      <h2 id="invite-title" class="invite__title">{{ hostName }} invites you to play</h2>
      <p id="invite-body" class="invite__body">
        <template v-if="others.length">With {{ others.join(', ') }}. </template>
        Accept to choose your commander and ready up.
      </p>
      <div class="invite__actions">
        <button type="button" class="invite__btn invite__btn--primary" :disabled="!connected" @click="accept">Accept</button>
        <button type="button" class="invite__btn" :disabled="!connected" @click="decline">Decline</button>
      </div>
    </aside>
    <aside v-else-if="notice" class="invite invite--notice" role="status">
      <p class="invite__body">{{ notice }}</p>
      <button type="button" class="invite__close" aria-label="Dismiss" @click="notice = ''">×</button>
    </aside>
  </Transition>
</template>

<style lang="scss" scoped>
.invite {
  position: fixed;
  z-index: 1200;
  top: 5rem;
  right: $spacing-4;
  display: grid;
  gap: $spacing-2;
  width: min(23rem, calc(100vw - 2rem));
  padding: $spacing-4 $spacing-4 $spacing-3;
  background:
    radial-gradient(120% 60% at 50% 0%, rgba($color-primary, 0.18), transparent 65%),
    linear-gradient(180deg, #15120f, #0a0908);
  box-shadow:
    0 1.2rem 3rem rgba(0, 0, 0, 0.7),
    inset 0 0 0 1px rgba($color-accent, 0.55),
    inset 0 0 0 4px rgba(10, 9, 8, 0.9),
    inset 0 0 0 5px rgba($color-accent, 0.14);
  color: $color-text;
  @include notched(10px);

  &--notice {
    grid-template-columns: 1fr auto;
    align-items: center;
    padding: $spacing-3 $spacing-4;
    background: linear-gradient(180deg, #15120f, #0a0908);
  }
}

.invite__eyebrow {
  @include ui-label(0.62rem);
  color: $color-primary-light;
  letter-spacing: 0.16em;
}

.invite__title {
  font-size: $font-size-lg;
  letter-spacing: 0.06em;
}

.invite__body {
  color: $color-text-muted;
  font-size: $font-size-sm;
  line-height: 1.5;
}

.invite__actions {
  display: flex;
  gap: $spacing-2;
  margin-top: $spacing-1;
}

.invite__btn {
  flex: 1;
  padding: 8px 14px;
  border: 1px solid rgba($color-accent, 0.35);
  border-radius: $border-radius-md;
  background: linear-gradient(180deg, #17140f, #0b0a08);
  color: $color-text;
  @include ui-label(0.7rem);
  cursor: pointer;
  transition: background $transition-fast, border-color $transition-fast, color $transition-fast;

  &:hover:not(:disabled) {
    border-color: $color-accent;
    color: $color-accent-light;
  }

  &--primary {
    @include button-major(0.7rem);
  }

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
}

.invite__close {
  border: 0;
  background: none;
  color: $color-text-muted;
  font-size: 1.2rem;
  cursor: pointer;

  &:hover { color: $color-accent-light; }
}

.invite-enter-active,
.invite-leave-active {
  transition: opacity $transition-base, transform $transition-base;
}

.invite-enter-from,
.invite-leave-to {
  opacity: 0;
  transform: translateY(-8px);
}
</style>
