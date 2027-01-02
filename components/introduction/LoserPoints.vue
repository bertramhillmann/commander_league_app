<template>
  <IntroductionChapter
    layout="stack"
    eyebrow="L‑Punkte"
    title="Verlieren lohnt sich"
    lead="L‑Punkte bringen neue Karten in die Liga: Je schlechter deine Platzierungen, desto mehr regnets Schotter! L-Punkte kaufen dir Looster und andere Benefits. Wer verliert, rüstet auf!"
  >
    <div class="loser">
      <ol class="loser__places">
        <li v-for="(place, position) in places" :key="position" :class="{ 'is-hit': position === hit }">
          <span>{{ position + 1 }}. Platz</span>
          <span class="loser__bar"><i :style="{ transform: `scaleX(${active ? place.lPoints / most : 0})`, transitionDelay: `${position * 110}ms` }" /></span>
          <b>
            <IconsLPointIcon :size="16" />{{ germanNumber(place.lPoints) }}
            <span v-if="position === hit" :key="tick" class="loser__gain">+{{ germanNumber(place.lPoints) }}</span>
          </b>
        </li>
      </ol>
      <div class="loser__shop" :class="{ 'is-ready': ready }">
        <span class="loser__price"><IconsLPointIcon :size="34" />{{ germanNumber(shop.loosterCost) }}</span>
        <div class="loser__copy">
          <p><strong>L‑Punkte für einen Looster:</strong> ein Extra-Booster für deinen Pool.</p>
          <!-- A few bad evenings, played out: the points add up until a Looster is paid for. -->
          <div class="loser__wallet" aria-hidden="true">
            <span class="loser__meter"><i :style="{ transform: `scaleX(${Math.min(1, wallet / shop.loosterCost)})` }" /></span>
            <span class="loser__count">
              <template v-if="ready">Looster bereit!</template>
              <template v-else>{{ germanNumber(wallet) }} / {{ germanNumber(shop.loosterCost) }}</template>
            </span>
          </div>
        </div>
      </div>
    </div>
    <template #notes>
      <ul>
        <li><strong>Der wichtigste Weg für neue Karten.</strong> Was im Laufe des Jahres neu in die Liga kommt, kaufen vor allem die Verlierer mit ihren L‑Punkten.</li>
        <li><strong>Kein Bock Geld auszugeben.</strong> Vertrade deine L-Punkte für die Karten der anderen.</li>
        <li><strong>Nicht dabei gewesen?</strong> Wer wenig spielen kann, wird nicht vergessen: Für verpasste Partien gibt's auch L‑Punkte.</li>
      </ul>
    </template>

    <!-- L-Punkte drifting up through a violet haze. -->
    <template #backdrop>
      <div class="drift" :class="{ 'drift--live': active }">
        <span
          v-for="coin in COINS"
          :key="coin.left"
          class="drift__coin"
          :style="{ left: `${coin.left}%`, '--size': `${coin.size}px`, '--time': `${coin.time}s`, '--delay': `${coin.delay}s`, '--sway': `${coin.sway}px` }"
        ><IconsLPointIcon :size="coin.size" /></span>
      </div>
    </template>
  </IntroductionChapter>
</template>

<script setup lang="ts">
import { germanNumber } from '~/utils/introduction'

const props = defineProps<{ active?: boolean, starter?: unknown }>()
defineEmits<{ next: [], starter: [value: unknown] }>()

const { settings } = useLeagueSettings()
const shop = computed(() => settings.value.shop)
const places = computed(() => settings.value.points[4] ?? [])
const most = computed(() => Math.max(1, ...places.value.map(place => place.lPoints)))

