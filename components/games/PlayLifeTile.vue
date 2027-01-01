<script setup lang="ts">
import type { TablePlayer } from '~/utils/play'

const { displayName } = usePlayerNames()

type Threat = { id: string, name: string, image?: string, owner: string, ownerKey: string }

const props = defineProps<{
  player: TablePlayer
  // Every commander that can deal this player damage, the player's own last.
  threats: Threat[]
  current: boolean
  canPlay: boolean
  you: string
  // Your own tile beside the hand: larger, with the lock only you can see.
  big?: boolean
  // A tile on the battlefield: the big tile's keys and medallions, a size smaller. Every one
  // is the same size, its commanders in a single row.
  board?: boolean
  // Folded away: only the total. Click for one less, right-click for one more (Shift: 5).
  mini?: boolean
  // Beside a player's portrait outside the fixed table: the total and its keys, then the
  // commanders, in one row. Sized in table pixels, the same on every screen.
  row?: boolean
}>()
// inspect: the commander under the pointer (null once it leaves), for the Alt preview.
const emit = defineEmits<{ life: [delta: number], damage: [commander: string, delta: number], lock: [locked: boolean], inspect: [commander: Threat | null] }>()

const own = computed(() => props.player.key === props.you)
const locked = computed(() => Boolean(props.player.lifeLocked))
// Others cannot touch a locked life total; its player always can.
const disabled = computed(() => !props.canPlay || props.player.conceded || (locked.value && !own.value))
const lockedNote = computed(() => locked.value && !own.value ? ` · ${displayName(props.player.name)} locked their life total` : '')

// 0 at full health, 1 at death: the nearer of 0 life or 21 damage from one commander.
// Squared, so the tile warms slowly at first and turns red fast near the end.
const danger = computed(() => {
  const life = Math.min(1, Math.max(0, 1 - props.player.life / 40))
  const damage = Math.max(0, ...props.threats.map(commander => Math.min(1, (props.player.damage[commander.id] ?? 0) / 21)))
  const worst = Math.max(life, damage)
  return Number((worst * worst).toFixed(3))
})

// Which way the total last moved, so the big number can jump that way. Unset until it first changes.
const moved = ref<'up' | 'down'>()
watch(() => props.player.life, (life, before) => { moved.value = life > before ? 'up' : 'down' })

// How far a commander is towards the lethal 21, for the ring around its medallion.
function dealtStyle(commander: string) {
  return { '--dealt': Math.min(1, (props.player.damage[commander] ?? 0) / 21).toFixed(3) }
}

function artStyle(image?: string) {
  return image ? { backgroundImage: `url(${JSON.stringify(image)})` } : undefined
}

// Shift-click changes life by 5.
function lifeStep(sign: 1 | -1, event: MouseEvent) {
  emit('life', sign * (event.shiftKey ? 5 : 1))
}

// The total itself, folded or not: a click takes one away, a right-click gives one, like the
// life totals in the table bar.
function totalStep(event: MouseEvent, sign: 1 | -1) {
  if (!disabled.value) lifeStep(sign, event)
}

// Click a commander chip for one more damage, right-click (or Shift-click) for one less.
function damageStep(commander: string, sign: 1 | -1) {
  if (sign < 0 && !(props.player.damage[commander] ?? 0)) return
  emit('damage', commander, sign)
}
</script>

