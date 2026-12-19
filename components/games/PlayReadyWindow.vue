<script setup lang="ts">
import { MIN_RECORDED_PLAYERS, type PlayPresence, type ReadyPod } from '~/utils/play'

const { displayName } = usePlayerNames()

const props = defineProps<{
  target: HTMLElement
  pod: ReadyPod | null
  active: PlayPresence[]
  you: string
  isHost: boolean
  connected: boolean
  canLaunch: boolean
  locallyReady: boolean
  error: string
  // Your own saved commanders, with art where it is known.
  commanders: string[]
  art: Record<string, string>
  decksLoading: boolean
}>()
const emit = defineEmits<{ launch: [], toggleReady: [], pick: [commander: string], leave: [] }>()

// Choosing a commander locks in with a sound, made in this tab, where the click happened.
function pick(commander: string) {
  if (self.value?.commander !== commander) playLockSound(props.target?.ownerDocument.defaultView)
  emit('pick', commander)
}

// The ready check lives in its own tab, which starts out blank. Copy the
// app's stylesheets and fonts into it so it looks like the rest of the app.
watch(() => props.target, (target) => {
  const doc = target?.ownerDocument
  if (!doc || doc === document || doc.head.querySelector('[data-app-style]')) return
  for (const node of document.head.querySelectorAll('style, link[rel="stylesheet"], link[rel="preconnect"]')) {
    const copy = doc.importNode(node, true) as HTMLElement
    copy.dataset.appStyle = ''
    doc.head.append(copy)
  }
}, { immediate: true })

const activeKeys = computed(() => new Set(props.active.map(player => player.key)))
const self = computed(() => props.pod?.members.find(member => member.key === props.you))
const seats = computed(() => (props.pod?.members ?? []).map((member) => {
  const ready = Boolean(props.pod?.ready.includes(member.key))
  const state = ready ? 'ready' : !member.accepted ? 'invited' : activeKeys.value.has(member.key) ? 'present' : 'away'
  const status = { ready: 'Ready', invited: 'Invited', present: 'Choosing', away: 'Away' }[state]
  return { ...member, ready, state, status }
}))
// A pod too small for the league still plays; its result is never recorded.
const unrecorded = computed(() => seats.value.length > 1 && seats.value.length < MIN_RECORDED_PLAYERS)
const readyCount = computed(() => seats.value.filter(seat => seat.ready).length)
const busy = computed(() => !props.connected || !props.pod || props.pod.starting)
const locked = computed(() => !props.connected || Boolean(props.pod?.starting))
const status = computed(() => {
  if (!props.connected) return 'Reconnecting to Play…'
  if (!props.pod) return 'This invitation has ended.'
  if (props.pod.starting) return 'Importing cardpool decks and opening the table…'
  if (props.canLaunch) return 'Everyone is ready. Click Create Game to open the table for the whole pod.'
  if (seats.value.some(seat => seat.state === 'invited')) return 'Waiting for invited players to accept.'
  return 'Waiting for every player to choose a commander and ready up.'
})
</script>

