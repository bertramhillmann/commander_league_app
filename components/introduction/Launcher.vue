<template>
  <!-- The table's fight intro (games/PlayIntro.vue) in miniature, inside its parent's frame:
       commander art slams in, the names drop, VS between them, then FIGHT! in the flames. -->
  <div class="launcher" :class="{ 'launcher--fight': fight }" :style="{ '--count': fighters.length }" aria-hidden="true">
    <div ref="stage" class="launcher__stage">
      <div class="launcher__panels">
        <section
          v-for="(fighter, index) in fighters"
          :key="fighter.name"
          class="launcher__panel"
          :class="{ 'launcher__panel--in': index < entered, 'launcher__panel--low': index % 2 === 1, 'launcher__panel--you': fighter.you }"
        >
          <div class="launcher__art" :style="{ backgroundImage: `url(${JSON.stringify(fighter.art)})` }" />
          <span class="launcher__tag">P{{ index + 1 }}<em v-if="fighter.you"> · You</em></span>
          <div v-if="index < named" class="launcher__name">
            <strong>{{ fighter.name }}</strong>
            <small>{{ fighter.commander }}</small>
          </div>
        </section>
      </div>
      <span v-for="index in versus" :key="index" class="launcher__vs" :style="{ '--at': index / fighters.length }">VS</span>
    </div>

    <div class="launcher__flames">
      <UIPlayEmbers :speed="3" :max="40" />
    </div>
    <div v-if="fight" class="launcher__call"><strong>FIGHT!</strong></div>
    <div ref="flash" class="launcher__flash" />
  </div>
</template>

<script setup lang="ts">
export interface LauncherFighter {
  name: string
  commander: string
  art: string
  you?: boolean
}

const props = defineProps<{ fighters: LauncherFighter[] }>()

const entered = ref(0)
const named = ref(0)
const versus = ref(0)
const fight = ref(false)
const stage = ref<HTMLElement | null>(null)
const flash = ref<HTMLElement | null>(null)

const timers: Array<ReturnType<typeof setTimeout>> = []
const later = (ms: number, run: () => void) => timers.push(setTimeout(run, ms))
let calm = false

function shake(strength: number, ms: number) {
  if (calm || !stage.value) return
  const frames: Keyframe[] = []
  for (let step = 0; step < 7; step++) {
    const fade = 1 - step / 7
    frames.push({ transform: `translate(${(Math.random() * 2 - 1) * strength * fade}px, ${(Math.random() * 2 - 1) * strength * fade}px)` })
  }
  frames.push({ transform: 'none' })
  stage.value.animate(frames, { duration: ms, easing: 'ease-out' })
}

// Faster than at the table: it is a preview.
const PANEL_MS = 540
onMounted(() => {
  calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  if (calm) {
    entered.value = named.value = props.fighters.length
    versus.value = props.fighters.length - 1
    fight.value = true
    return
  }
  props.fighters.forEach((_fighter, index) => {
    const at = 120 + index * PANEL_MS
    later(at, () => (entered.value = index + 1))
    later(at + 170, () => shake(5, 220))
    later(at + 280, () => {
      named.value = index + 1
      shake(9, 300)
    })
    if (index < props.fighters.length - 1) later(at + 440, () => (versus.value = index + 1))
  })
  later(160 + props.fighters.length * PANEL_MS, () => {
    fight.value = true
    shake(16, 560)
    flash.value?.animate([{ opacity: 0.9 }, { opacity: 0 }], { duration: 380, easing: 'ease-out' })
  })
})
onBeforeUnmount(() => timers.splice(0).forEach(clearTimeout))
</script>

<style lang="scss" scoped>
$impact: 'Impact', 'Haettenschweiler', 'Arial Narrow Bold', 'Franklin Gothic Heavy', $font-family-display;