<template>
  <!-- Wrapped, so the table's own button styles (which reach a component's root) leave it be. -->
  <span v-if="mini" class="life-mini-wrap">
    <button
      type="button" class="life-mini"
      :class="{ 'life-mini--current': current, 'life-mini--out': player.conceded, 'life-mini--dead': danger >= 1, 'life-mini--sealed': locked }"
      :style="{ '--danger': danger }" :aria-disabled="disabled"
      :aria-label="`${displayName(player.name)}: ${player.life} life. Click to take one, right-click to give one (Shift: 5).`"
      :title="`${displayName(player.name)} · click −1 · right-click +1 · Shift ±5${lockedNote}`"
      @click="totalStep($event, -1)" @contextmenu.prevent.stop="totalStep($event, 1)"
    >{{ player.life }}</button>
  </span>
  <article
    v-else
    :aria-label="`Life and commander damage: ${displayName(player.name)}`"
    class="life-tile"
    :class="{
      'life-tile--current': current,
      'life-tile--out': player.conceded,
      'life-tile--dead': danger >= 1,
      'life-tile--big': big || board,
      'life-tile--row': row,
      'life-tile--board': board,
      'life-tile--many': threats.length > 5,
      'life-tile--locked': locked && !own,
      'life-tile--sealed': locked,
    }"
    :style="{ '--danger': danger }"
  >
    <div class="life-tile__life">
      <button type="button" :aria-label="`Remove life from ${displayName(player.name)} (Shift: 5)`" :title="`−1 · Shift −5${lockedNote}`" :disabled="disabled" @click="lifeStep(-1, $event)"><svg class="life-tile__sign" viewBox="0 0 12 12" aria-hidden="true"><path d="M2 6h8" /></svg></button>
      <!-- Keyed by its value, so every change plays the jump again. -->
      <strong
        :key="player.life" :class="[moved && `life-tile__total--${moved}`, { 'life-tile__total--live': !disabled }]"
        :title="`click −1 · right-click +1 · Shift ±5${lockedNote}`"
        @click="totalStep($event, -1)" @contextmenu.prevent.stop="totalStep($event, 1)"
      >{{ player.life }}</strong>
      <button type="button" :aria-label="`Add life to ${displayName(player.name)} (Shift: 5)`" :title="`+1 · Shift +5${lockedNote}`" :disabled="disabled" @click="lifeStep(1, $event)"><svg class="life-tile__sign" viewBox="0 0 12 12" aria-hidden="true"><path d="M2 6h8M6 2v8" /></svg></button>
      <button
        v-if="own && (big || board || row)" type="button" class="life-tile__lock" :class="{ 'life-tile__lock--on': locked }"
        :aria-pressed="locked" :disabled="!canPlay"
        :aria-label="locked ? 'Unlock your life total' : 'Lock your life total'"
        :title="locked ? 'Locked: only you can change your life and commander damage. Click to unlock.' : 'Lock your life and commander damage so only you can change them'"
        @click="emit('lock', !locked)"
      >
        <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5">
          <rect x="3" y="7" width="10" height="7" rx="1" />
          <path :d="locked ? 'M5 7V5a3 3 0 0 1 6 0v2' : 'M5 7V5a3 3 0 0 1 5.8-1'" />
        </svg>
      </button>
    </div>
    <!-- Every commander at once, the player's own last: its art, and the damage it has dealt this player. -->
    <ul v-if="threats.length" class="life-tile__cmd" :style="{ '--count': threats.length }" :aria-label="`Commander damage taken by ${displayName(player.name)}`">
      <!-- Hover events sit on the item: a disabled chip may not report them itself. -->
      <li v-for="commander in threats" :key="commander.id" @mouseenter="emit('inspect', commander)" @mouseleave="emit('inspect', null)">
        <button
          type="button" class="cmd-chip"
          :class="{
            'cmd-chip--own': commander.ownerKey === player.key,
            'cmd-chip--hit': (player.damage[commander.id] ?? 0) > 0,
            'cmd-chip--hot': (player.damage[commander.id] ?? 0) >= 15,
            'cmd-chip--lethal': (player.damage[commander.id] ?? 0) >= 21,
          }"
          :style="dealtStyle(commander.id)"
          :title="`${commander.name} · ${displayName(commander.owner)}`"
          :aria-label="`${commander.name} commander damage to ${displayName(player.name)}: ${player.damage[commander.id] ?? 0}. Click to add one, right-click to remove one.`"
          :disabled="disabled"
          @click="damageStep(commander.id, $event.shiftKey ? -1 : 1)"
          @contextmenu.prevent="damageStep(commander.id, -1)"
        >
          <span class="cmd-chip__art" :style="artStyle(commander.image)" aria-hidden="true" />
          <span v-if="!commander.image" class="cmd-chip__initial" aria-hidden="true">{{ commander.name.charAt(0) }}</span>
          <span class="cmd-chip__value">{{ player.damage[commander.id] ?? 0 }}</span>
        </button>
      </li>
    </ul>
  </article>