// Spread across the width, each with its own size and pace.
const COINS = [
  { left: 4, size: 26, time: 17, delay: -3, sway: 24 },
  { left: 11, size: 18, time: 21, delay: -12, sway: -18 },
  { left: 19, size: 34, time: 15, delay: -7, sway: 30 },
  { left: 27, size: 20, time: 23, delay: -18, sway: -22 },
  { left: 36, size: 14, time: 19, delay: -1, sway: 16 },
  { left: 45, size: 28, time: 18, delay: -14, sway: -26 },
  { left: 54, size: 16, time: 22, delay: -9, sway: 20 },
  { left: 62, size: 38, time: 16, delay: -4, sway: -30 },
  { left: 70, size: 22, time: 20, delay: -16, sway: 24 },
  { left: 78, size: 30, time: 17, delay: -10, sway: -20 },
  { left: 86, size: 18, time: 24, delay: -6, sway: 18 },
  { left: 94, size: 26, time: 19, delay: -13, sway: -24 },
]

// The demo: mostly bad places, a decent one in between, until the wallet pays for a Looster.
const STREAK = [3, 2, 3, 1, 3, 2]
const hit = ref(-1)
const tick = ref(0)
const wallet = ref(0)
const ready = ref(false)
let step = 0
let timer: ReturnType<typeof setTimeout> | undefined

function play() {
  if (ready.value) {
    ready.value = false
    wallet.value = 0
    hit.value = -1
    timer = setTimeout(play, 900)
    return
  }
  const last = places.value.length - 1
  const position = Math.max(0, last - (3 - STREAK[step % STREAK.length]!))
  step++
  hit.value = position
  tick.value++
  wallet.value += places.value[position]?.lPoints ?? 0
  ready.value = wallet.value >= shop.value.loosterCost
  timer = setTimeout(play, ready.value ? 2600 : 1500)
}

onMounted(() => {
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  watch(() => props.active, (active) => {
    clearTimeout(timer)
    hit.value = -1
    wallet.value = 0
    ready.value = false
    step = 0
    // Nothing to show if the league gives no L-Punkte or no Looster to buy.
    if (!active || calm || shop.value.loosterCost <= 0 || most.value <= 1) return
    timer = setTimeout(play, 1400)
  }, { immediate: true })
})
onBeforeUnmount(() => clearTimeout(timer))
</script>

