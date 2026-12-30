<script setup lang="ts">
import { AIMED_EMOTES, SPECTATOR_EMOTES, TABLE_EMOTES, type AimedEmoteId, type EmoteRequest, type TableEmoteId, type TablePlayer } from '~/utils/play'

const { displayName } = usePlayerNames()

const props = defineProps<{
  players: TablePlayer[]
  you: string
  spectator: boolean
  disabled?: boolean
}>()
const emit = defineEmits<{ send: [request: EmoteRequest], close: [] }>()

// Spectators only cheer from the stands: they get their shorter list, numbered from 1.
const emoteIds = computed(() => (props.spectator ? [...SPECTATOR_EMOTES] : Object.keys(TABLE_EMOTES)) as TableEmoteId[])
const aimedIds = Object.keys(AIMED_EMOTES) as AimedEmoteId[]

// Seated players who can still be aimed at: everyone but you and those who left the game.
const targets = computed(() => props.players.filter(player => !player.conceded && player.key !== props.you))

// The aimed emote waiting for a target, when more than one player could take it.
const picking = ref<AimedEmoteId | null>(null)

function send(request: EmoteRequest) {
  if (props.disabled) return
  emit('send', request)
  emit('close')
}

function sendAimed(emote: AimedEmoteId) {
  if (props.disabled || !targets.value.length) return
  if (targets.value.length === 1) send({ emote, to: targets.value[0]!.key })
  else picking.value = emote
}

function onKey(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    event.preventDefault()
    emit('close')
    return
  }
  const target = event.target as HTMLElement | null
  if (target?.closest('input, textarea, select, [contenteditable]')) return
  if (event.ctrlKey || event.metaKey || event.altKey) return
  if (!/^[1-9]$/.test(event.key)) return
  const emote = emoteIds.value[Number(event.key) - 1]
  if (!emote) return
  event.preventDefault()
  send({ emote })
}

onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <div class="emotes" role="group" aria-label="Emotes" @click.stop>
    <div class="emotes__grid" role="menu" aria-label="Reactions">
      <button
        v-for="(id, index) in emoteIds" :key="id" type="button" role="menuitem"
        class="emotes__item" :disabled="disabled" :title="`${TABLE_EMOTES[id].label} (${index + 1})`" :aria-label="TABLE_EMOTES[id].label"
        @click="send({ emote: id })"
      >
        <kbd aria-hidden="true">{{ index + 1 }}</kbd>
        <span class="emotes__icon" aria-hidden="true">{{ TABLE_EMOTES[id].icon }}</span>
        <small>{{ TABLE_EMOTES[id].label }}</small>
      </button>
    </div>

    <section v-if="!spectator" class="emotes__aimed" aria-label="At a player">
      <h3>At a player</h3>
      <div v-if="!picking" class="emotes__row" role="menu" aria-label="Emotes aimed at a player">
        <button
          v-for="id in aimedIds" :key="id" type="button" role="menuitem"
          class="emotes__aim" :disabled="disabled || !targets.length"
          :title="targets.length ? AIMED_EMOTES[id].label : 'No other player to aim at'" :aria-label="AIMED_EMOTES[id].label"
          @click="sendAimed(id)"
        >
          <span aria-hidden="true">{{ AIMED_EMOTES[id].icon }}</span>
          <small>{{ AIMED_EMOTES[id].label }}</small>
        </button>
      </div>
      <div v-else class="emotes__pick" role="group" :aria-label="`Who gets ${AIMED_EMOTES[picking].label}`">
        <span class="emotes__pick-label"><span aria-hidden="true">{{ AIMED_EMOTES[picking].icon }}</span> to…</span>
        <button
          v-for="player in targets" :key="player.key" type="button"
          class="emotes__chip" :disabled="disabled" @click="send({ emote: picking, to: player.key })"
        >{{ displayName(player.name) }}</button>
        <button type="button" class="emotes__chip emotes__chip--back" title="Pick another emote" @click="picking = null">Back</button>
      </div>
    </section>

    <p class="emotes__hint">Middle-click the table or press P to ping a spot</p>
  </div>