.launcher {
  position: absolute;
  inset: 0;
  overflow: hidden;
  background: radial-gradient(120% 90% at 50% 110%, #5a1206, #1a0503 55%, #050101);
  color: #fff;
  container-type: size;
  animation: launcher-in 0.25s ease-out;
}

.launcher__stage,
.launcher__panels {
  position: absolute;
  inset: 0;
}

.launcher__panels {
  display: flex;
}

// Slanted slices of commander art, side by side.
.launcher__panel {
  --slant: 5cqw;

  position: relative;
  flex: 1 1 0;
  min-width: 0;
  margin-inline: calc(var(--slant) / -2);
  clip-path: polygon(var(--slant) 0, 100% 0, calc(100% - var(--slant)) 100%, 0 100%);
  opacity: 0;
  transform: translateY(-110%) skewY(-4deg);

  &:first-child {
    margin-left: 0;
    clip-path: polygon(0 0, 100% 0, calc(100% - var(--slant)) 100%, 0 100%);
  }

  &:last-child {
    margin-right: 0;
    clip-path: polygon(var(--slant) 0, 100% 0, 100% 100%, 0 100%);
  }

  &--low {
    transform: translateY(110%) skewY(-4deg);
  }

  &--in {
    opacity: 1;
    transform: none;
    transition: transform 0.17s cubic-bezier(0.3, 0, 0.9, 0.6), opacity 0.05s linear;
  }
}

.launcher__art {
  position: absolute;
  inset: 0;
  background: #120403 center 30% / cover;
  filter: saturate(1.35) contrast(1.15);

  .launcher__panel--in & {
    animation: launcher-zoom 3.5s ease-out both;
  }

  // Burnt edges and a red glow from below, so the names stand out.
  &::after {
    content: '';
    position: absolute;
    inset: 0;
    background:
      linear-gradient(to top, rgba(10, 0, 0, 0.92) 0%, rgba(60, 6, 0, 0.55) 32%, transparent 58%),
      linear-gradient(to bottom, rgba(0, 0, 0, 0.55), transparent 22%),
      radial-gradient(120% 60% at 50% 100%, rgba(255, 90, 0, 0.35), transparent 70%);
  }
}

.launcher__tag {
  position: absolute;
  top: 5cqh;
  left: calc(var(--slant) + 1cqw);
  color: #ffd23f;
  font-family: $impact;
  font-size: max(0.7rem, 4cqh);
  font-style: italic;
  letter-spacing: 0.06em;
  text-shadow: 2px 2px 0 #000;

  em {
    color: #fff;
    font-style: inherit;
  }

  .launcher__panel:first-child & {
    left: 2cqw;
  }
}

.launcher__name {
  position: absolute;
  right: var(--slant);
  bottom: 10cqh;
  left: var(--slant);
  display: grid;
  justify-items: center;
  gap: 0.6cqh;
  text-align: center;
  animation: launcher-drop 0.14s cubic-bezier(0.5, 0, 1, 0.5) both;

  strong {
    max-width: 100%;
    overflow: hidden;
    padding-inline: 0.12em;
    background: linear-gradient(180deg, #fff6b0 0%, #ffd23f 35%, #ff7a00 62%, #d81e05 100%);
    -webkit-background-clip: text;
    background-clip: text;
    color: transparent;
    filter: drop-shadow(3px 3px 0 #000) drop-shadow(-2px 0 0 rgba(255, 0, 60, 0.7)) drop-shadow(2px 0 0 rgba(0, 220, 255, 0.55));
    font-family: $impact;
    font-size: min(calc(17cqw / var(--count)), 13cqh);
    font-style: italic;
    font-weight: 900;
    line-height: 1;
    text-overflow: ellipsis;
    text-transform: uppercase;
    white-space: nowrap;
    -webkit-text-stroke: 1px #000;
  }

  small {
    max-width: 100%;
    overflow: hidden;
    font-family: $impact;
    font-size: max(0.55rem, min(calc(4.4cqw / var(--count)), 3.6cqh));
    font-style: italic;
    letter-spacing: 0.04em;
    text-overflow: ellipsis;
    text-shadow: 1px 1px 0 #000, 0 0 10px rgba(255, 80, 0, 0.9);
    text-transform: uppercase;
    white-space: nowrap;
  }
}

.launcher__panel--you .launcher__name strong {
  background-image: linear-gradient(180deg, #ffffff 0%, #bff4ff 30%, #3ec9ff 60%, #1846ff 100%);
}

// VS stamps on the seams between panels.
.launcher__vs {
  position: absolute;
  top: 46%;
  left: calc(var(--at) * 100%);
  z-index: 2;
  background: linear-gradient(180deg, #ffffff 0%, #d9d9d9 40%, #6d6d6d 52%, #f2f2f2 70%, #9b9b9b 100%);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  filter: drop-shadow(0 0 12px rgba(255, 60, 0, 0.95)) drop-shadow(3px 3px 0 #000);
  font-family: $impact;
  font-size: 17cqh;
  font-style: italic;
  font-weight: 900;
  line-height: 1;
  transform: translate(-50%, -50%) rotate(-10deg);
  -webkit-text-stroke: 2px #000;
  animation: launcher-stamp 0.2s cubic-bezier(0.6, 0, 1, 0.6) both;
}

// Flames along the bottom; on FIGHT they climb the whole frame.
.launcher__flames {
  position: absolute;
  inset: 45% 0 0;
  z-index: 3;
  pointer-events: none;
  mix-blend-mode: screen;
  transform-origin: bottom;
  transition: transform 0.5s cubic-bezier(0.2, 0.8, 0.3, 1);

  &::before {
    content: '';
    position: absolute;
    inset: 0;
    background:
      radial-gradient(40% 60% at 20% 110%, rgba(#f48034, 0.75), transparent 70%),
      radial-gradient(45% 70% at 60% 115%, rgba(#ff3c00, 0.7), transparent 70%),
      radial-gradient(35% 55% at 90% 110%, rgba(#ffb000, 0.6), transparent 70%);
    animation: launcher-flicker 0.9s steps(3, end) infinite alternate;
  }

  .launcher--fight & {
    transform: scaleY(2.2);
  }
}

.launcher__call {
  position: absolute;
  inset: 0;
  z-index: 5;
  display: grid;
  place-items: center;
  background: radial-gradient(60% 45% at 50% 50%, rgba(0, 0, 0, 0.7), transparent 75%);

  strong {
    background: linear-gradient(180deg, #fffbe0 0%, #ffe14d 30%, #ff8a00 58%, #e01b00 85%, #7a0000 100%);
    -webkit-background-clip: text;
    background-clip: text;
    color: transparent;
    filter: drop-shadow(4px 4px 0 #000) drop-shadow(-3px 0 0 rgba(255, 0, 60, 0.75)) drop-shadow(3px 0 0 rgba(0, 220, 255, 0.6)) drop-shadow(0 0 24px rgba(255, 100, 0, 0.9));
    font-family: $impact;
    font-size: min(36cqh, 24cqw);
    font-style: italic;
    font-weight: 900;
    line-height: 0.9;
    -webkit-text-stroke: 2px #000;
    animation: launcher-fight 0.22s cubic-bezier(0.6, 0, 1, 0.6) both, launcher-throb 0.5s 0.25s ease-in-out infinite alternate;
  }
}

.launcher__flash {
  position: absolute;
  inset: 0;
  z-index: 6;
  background: #fff;
  opacity: 0;
  pointer-events: none;
}

// An upright frame (phones): the panels stack top to bottom, slanted the other way.
@container (orientation: portrait) {
  .launcher__panels {
    flex-direction: column;
  }

  .launcher__panel,
  .launcher__panel:first-child,
  .launcher__panel:last-child {
    --slant: 4cqh;

    margin: calc(var(--slant) / -2) 0;
    clip-path: polygon(0 var(--slant), 100% 0, 100% calc(100% - var(--slant)), 0 100%);
    transform: translateX(-110%);
  }

  .launcher__panel:first-child {
    margin-top: 0;
    clip-path: polygon(0 0, 100% 0, 100% calc(100% - var(--slant)), 0 100%);
  }

  .launcher__panel:last-child {
    margin-bottom: 0;
    clip-path: polygon(0 var(--slant), 100% 0, 100% 100%, 0 100%);
  }

  .launcher__panel--low {
    transform: translateX(110%);
  }

  .launcher__panel.launcher__panel--in {
    transform: none;
  }

  .launcher__tag,
  .launcher__panel:first-child .launcher__tag {
    top: calc(var(--slant) + 1cqh);
    left: 4cqw;
  }

  .launcher__name {
    right: 22cqw;
    bottom: calc(var(--slant) + 0.5cqh);
    left: 4cqw;
    justify-items: start;
    text-align: left;

    strong {
      font-size: min(calc(34cqh / var(--count)), 12cqw);
    }

    small {
      font-size: max(0.55rem, min(calc(8cqh / var(--count)), 3.6cqw));
    }
  }

  .launcher__vs {
    top: calc(var(--at) * 100%);
    left: auto;
    right: 5cqw;
    font-size: 12cqw;
    transform: translateY(-50%) rotate(-10deg);
    animation-name: launcher-stamp-side;
  }
}

@keyframes launcher-in {
  from { opacity: 0; }
}

@keyframes launcher-zoom {
  from { transform: scale(1.18); }
  to { transform: scale(1.02); }
}

@keyframes launcher-drop {
  from {
    opacity: 0;
    transform: translateY(-40cqh) scale(1.6);
  }
}

@keyframes launcher-stamp {
  from {
    opacity: 0;
    transform: translate(-50%, -50%) rotate(-10deg) scale(4);
  }
}

@keyframes launcher-stamp-side {
  from {
    opacity: 0;
    transform: translateY(-50%) rotate(-10deg) scale(4);
  }
}

@keyframes launcher-fight {
  from {
    opacity: 0;
    transform: scale(5) rotate(-6deg);
  }
}

@keyframes launcher-throb {
  to { transform: scale(1.06); }
}

@keyframes launcher-flicker {
  0% { opacity: 0.75; }
  50% { opacity: 1; }
  100% { opacity: 0.85; }
}

@media (prefers-reduced-motion: reduce) {
  .launcher,
  .launcher__art,
  .launcher__name,
  .launcher__vs,
  .launcher__call strong,
  .launcher__flames::before {
    animation: none !important;
  }
}
</style>