<style lang="scss" scoped>
.loser {
  display: grid;
  gap: $spacing-4;

  // Wide screens: the places and the Looster side by side.
  @media (min-width: $breakpoint-lg) {
    grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
    align-items: center;
    gap: $spacing-8;
  }

  &__places {
    display: grid;
    gap: $spacing-2;
    padding: 0;
    list-style: none;

    li {
      display: grid;
      grid-template-columns: 4.4rem minmax(0, 1fr) 4.2rem;
      align-items: center;
      gap: $spacing-3;
    }

    li > span:first-child {
      transition: color 0.3s ease;
    }

    li.is-hit > span:first-child {
      color: $color-accent-light;
    }

    li.is-hit .loser__bar i {
      filter: brightness(1.5) drop-shadow(0 0 8px rgba(#a87bff, 0.7));
    }

    b {
      position: relative;
      font-family: $font-family-display;
      font-size: $font-size-xl;
      text-align: right;
      color: $color-accent-light;
    }
  }

  &__bar {
    height: 26px;
    background: rgba($color-accent, 0.08);

    i {
      display: block;
      height: 100%;
      background: linear-gradient(90deg, $color-primary-dark, $color-primary-light 60%, $color-accent);
      transform-origin: left;
      transition: transform 800ms cubic-bezier(0.2, 0.8, 0.2, 1);
    }
  }

  &__shop {
    display: flex;
    align-items: center;
    gap: $spacing-4;
    padding: $spacing-4;
    border: 1px solid rgba($color-accent, 0.35);
    background: rgba(10, 9, 8, 0.8);
    line-height: 1.45;

    transition: border-color 0.4s ease, box-shadow 0.4s ease;

    strong {
      font-weight: $font-weight-semibold;
    }

    p {
      margin: 0;
    }

    &.is-ready {
      border-color: $color-accent;
      box-shadow: 0 0 0 1px rgba($color-accent, 0.4), 0 0 38px rgba(#a87bff, 0.45);

      .loser__price {
        animation: loser-ready 0.9s ease-out;
      }

      .loser__count {
        color: $color-accent;
      }
    }
  }

  &__copy {
    display: grid;
    gap: $spacing-2;
    min-width: 0;
  }

  &__wallet {
    display: flex;
    align-items: center;
    gap: $spacing-3;
  }

  &__meter {
    flex: 1;
    height: 6px;
    background: rgba(#a87bff, 0.15);

    i {
      display: block;
      height: 100%;
      background: linear-gradient(90deg, #6d3fd0, #a87bff 60%, $color-accent);
      transform-origin: left;
      transition: transform 600ms cubic-bezier(0.2, 0.8, 0.2, 1);
    }
  }

  &__count {
    min-width: 6.5rem;
    font-family: $font-family-display;
    font-size: $font-size-sm;
    font-variant-numeric: tabular-nums;
    text-align: right;
    color: $color-text-muted;
    transition: color 0.3s ease;
  }

  // The points just earned, floating off towards the wallet.
  &__gain {
    position: absolute;
    left: calc(100% + 0.4rem);
    bottom: 0;
    font-size: $font-size-base;
    color: #c9a8ff;
    text-shadow: 0 0 10px rgba(#a87bff, 0.8);
    pointer-events: none;
    animation: loser-gain 1.3s ease-out forwards;
  }

  // The icon in front of the number; on phones centred above it, so the text keeps its room.
  &__price {
    display: inline-flex;
    flex: none;
    align-items: center;
    gap: $spacing-2;
    white-space: nowrap;
    font-family: $font-family-display;
    font-size: 2.6rem;
    font-weight: $font-weight-semibold;
    line-height: 1;
    color: $color-accent;
  }
}

@media (max-width: #{$breakpoint-lg - 1px}) {
  .loser__price {
    flex-direction: column;
    gap: 4px;
  }
}

@keyframes loser-gain {
  0% { opacity: 0; transform: translate(-6px, 4px); }
  20% { opacity: 1; }
  100% { opacity: 0; transform: translate(22px, -18px); }
}

@keyframes loser-ready {
  0% { transform: scale(1); }
  35% { transform: scale(1.18); filter: drop-shadow(0 0 14px rgba(#a87bff, 0.9)); }
  100% { transform: scale(1); }
}

// ── Coins behind ─────────────────────────────────────────────────────────────

.drift {
  position: absolute;
  inset: 0;
  background:
    radial-gradient(ellipse 60% 45% at 50% 100%, rgba(#6d3fd0, 0.28), transparent 70%),
    radial-gradient(ellipse 40% 35% at 85% 20%, rgba(#a87bff, 0.12), transparent 70%);
}

.drift__coin {
  position: absolute;
  top: 100%;
  opacity: 0;
  filter: blur(1px) drop-shadow(0 0 10px rgba(#a87bff, 0.8)) saturate(0.7) hue-rotate(-10deg);
  animation: drift-rise var(--time) linear var(--delay) infinite paused;

  .drift--live & {
    animation-play-state: running;
  }

  :deep(img) {
    display: block;
    animation: drift-spin calc(var(--time) / 3) ease-in-out var(--delay) infinite alternate;
  }
}

@keyframes drift-rise {
  0% { opacity: 0; transform: translate(0, 0); }
  12% { opacity: 0.6; }
  50% { transform: translate(var(--sway), -55vh); }
  85% { opacity: 0.3; }
  100% { opacity: 0; transform: translate(0, -110vh); }
}

@keyframes drift-spin {
  from { transform: rotateY(0deg) rotate(-12deg); }
  to { transform: rotateY(160deg) rotate(12deg); }
}

@media (prefers-reduced-motion: reduce) {
  .loser__bar i { transition: none; }
  .loser__gain, .drift__coin, .drift__coin :deep(img) { animation: none; }
  .drift__coin { opacity: 0; }
}
</style>