</template>

<style lang="scss" scoped>
.emotes {
  display: grid;
  gap: $spacing-2;
  width: min(340px, calc(100vw - 24px));
  padding: $spacing-2;
  border: 1px solid rgba($color-accent, 0.3);
  border-radius: $border-radius-md;
  // Frosted glass: the table shows through, blurred.
  background: rgba(14, 12, 10, 0.55);
  -webkit-backdrop-filter: blur(14px) saturate(1.3);
  backdrop-filter: blur(14px) saturate(1.3);
  box-shadow: inset 0 1px 0 rgba(255, 240, 210, 0.08), 0 16px 36px -12px rgba(0, 0, 0, 0.95);

  button {
    border: 1px solid rgba($color-accent, 0.2);
    background: linear-gradient(180deg, #17140f, #0b0a08);
    color: $color-text;
    font: inherit;
    cursor: var(--cursor-pointer, pointer);
    transition: border-color $transition-fast, color $transition-fast;

    &:hover:not(:disabled),
    &:focus-visible {
      outline: none;
      border-color: $color-accent;
      color: $color-accent-light;
    }

    &:disabled {
      opacity: 0.4;
      cursor: var(--cursor-disabled, not-allowed);
    }
  }
}

.emotes__grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 6px;
}

.emotes__item {
  position: relative;
  display: grid;
  justify-items: center;
  gap: 2px;
  padding: 8px 4px 6px;
  border-radius: $border-radius-md;

  // Bare smileys, no box: the table's button chrome is cleared, also on hover.
  .emotes &,
  .emotes &:hover:not(:disabled) {
    border-color: transparent;
    background: none;
    box-shadow: none;
  }

  .emotes__icon {
    transition: transform $transition-fast;
  }

  &:hover:not(:disabled) .emotes__icon {
    transform: scale(1.18);
  }

  &:hover:not(:disabled) small,
  &:focus-visible small {
    color: $color-accent-light;
  }

  .emotes &:focus-visible {
    border-color: transparent;
    background: rgba($color-accent, 0.1);
  }

  kbd {
    position: absolute;
    top: 3px;
    left: 4px;
    min-width: 1.1em;
    padding: 0 3px;
    border: 1px solid rgba($color-accent, 0.3);
    border-radius: 3px;
    color: $color-text-muted;
    font: inherit;
    font-size: 0.58rem;
    line-height: 1.3;
    text-align: center;
  }

  small {
    color: $color-text-muted;
    font-size: 0.64rem;
    line-height: 1.15;
    text-align: center;
  }
}

.emotes__icon {
  font-size: 1.7rem;
  line-height: 1.2;
}

.emotes__aimed {
  display: grid;
  gap: 6px;
  padding-top: $spacing-2;
  border-top: 1px solid rgba($color-accent, 0.14);

  h3 {
    color: $color-accent;
    @include ui-label(0.62rem);
  }
}

.emotes__row {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}

.emotes__aim {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 8px;
  border-radius: $border-radius-md;
  font-size: 0.95rem;

  small {
    color: inherit;
    font-size: 0.68rem;
  }
}

.emotes__pick {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px;
}

.emotes__pick-label {
  color: $color-text-muted;
  font-size: $font-size-sm;
}

.emotes__chip {
  min-height: 26px;
  padding: 2px 10px;
  border-radius: 999px;
  font-size: $font-size-sm;

  &--back {
    margin-left: auto;
    color: $color-text-muted;
    font-size: 0.68rem;
  }
}

.emotes__hint {
  margin: 0;
  color: $color-text-muted;
  font-size: 0.68rem;
  text-align: center;
}

@media (prefers-reduced-motion: reduce) {
  .emotes button,
  .emotes__icon { transition: none; }
}
</style>