<template>
  <Teleport :to="target">
    <!-- The login page's ember storm, filling the whole tab behind the card. -->
    <div class="ready-backdrop">
      <UIFirestormBackground />
    </div>
    <main class="ready" :class="{ 'ready--busy': busy, 'ready--go': canLaunch }">
      <p class="ready__eyebrow">Commander table</p>
      <h1 class="ready__title">{{ self && !locallyReady ? 'Choose your commander' : 'Ready check' }}</h1>

      <!-- Your own pick comes first; Ready sits right under it. -->
      <section v-if="self" class="ready__pick" aria-label="Your commander">
        <p v-if="decksLoading && !commanders.length" class="ready__hint">Loading your decks…</p>
        <p v-else-if="!commanders.length" class="ready__hint ready__hint--warn">
          You need a legal Cardpool deck to play. Faulty decks can't be picked: fix them in your Cardpool first.
        </p>
        <ul v-else class="ready__commanders" role="listbox" aria-label="Your commanders">
          <li v-for="commander in commanders" :key="commander">
            <button
              type="button" role="option" class="ready__commander"
              :class="{ 'ready__commander--on': self.commander === commander }"
              :aria-selected="self.commander === commander" :disabled="locked"
              @click="pick(commander)"
            >
              <img v-if="art[commander]" :src="art[commander]" alt="" loading="lazy">
              <span v-else class="ready__commander-blank" />
              <span class="ready__commander-name">{{ commander }}</span>
            </button>
          </li>
        </ul>
        <button
          type="button" class="ready__btn ready__btn--primary ready__btn--wide"
          :disabled="locked || !self.commander" @click="emit('toggleReady')"
        >{{ locallyReady ? 'Unready' : self.commander ? `Ready with ${self.commander}` : 'Ready' }}</button>
      </section>

      <div class="ready__sigil" aria-hidden="true">
        <span class="ready__ring ready__ring--outer" />
        <span class="ready__ring ready__ring--inner" />
        <span class="ready__core" />
      </div>

      <p class="ready__status" role="status">{{ status }}</p>
      <p v-if="unrecorded" class="ready__hint">Games with two players are not recorded in the game history.</p>

      <div v-if="seats.length" class="ready__meter" :aria-label="`${readyCount} of ${seats.length} players ready`">
        <span class="ready__meter-fill" :style="{ width: `${readyCount / seats.length * 100}%` }" />
      </div>

      <ul v-if="seats.length" class="ready__seats">
        <li v-for="seat in seats" :key="seat.key" class="ready__seat" :class="`ready__seat--${seat.state}`">
          <span class="ready__pip" aria-hidden="true" />
          <div class="ready__who">
            <strong>{{ displayName(seat.name) }}<template v-if="seat.key === you"> (you)</template></strong>
            <span>{{ seat.commander || (seat.accepted ? 'Choosing a commander…' : 'Has not answered yet') }}</span>
          </div>
          <span class="ready__state">{{ seat.status }}</span>
        </li>
      </ul>

      <p v-if="error" class="ready__error" role="alert">{{ error }}</p>

      <div v-if="pod" class="ready__actions">
        <button type="button" class="ready__btn ready__btn--primary" :disabled="!canLaunch" @click="emit('launch')">
          {{ pod.starting ? 'Loading decks…' : 'Create Game' }}
        </button>
        <button type="button" class="ready__btn" :disabled="locked" @click="emit('leave')">
          {{ isHost ? 'Cancel pod' : 'Leave pod' }}
        </button>
      </div>
    </main>
  </Teleport>
</template>

<style lang="scss" scoped>
// Same ground as the login page; fixed, so it covers the tab however the card scrolls.
.ready-backdrop {
  position: fixed;
  inset: 0;
  z-index: 0;
  pointer-events: none;
  background:
    radial-gradient(60% 55% at 50% 0%, rgba($color-primary-dark, 0.16), transparent 70%),
    radial-gradient(70% 50% at 50% 100%, rgba($color-primary-dark, 0.2), transparent 70%),
    #050404;
}

.ready {
  position: relative;
  z-index: 1;
  width: min(34rem, calc(100vw - 2rem));
  padding: $spacing-6 $spacing-6 $spacing-4;
  background: linear-gradient(180deg, rgba(18, 16, 14, 0.95), rgba(11, 10, 9, 0.97));
  box-shadow:
    0 2rem 5rem rgba(0, 0, 0, 0.6),
    inset 0 0 0 4px rgba(11, 10, 9, 0.9),
    inset 0 0 0 5px rgba($color-accent, 0.16);
  color: $color-text;
  text-align: center;
  @include notched(12px);
}

.ready__eyebrow {
  @include ui-label;
  color: $color-accent;
  letter-spacing: 0.18em;
}

.ready__title {
  margin-top: $spacing-1;
  font-size: $font-size-2xl;
  letter-spacing: 0.12em;
}

// ── Commander picker ────────────────────────────────────────────────────────