</template>

<style lang="scss" scoped>
// The tile's gilt, as variables: a locked life total (seen by everyone) turns them to pewter,
// and --danger still runs them red.
.life-tile,
.life-mini {
  --gold: #{$color-accent};
  --gold-light: #{$color-accent-light};
  --gold-dark: #{$color-accent-dark};
  --gold-pale: #fff1cf;
  --key-top: #2e271d;
  --key-bottom: #15110c;
  --key-hover-top: #43382a;
  --key-hover-bottom: #1f1911;

  &.life-tile--sealed,
  &.life-mini--sealed {
    --gold: #a3a3a3;
    --gold-light: #d2d2d2;
    --gold-dark: #575757;
    --gold-pale: #f1f1f1;
    --key-top: #2a2a2a;
    --key-bottom: #131313;
    --key-hover-top: #3b3b3b;
    --key-hover-bottom: #1b1b1b;
  }
}

.life-tile {
  // --danger (0–1, set inline) blends every gold and smoke tone of the tile towards blood red.
  --danger: 0;
  --heat: calc(var(--danger) * 100%);
  --cool: calc(100% - var(--heat));
  --glow: color-mix(in srgb, var(--gold) 0%, transparent);
  --edge: var(--gold);
  --rim: color-mix(in srgb, var(--edge) var(--cool), #ff4a32);
  // An opponent's tile sits at the top of their narrow zone column: the total over a row of
  // commander chips, four to a row.
  --chip: 19px;
  position: relative;
  flex: none;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
  padding: 3px 4px;
  border: 1px solid transparent;
  cursor: var(--cursor-default, default);
  // A thin edge, brighter at the corners, over dark smoked glass; both run red with --danger.
  background:
    linear-gradient(
      180deg,
      color-mix(in srgb, rgba(22, 19, 16, 0.84) var(--cool), rgba(118, 16, 11, 0.9)),
      color-mix(in srgb, rgba(8, 7, 6, 0.9) var(--cool), rgba(46, 5, 4, 0.94))
    ) padding-box,
    linear-gradient(
      140deg,
      var(--rim),
      color-mix(in srgb, var(--rim) 14%, transparent) 38%,
      color-mix(in srgb, var(--rim) 14%, transparent) 62%,
      var(--rim)
    ) border-box;
  box-shadow:
    0 4px 12px -6px rgba(0, 0, 0, 0.95),
    0 0 calc(10px + var(--danger) * 16px) -4px color-mix(in srgb, var(--glow) var(--cool), rgba(255, 64, 40, 0.8));
  transition: box-shadow $transition-base, opacity $transition-base, filter $transition-base;

  &--current {
    --glow: color-mix(in srgb, var(--gold) 55%, transparent);
    --edge: var(--gold-light);
  }

  // At 0 life or 21 commander damage the whole tile throbs.
  &--dead { animation: life-throb 1.4s ease-in-out infinite; }

  // Ghost steppers either side of the total.
  .life-tile__life button {
    display: inline-grid;
    place-items: center;
    min-height: 0;
    width: 20px;
    height: 20px;
    padding: 0;
    border: 1px solid transparent;
    border-radius: 50%;
    background: transparent;
    color: $color-text-muted;
    font-size: 1rem;
    letter-spacing: 0;
    cursor: var(--cursor-pointer, pointer);

    &:hover:not(:disabled) {
      border-color: color-mix(in srgb, var(--gold) 45%, transparent);
      background: color-mix(in srgb, var(--gold) 8%, transparent);
      color: var(--gold-light);
    }

    &:disabled {
      opacity: 0.4;
      cursor: var(--cursor-disabled, not-allowed);
    }
  }

  // Drawn rather than typed, so the sign sits dead centre whatever the font's metrics.
  .life-tile__sign {
    width: 0.62em;
    height: 0.62em;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.7;
    stroke-linecap: round;
  }

  // Your own tile left of the hand: a large total between two raised keys, the commander
  // medallions beneath it.
  &--big {
    --chip: 40px;
    flex-direction: column;
    justify-content: center;
    gap: 7px;
    width: 15.5rem;
    padding: 8px 10px 10px;
    box-shadow:
      inset 0 1px 0 rgba(255, 240, 210, 0.1),
      inset 0 0 0 3px rgba(4, 4, 4, 0.4),
      inset 0 0 0 4px color-mix(in srgb, var(--rim) 16%, transparent),
      0 10px 22px -10px #000,
      0 0 calc(18px + var(--danger) * 16px) -4px color-mix(in srgb, var(--glow) var(--cool), rgba(255, 64, 40, 0.8));

    .life-tile__life {
      gap: 8px;

      strong { min-width: 5.4rem; font-size: 3.1rem; }

      // Raised keys: they stand on a dark edge and sink onto it when pressed.
      button {
        width: 40px;
        height: 40px;
        border-color: color-mix(in srgb, var(--gold) 38%, transparent);
        border-radius: $border-radius-md;
        background: linear-gradient(180deg, var(--key-top), var(--key-bottom));
        color: var(--gold-light);
        font-size: 1.6rem;
        line-height: 1;
        box-shadow: inset 0 1px 0 rgba(255, 240, 210, 0.16), 0 3px 0 #050403, 0 6px 10px -3px #000;
        transition: transform 70ms ease, box-shadow 70ms ease, border-color $transition-fast, background $transition-fast;

        &:hover:not(:disabled) {
          border-color: var(--gold);
          background: linear-gradient(180deg, var(--key-hover-top), var(--key-hover-bottom));
        }

        &:active:not(:disabled) {
          transform: translateY(3px);
          box-shadow: inset 0 2px 5px rgba(0, 0, 0, 0.7), 0 0 0 #050403;
        }
      }
    }

    .life-tile__cmd {
      flex-wrap: wrap;
      justify-content: center;
      gap: 7px;
      width: 100%;
      padding: 8px 0 0;
      border-left: 0;
      border-top: 1px solid color-mix(in srgb, var(--gold) 18%, transparent);
    }
  }

  // Low or narrow screens: everything a size down, so the tile stays clear of the battlefield.
  @media (max-height: 800px), (max-width: 1439px) {
    &--big {
      --chip: 34px;
      gap: 5px;
      padding: 5px 10px 8px;

      .life-tile__life {
        strong { font-size: 2.4rem; }

        button { width: 34px; height: 34px; font-size: 1.4rem; }
      }

      .life-tile__cmd { padding-top: 6px; }
    }
  }

  // Partners all round: smaller medallions, so they still fit one line.
  &--big.life-tile--many {
    --chip: 32px;
    width: 17.5rem;

    .life-tile__cmd { gap: 2px; }
  }

  // Just past 1700px the hand controls move up beside the tile and leave its column tight.
  @media (min-width: 1700px) and (max-width: 1899px) {
    &--big {
      width: 13rem;

      .life-tile__life {
        gap: 3px;

        strong { min-width: 4.4rem; font-size: 2.7rem; }
      }
    }

    &--big.life-tile--many {
      --chip: 29px;
      width: 15.4rem;
    }
  }

  // Narrow screens: no wider than it must be, as the hand controls beside it cannot wrap.
  @media (max-width: 1439px) {
    &--big {
      width: 11.4rem;

      .life-tile__life {
        gap: 3px;

        strong { min-width: 4.2rem; }
      }

      .life-tile__cmd { gap: 5px; }
    }

    &--big.life-tile--many {
      --chip: 29px;
      width: 15.4rem;
    }
  }
}


// Outside the fixed table, under a player's name: keys, total and commanders in one row, in
// table pixels (no screen-size steps), so it reads the same on every screen.
.life-tile.life-tile--row {
  --chip: 30px;
  flex-direction: row;
  align-items: center;
  gap: 8px;
  padding: 4px 8px;

  .life-tile__life {
    gap: 5px;

    strong { min-width: 3rem; font-size: 2rem; }

    button {
      width: 28px;
      height: 28px;
      border-color: color-mix(in srgb, var(--gold) 38%, transparent);
      border-radius: $border-radius-md;
      background: linear-gradient(180deg, var(--key-top), var(--key-bottom));
      color: var(--gold-light);
      box-shadow: inset 0 1px 0 rgba(255, 240, 210, 0.16), 0 3px 0 #050403;

      &:hover:not(:disabled) { border-color: var(--gold); }
    }

    // In the row, after the keys, instead of hanging outside the tile.
    .life-tile__lock { position: static; width: 24px; height: 24px; }
  }

  .life-tile__cmd {
    flex-wrap: nowrap;
    gap: 5px;
    width: auto;
    padding: 0 0 0 8px;
    border-top: 0;
    border-left: 1px solid color-mix(in srgb, var(--gold) 18%, transparent);
  }
}

.life-tile__life {
  display: flex;
  align-items: center;
  gap: 1px;

  strong {
    min-width: 2.4ch;
    font-family: $font-family-ui;
    font-size: 1.35rem;
    font-weight: $font-weight-bold;
    line-height: 1;
    text-align: center;
    font-variant-numeric: tabular-nums;
    background: linear-gradient(
      180deg,
      color-mix(in srgb, var(--gold-pale) var(--cool), #ffc9b8),
      color-mix(in srgb, var(--gold) var(--cool), #f0472f) 70%,
      color-mix(in srgb, var(--gold-dark) var(--cool), $color-primary-dark)
    );
    -webkit-background-clip: text;
    background-clip: text;
    color: transparent;
    filter: drop-shadow(0 0 10px color-mix(in srgb, color-mix(in srgb, var(--gold) 25%, transparent) var(--cool), rgba(255, 70, 40, 0.5)));
  }
}

// Outside the tile beside its top edge, so the tile needs no room for it. The seat moves it to the
// other side when the tile lies against the seat's right edge.
.life-tile .life-tile__life .life-tile__lock {
  position: absolute;
  top: 0;
  left: calc(100% + 5px);
  width: 26px;
  height: 26px;
  border-color: color-mix(in srgb, var(--gold) 30%, transparent);
  border-radius: $border-radius-md;
  background: linear-gradient(180deg, rgba(22, 19, 16, 0.92), rgba(8, 7, 6, 0.95));
  color: $color-text-muted;
  box-shadow: 0 4px 12px -6px rgba(0, 0, 0, 0.95);

  &--on {
    border-color: color-mix(in srgb, var(--gold) 60%, transparent);
    background: color-mix(in srgb, var(--gold) 14%, transparent);
    color: var(--gold-light);
  }
}

.life-tile--big .life-tile__total {
  &--up { animation: life-up 260ms ease-out; }
  &--down { animation: life-down 260ms ease-out; }
}

// The total takes clicks too: −1, or +1 on a right-click.
.life-tile__total--live {
  cursor: pointer;
  user-select: none;
}

// One round chip per opposing commander, its art behind the damage it has dealt.
.life-tile__cmd {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 2px;
  width: 100%;
  margin: 0;
  padding: 3px 0 0;
  border-top: 1px solid rgba($color-accent, 0.14);
  list-style: none;
}

.cmd-chip {
  position: relative;
  display: grid;
  place-items: center;
  width: var(--chip);
  min-height: 0;
  height: var(--chip);
  padding: 0;
  overflow: hidden;
  border: 1px solid rgba($color-accent, 0.3);
  border-radius: 50%;
  background: #15120f;
  color: $color-text;
  letter-spacing: 0;
  box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.6);
  filter: grayscale(0.85) brightness(0.65);
  cursor: var(--cursor-pointer, pointer);
  transition: filter $transition-fast, border-color $transition-fast, box-shadow $transition-fast, transform $transition-fast;

  &:hover:not(:disabled) {
    z-index: 1;
    transform: scale(1.18);
    filter: none;
    border-color: $color-accent;
  }

  &:disabled { cursor: var(--cursor-disabled, not-allowed); }

  &--hit {
    filter: none;
    border-color: rgba($color-accent, 0.7);
  }

  &--hot {
    border-color: $color-primary-light;
    box-shadow: 0 0 10px -1px rgba($color-primary-light, 0.7);
  }

  &--lethal {
    border-color: #ff6a4d;
    box-shadow: 0 0 0 1px rgba($color-primary, 0.8), 0 0 14px rgba(#ff6a4d, 0.85);
    animation: life-pulse 1.2s ease-in-out infinite;

    .cmd-chip__value { color: #ffb8a6; }
  }

  // The player's own commander: rarely hits them, so it stays faded until it does.
  &--own:not(.cmd-chip--hit) {
    opacity: 0.45;
    border-style: dashed;

    &:is(:hover, :focus-visible) { opacity: 1; }
  }
}

.cmd-chip__art {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  background: 50% 22% / 185% no-repeat;

  // Darkens the art so the number stays legible.
  &::after {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: 50%;
    background: radial-gradient(circle, rgba(0, 0, 0, 0.75) 30%, rgba(0, 0, 0, 0.25) 75%);
  }
}

.cmd-chip__initial {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  color: rgba($color-accent, 0.28);
  font-family: $font-family-ornament;
  font-size: 1.2rem;
}

.cmd-chip__value {
  position: relative;
  font-family: $font-family-ui;
  font-size: max(9px, calc(var(--chip) * 0.33));
  font-weight: $font-weight-bold;
  font-variant-numeric: tabular-nums;
  text-shadow: 0 1px 2px #000, 0 0 6px #000;

  .cmd-chip:not(.cmd-chip--hit) & { color: $color-text-muted; }
}

// Your own tile's medallions: the art in full view inside a ring that fills towards 21, and
// the damage on a solid badge at its foot instead of over the art.
.life-tile--big .cmd-chip {
  --ring: #{$color-accent};
  overflow: visible;
  border: 0;
  background: conic-gradient(var(--ring) calc(var(--dealt) * 360deg), #3a3125 0);
  box-shadow: 0 0 0 1px #050403, 0 3px 6px rgba(0, 0, 0, 0.85);
  filter: none;

  .cmd-chip__art {
    inset: 3px;
    background-color: #15120f;
    box-shadow: 0 0 0 1px #050403;
    filter: saturate(0.7) brightness(0.85);
    transition: filter $transition-fast;

    &::after { background: linear-gradient(180deg, rgba(255, 240, 210, 0.12), transparent 45%); }
  }

  .cmd-chip__initial { color: rgba($color-accent, 0.7); }

  .cmd-chip__value {
    position: absolute;
    bottom: -4px;
    left: 50%;
    min-width: 20px;
    padding: 0 4px;
    transform: translateX(-50%);
    border: 1px solid rgba($color-accent, 0.45);
    border-radius: 8px;
    background: #0b0908;
    color: #cfc6b6;
    font-size: 0.78rem;
    line-height: 15px;
    text-align: center;
    text-shadow: none;
  }

  &:hover:not(:disabled) {
    transform: translateY(-2px) scale(1.08);

    .cmd-chip__art { filter: none; }
  }

  &:active:not(:disabled) { transform: scale(0.94); }

  &--hit {
    .cmd-chip__art { filter: none; }

    .cmd-chip__value {
      border-color: $color-accent-light;
      background: $color-accent;
      color: $color-text-inverse;
    }
  }

  &--hot {
    --ring: #{$color-primary-light};
    box-shadow: 0 0 0 1px #050403, 0 0 12px rgba($color-primary-light, 0.75);

    .cmd-chip__value {
      border-color: #ff8a6d;
      background: $color-primary;
      color: #fff;
    }
  }

  // The glow throbs rather than the medallion, so its number never fades.
  &--lethal {
    --ring: #ff6a4d;
    animation-name: chip-throb;
  }

  &--own:not(.cmd-chip--hit) { opacity: 0.6; }
}

@keyframes chip-throb {
  0%, 100% { box-shadow: 0 0 0 1px #050403, 0 0 8px rgba(#ff6a4d, 0.6); }
  50% { box-shadow: 0 0 0 2px #ff6a4d, 0 0 20px 3px rgba(#ff6a4d, 0.95); }
}

@keyframes life-up {
  40% { transform: translateY(-4px) scale(1.1); }
}

@keyframes life-down {
  40% { transform: translateY(3px) scale(0.92); }
}

// On the battlefield: a size below your own tile beside the hand, and the same size for every
// player. After the big tile's rules (and their media queries), which it would otherwise follow.
.life-tile.life-tile--board {
  --chip: 30px;
  gap: 5px;
  // As wide as the keys and total, or the medallions, need: no empty room at the sides.
  // Many commanders share 10.5rem, their medallions shrinking.
  width: max-content;
  max-width: 10.5rem;
  padding: 6px 8px 8px;

  .life-tile__life {
    gap: 4px;

    strong { min-width: 2.4ch; font-size: 2.1rem; }

    button:not(.life-tile__lock) { width: 28px; height: 28px; font-size: 1.2rem; }
  }

  // One row however many commanders there are: the medallions shrink to share it.
  .life-tile__cmd {
    display: grid;
    grid-template-columns: repeat(var(--count, 4), minmax(0, var(--chip)));
    justify-content: center;
    gap: 5px;
    padding-top: 6px;
  }

  .cmd-chip {
    width: 100%;
    height: auto;
    aspect-ratio: 1;
  }

  .cmd-chip__value {
    min-width: 17px;
    font-size: 0.66rem;
    line-height: 13px;
  }

  &.life-tile--many .life-tile__cmd { gap: 3px; }
}

.life-mini-wrap { display: flex; }

// Folded: the bare total on a small dark plate, gold turning red with --danger like the tile.
.life-mini {
  --danger: 0;
  --cool: calc(100% - var(--danger) * 100%);
  min-width: 2.6rem;
  min-height: 0;
  padding: 2px 8px;
  border: 1px solid color-mix(in srgb, color-mix(in srgb, var(--gold) 45%, transparent) var(--cool), #ff4a32);
  border-radius: $border-radius-md;
  background: color-mix(in srgb, rgba(10, 9, 8, 0.88) var(--cool), rgba(60, 6, 4, 0.92));
  color: color-mix(in srgb, var(--gold-light) var(--cool), #ff8a6d);
  font-family: $font-family-ui;
  font-size: 1.25rem;
  font-weight: $font-weight-bold;
  line-height: 1.2;
  letter-spacing: 0;
  font-variant-numeric: tabular-nums;
  box-shadow: 0 4px 12px -6px rgba(0, 0, 0, 0.95);
  cursor: var(--cursor-pointer, pointer);
  user-select: none;

  // Kept clickable when it cannot change, so a right-click never opens the browser's menu.
  &:hover:not([aria-disabled='true']) { border-color: var(--gold); }
  &[aria-disabled='true'] { cursor: var(--cursor-disabled, not-allowed); }

  &--current { box-shadow: 0 0 12px -2px color-mix(in srgb, var(--gold) 60%, transparent); }
  &--out { color: $color-text-muted; text-decoration: line-through; }
  &--dead { animation: life-throb 1.4s ease-in-out infinite; }
}

@media (prefers-reduced-motion: reduce) {
  .life-tile--big .life-tile__life strong { animation: none; }
  .cmd-chip--lethal { animation: none; }
}

@keyframes life-throb {
  0%, 100% { box-shadow: 0 4px 12px -6px rgba(0, 0, 0, 0.95), 0 0 18px -4px rgba(255, 64, 40, 0.75); }
  50% { box-shadow: 0 4px 12px -6px rgba(0, 0, 0, 0.95), 0 0 28px 0 rgba(255, 64, 40, 0.95); }
}

@keyframes life-pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.45; }
}
</style>
