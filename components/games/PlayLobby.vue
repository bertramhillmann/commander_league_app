<script setup lang="ts">
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import type { PodPick } from '~/utils/play'

const { displayName } = usePlayerNames()

// Mounted once in app.vue: keeps the Play lobby connected on every page, shows
// incoming invitations and drives the waiting tab.
startPlayLobby()
const {
  you, pod, pods, active, connected, canLaunch, locallyReady, error, notice, waitingTarget, invitation, isHost, joining, opening,
  canInvite, canWithdraw, accept, decline, pick, toggleReady, act, invite, uninvite, lobbyOpenedAt,
} = useReadyPod()
const { isDormant, standings } = useLeagueState()
const { presenceOf, isReachable } = usePlayerPresence()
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

// Who the lobby window offers to invite: online or away, in no pod, and still in the league.
const invitable = computed(() => {
  if (!pod.value || !canInvite.value) return []
  const busy = new Set([...pod.value.members, ...pods.value.flatMap(entry => entry.members)].map(member => member.key))
  // Players who are away are only known by key: the standings have their names.
  const known = new Map(standings.value.map(({ name }) => [normalizeDeckIdentityKey(name), name]))
  for (const { key, name } of active.value) known.set(key, name)
  return [...known]
    .map(([key, name]) => ({ key, name, away: presenceOf(name) === 'away' }))
    .filter(player => player.key !== you.value && !busy.has(player.key) && !isDormant(player.name) && isReachable(player.name))
    .sort((a, b) => Number(a.away) - Number(b.away) || displayName(a.name).localeCompare(displayName(b.name)))
})
const withdrawable = computed(() => pod.value?.members.map(member => member.key).filter(canWithdraw) ?? [])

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
    :joining="Boolean(joining)" :opening="opening" :invitable="invitable" :withdrawable="withdrawable"
    :opened-at="pod ? lobbyOpenedAt(pod.id) : undefined"
    @launch="act('launch')" @toggle-ready="toggleReady" @pick="pick" @leave="act('leave')"
    @invite="name => invite([name], '')" @uninvite="uninvite"
  />

  <Transition name="invite">
    <aside v-if="invitation" class="invite invite--call" role="alertdialog" aria-labelledby="invite-title" aria-describedby="invite-body">
      <div class="invite__fire" aria-hidden="true"><UIPlayEmbers :speed="2.5" :max="30" /></div>
      <span class="invite__corner invite__corner--tl" aria-hidden="true" />
      <span class="invite__corner invite__corner--br" aria-hidden="true" />

      <header class="invite__head">
        <span class="invite__sigil" aria-hidden="true">◆</span>
        <span class="invite__heading">Commander invitation</span>
      </header>
      <div class="invite__main">
        <span class="invite__icon" aria-hidden="true"><span>⚔&#xFE0E;</span></span>
        <div class="invite__text">
          <h2 id="invite-title" class="invite__title">{{ hostName }} invites you to play</h2>
          <p id="invite-body" class="invite__body">
            <template v-if="others.length">With {{ others.join(', ') }}. </template>
            Accept to choose your commander and ready up.
          </p>
        </div>
      </div>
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
// Same framed plate as the Missives panel (UINotifications).
.invite {
  position: fixed;
  z-index: 1200;
  top: 5rem;
  right: $spacing-4;
  width: min(25rem, calc(100vw - 2rem));
  border: 1px solid rgba($color-accent, 0.3);
  background: linear-gradient(180deg, #15120f, #0a0908);
  box-shadow:
    0 1.2rem 3rem rgba(0, 0, 0, 0.7),
    inset 0 0 0 3px rgba(10, 9, 8, 0.9),
    inset 0 0 0 4px rgba($color-accent, 0.1);
  color: $color-text;

  // An invitation burns: blood-red plate, smouldering glow and a running flame on the border.
  &--call {
    border-color: rgba($color-primary-light, 0.55);
    background:
      radial-gradient(120% 70% at 50% 0%, rgba($color-primary, 0.42), transparent 70%),
      linear-gradient(180deg, #1d0d0b, #0d0706);
    animation: invite-smoulder 2.4s ease-in-out infinite;

    // A tongue of fire running round the border, like the Play a game button.
    &::before {
      content: '';
      position: absolute;
      inset: -1px;
      z-index: 2;
      padding: 1px;
      background: conic-gradient(
        from var(--invite-flame-angle),
        transparent 0deg,
        transparent 160deg,
        rgba($color-primary-dark, 0.6) 230deg,
        rgba($color-primary, 0.9) 290deg,
        $color-primary-light 330deg,
        #f48034 352deg,
        transparent 360deg
      );
      -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
      -webkit-mask-composite: xor;
      mask: linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0);
      animation: invite-flame 3.4s linear infinite;
      pointer-events: none;
    }
  }

  &--notice {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: $spacing-2;
    align-items: center;
    padding: $spacing-3 $spacing-4;
  }
}

// Coals along the bottom edge; the embers drift up past the top of the plate.
.invite__fire {
  position: absolute;
  inset: -2.5rem 0 0;
  pointer-events: none;

  :deep(.play-embers__heat) {
    top: 55%;
  }
}

.invite__corner {
  position: absolute;
  width: 14px;
  height: 14px;
  border: 0 solid $color-primary-light;
  pointer-events: none;

  &--tl { top: 5px; left: 5px; border-top-width: 1px; border-left-width: 1px; }
  &--br { right: 5px; bottom: 5px; border-right-width: 1px; border-bottom-width: 1px; }
}

// Everything readable sits above the embers.
.invite__head,
.invite__main,
.invite__actions {
  position: relative;
  z-index: 1;
}

.invite__head {
  display: flex;
  align-items: center;
  gap: $spacing-2;
  padding: $spacing-3 $spacing-4;
  border-bottom: 1px solid rgba($color-primary-light, 0.28);
}

.invite__sigil {
  color: $color-primary-light;
  font-size: 0.7rem;
}

.invite__heading {
  font-family: $font-family-ornament;
  font-size: $font-size-lg;
  color: #e8624c; // ember, lifted to stay readable on the red plate
  letter-spacing: 0.04em;
}

.invite__main {
  display: grid;
  grid-template-columns: 34px minmax(0, 1fr);
  gap: $spacing-3;
  padding: $spacing-4 $spacing-4 $spacing-3;
}

.invite__icon {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  margin: 4px 3px;
  border: 1px solid rgba($color-primary-light, 0.8);
  background: rgba($color-primary, 0.35);
  color: $color-accent-light;
  font-size: 1rem;
  transform: rotate(45deg);

  // The glyph stays upright inside the turned square.
  > span {
    transform: rotate(-45deg);
  }
}

.invite__title {
  font-size: $font-size-lg;
  line-height: 1.3;
  letter-spacing: 0.04em;
  overflow-wrap: anywhere;
}

.invite__body {
  color: $color-text-muted;
  font-size: $font-size-sm;
  line-height: 1.5;

  .invite--call & {
    margin-top: 2px;
    color: #b3a99b; // a step above ash: the plate behind it glows
  }
}

.invite__actions {
  display: flex;
  gap: $spacing-2;
  padding: 0 $spacing-4 $spacing-4;
}

.invite__btn {
  flex: 1;
  padding: 8px 14px;
  border: 1px solid rgba($color-accent, 0.35);
  border-radius: 0;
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

@property --invite-flame-angle {
  syntax: '<angle>';
  inherits: false;
  initial-value: 0deg;
}

@keyframes invite-flame {
  to { --invite-flame-angle: 360deg; }
}

// The red glow throbs unevenly, like a forge.
@keyframes invite-smoulder {
  0%, 100% {
    box-shadow: 0 1.2rem 3rem rgba(0, 0, 0, 0.7), inset 0 0 0 3px rgba(10, 6, 5, 0.85), inset 0 0 0 4px rgba($color-primary-light, 0.2), 0 0 14px rgba($color-primary, 0.4);
  }
  30% {
    box-shadow: 0 1.2rem 3rem rgba(0, 0, 0, 0.7), inset 0 0 0 3px rgba(10, 6, 5, 0.85), inset 0 0 0 4px rgba($color-primary-light, 0.35), 0 0 28px rgba($color-primary-light, 0.5);
  }
  45% {
    box-shadow: 0 1.2rem 3rem rgba(0, 0, 0, 0.7), inset 0 0 0 3px rgba(10, 6, 5, 0.85), inset 0 0 0 4px rgba($color-primary-light, 0.25), 0 0 18px rgba($color-primary, 0.45);
  }
  70% {
    box-shadow: 0 1.2rem 3rem rgba(0, 0, 0, 0.7), inset 0 0 0 3px rgba(10, 6, 5, 0.85), inset 0 0 0 4px rgba(#f48034, 0.3), 0 0 32px rgba($color-primary-light, 0.55);
  }
}

@media (prefers-reduced-motion: reduce) {
  .invite--call,
  .invite--call::before {
    animation: none;
  }

  .invite--call {
    box-shadow: 0 1.2rem 3rem rgba(0, 0, 0, 0.7), inset 0 0 0 3px rgba(10, 6, 5, 0.85), inset 0 0 0 4px rgba($color-primary-light, 0.25), 0 0 20px rgba($color-primary-light, 0.45);
  }
}
</style>