.ready__pick {
  display: grid;
  gap: $spacing-3;
  margin-top: $spacing-4;
  padding-bottom: $spacing-4;
  border-bottom: 1px solid $border-color;
}

.ready__hint {
  color: $color-text-muted;
  font-size: $font-size-sm;

  &--warn { color: $color-primary-light; }
}

.ready__commanders {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(9.5rem, 1fr));
  gap: $spacing-2;
  max-height: 46vh;
  padding: 2px;
  overflow: auto;
  list-style: none;
}

.ready__commander {
  position: relative;
  display: block;
  width: 100%;
  aspect-ratio: 4 / 3;
  padding: 0;
  border: 0;
  overflow: hidden;
  background: #0c0b0a;
  box-shadow: inset 0 0 0 1px rgba($color-accent, 0.2);
  cursor: pointer;
  transition: box-shadow $transition-fast, transform $transition-fast;

  img,
  .ready__commander-blank {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    opacity: 0.7;
    transition: opacity $transition-fast;
  }

  .ready__commander-blank {
    background: radial-gradient(ellipse at 50% 30%, rgba($color-accent, 0.12), transparent 70%), #13110f;
  }

  &:hover:not(:disabled) {
    box-shadow: inset 0 0 0 1px rgba($color-accent, 0.7);

    img { opacity: 0.95; }
  }

  &--on {
    box-shadow: inset 0 0 0 2px $color-accent, 0 0 18px -4px rgba($color-accent, 0.7);

    img { opacity: 1; }
  }

  &:disabled { cursor: not-allowed; }
}

.ready__commander-name {
  position: absolute;
  inset: auto 0 0;
  padding: 18px 8px 6px;
  background: linear-gradient(180deg, transparent, rgba(4, 4, 4, 0.92) 55%);
  color: $color-text;
  font-family: $font-family-ui;
  font-size: 0.72rem;
  font-weight: $font-weight-semibold;
  letter-spacing: 0.03em;
  line-height: 1.2;
  text-align: left;
}

.ready__commander--on .ready__commander-name { color: $color-accent-light; }

// Two counter-rotating squares around a smouldering diamond, as on the app's
// loading screen. It turns while the pod is still settling and rests once
// everyone is ready.
.ready__sigil {
  position: relative;
  width: 3.5rem;
  height: 3.5rem;
  margin: $spacing-4 auto $spacing-2;
}

.ready__ring--outer,
.ready__ring--inner,
.ready__core {
  position: absolute;
  inset: 50%;
}

.ready__ring--outer {
  width: 72%;
  height: 72%;
  transform: translate(-50%, -50%);
  border: 1px solid rgba($color-accent, 0.6);
  box-shadow: 0 0 1.2rem rgba($color-primary, 0.25), inset 0 0 0.8rem rgba($color-primary, 0.2);
}

.ready__ring--inner {
  width: 72%;
  height: 72%;
  transform: translate(-50%, -50%) rotate(45deg);
  border: 1px solid rgba($color-primary-light, 0.55);
}

.ready__core {
  width: 18%;
  height: 18%;
  transform: translate(-50%, -50%) rotate(45deg);
  background: linear-gradient(135deg, $color-accent, $color-primary-light 55%, $color-primary-dark);
  box-shadow: 0 0 1.4rem rgba($color-primary-light, 0.55);
}

.ready:not(.ready--go),
.ready--busy {
  .ready__ring--outer { animation: ready-spin 9s linear infinite; }
  .ready__ring--inner { animation: ready-spin-reverse 9s linear infinite; }
  .ready__core { animation: ready-pulse 2.2s ease-in-out infinite; }
}

.ready--go:not(.ready--busy) {
  .ready__ring--outer { border-color: $color-accent; box-shadow: 0 0 1.6rem rgba($color-accent, 0.45); }
  .ready__core { background: linear-gradient(135deg, $color-accent-light, $color-accent); box-shadow: 0 0 1.6rem rgba($color-accent, 0.7); }
}

.ready__status {
  min-height: 3em;
  color: $color-text-muted;
  font-size: $font-size-sm;
  line-height: 1.5;
}

.ready__meter {
  position: relative;
  height: 2px;
  margin: $spacing-3 0 $spacing-2;
  overflow: hidden;
  background: rgba($color-accent, 0.12);
}

.ready__meter-fill {
  position: absolute;
  inset: 0 auto 0 0;
  background: linear-gradient(90deg, $color-primary-light, $color-accent);
  box-shadow: 0 0 0.8rem rgba($color-accent, 0.5);
  transition: width $transition-slow;
}

.ready__seats {
  margin: 0 0 $spacing-4;
  padding: 0;
  list-style: none;
  text-align: left;
}

.ready__seat {
  display: flex;
  align-items: center;
  gap: $spacing-3;
  padding: $spacing-2 $spacing-1;
  border-bottom: 1px solid $border-color;
}

.ready__pip {
  flex: none;
  width: 7px;
  height: 7px;
  transform: rotate(45deg);
  background: $color-text-muted;
  opacity: 0.5;
  transition: background $transition-base, box-shadow $transition-base, opacity $transition-base;
}

.ready__who {
  flex: 1;
  min-width: 0;
  display: grid;

  strong {
    font-family: $font-family-ui;
    font-weight: $font-weight-semibold;
    letter-spacing: 0.04em;
    color: $color-text;
  }

  span {
    overflow: hidden;
    color: $color-text-muted;
    font-size: $font-size-sm;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
}

.ready__state {
  padding: 2px 8px;
  border: 1px solid rgba($color-text-muted, 0.35);
  color: $color-text-muted;
  @include ui-label(0.62rem);
  white-space: nowrap;
}

.ready__seat--present {
  .ready__pip { background: $color-accent; opacity: 1; }
  .ready__state { border-color: rgba($color-accent, 0.5); color: $color-accent; }
}

.ready__seat--ready {
  .ready__pip { background: $color-secondary; opacity: 1; box-shadow: 0 0 8px rgba($color-secondary, 0.7); }
  .ready__state { border-color: rgba($color-secondary, 0.5); background: rgba($color-secondary, 0.08); color: $color-secondary; }
}

.ready__error {
  margin-bottom: $spacing-3;
  padding: $spacing-2 $spacing-3;
  border: 1px solid rgba($color-danger, 0.35);
  background: rgba($color-danger, 0.1);
  color: $color-primary-light;
  font-size: $font-size-sm;
}

.ready__actions {
  display: flex;
  justify-content: center;
  flex-wrap: wrap;
  gap: $spacing-3;
}

.ready__btn {
  min-width: 8.5rem;
  padding: 9px 18px;
  border: 1px solid rgba($color-accent, 0.35);
  border-radius: $border-radius-md;
  background: linear-gradient(180deg, #17140f, #0b0a08);
  color: $color-text;
  @include ui-label(0.72rem);
  cursor: pointer;
  transition: background $transition-fast, border-color $transition-fast, color $transition-fast;

  &:hover:not(:disabled) {
    border-color: $color-accent;
    color: $color-accent-light;
  }

  &--primary {
    @include button-major(0.72rem);
  }

  &--wide {
    width: 100%;
    padding: 11px 18px;
    font-size: 0.78rem;
  }

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
    box-shadow: none;
  }
}

@keyframes ready-spin {
  from { transform: translate(-50%, -50%) rotate(0deg); }
  to { transform: translate(-50%, -50%) rotate(360deg); }
}

@keyframes ready-spin-reverse {
  from { transform: translate(-50%, -50%) rotate(405deg); }
  to { transform: translate(-50%, -50%) rotate(45deg); }
}

@keyframes ready-pulse {
  0%, 100% { transform: translate(-50%, -50%) rotate(45deg) scale(0.9); opacity: 0.8; }
  50% { transform: translate(-50%, -50%) rotate(45deg) scale(1.1); opacity: 1; }
}

@media (prefers-reduced-motion: reduce) {
  .ready__ring--outer,
  .ready__ring--inner,
  .ready__core {
    animation: none !important;
  }
}
</style>
