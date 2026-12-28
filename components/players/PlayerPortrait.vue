<template>
  <span
    class="player-portrait"
    :class="[`player-portrait--${tone}`, { 'player-portrait--muted': muted }]"
    :style="{ '--portrait-size': `${size}px` }"
  >
    <span class="player-portrait__frame" aria-hidden="true" />
    <span class="player-portrait__gap" aria-hidden="true" />
    <span class="player-portrait__inner">
      <img
        v-if="imageUrl"
        :src="imageUrl"
        :alt="alt ?? shownName"
        loading="lazy"
        decoding="async"
        class="player-portrait__img"
      />
      <span v-else class="player-portrait__initials" :aria-label="alt ?? shownName">{{ initials }}</span>
    </span>
  </span>
</template>

<script setup lang="ts">
// Diamond-shaped player portrait with a metal frame. The picture itself stays
// upright; only the frame is turned 45° (clip-path), so faces are not tilted.
import { computed } from 'vue'

const props = withDefaults(defineProps<{
  name: string
  /** Explicit image; defaults to the player's portrait from assets/img. */
  src?: string | null
  size?: number
  /** Frame metal. gold/silver/bronze are used for the top three. */
  tone?: 'default' | 'gold' | 'silver' | 'bronze' | 'danger'
  muted?: boolean
  alt?: string
}>(), {
  src: undefined,
  size: 40,
  tone: 'default',
  muted: false,
  alt: undefined,
})

const portraitModules = import.meta.glob('../../assets/img/*.webp', { eager: true, import: 'default' }) as Record<string, string>

const portraits: Record<string, string> = Object.fromEntries(
  Object.entries(portraitModules).map(([path, url]) => [
    path.split('/').pop()?.replace(/\.webp$/i, '').toLowerCase() ?? '',
    url,
  ]),
)

const imageUrl = computed(() => {
  if (props.src !== undefined) return props.src
  return portraits[props.name.trim().toLowerCase()] ?? null
})

// Images are found by internal name; initials and labels use the display name.
const { displayName } = usePlayerNames()
const shownName = computed(() => displayName(props.name))
const initials = computed(() => shownName.value.slice(0, 2).toUpperCase())
</script>

<style lang="scss" scoped>
$diamond: polygon(50% 0, 100% 50%, 50% 100%, 0 50%);

.player-portrait {
  --portrait-size: 40px;
  // Default rim: a quiet gilt hairline, like the trade dialog portraits.
  --metal-light: #{rgba($color-accent-light, 0.75)};
  --metal: #{rgba($color-accent, 0.5)};
  --metal-dark: #{rgba($color-accent-dark, 0.7)};

  position: relative;
  display: inline-block;
  flex: 0 0 var(--portrait-size);
  width: var(--portrait-size);
  height: var(--portrait-size);
  vertical-align: middle;
  // The outer element is not clipped, so the shadow follows the diamond.
  filter: drop-shadow(0 3px 5px rgba(0, 0, 0, 0.75));

  &--gold {
    --metal-light: #fff0b8;
    --metal: #e9c76f;
    --metal-dark: #8a6a28;
  }

  &--silver {
    --metal-light: #f2f3f5;
    --metal: #c9ccd2;
    --metal-dark: #5c5f66;
  }

  &--bronze {
    --metal-light: #f3c39a;
    --metal: #c27a43;
    --metal-dark: #6b3c1d;
  }

  &--danger {
    --metal-light: #ff9aa9;
    --metal: #{$color-danger};
    --metal-dark: #{$color-primary-dark};
  }

  &__frame,
  &__gap,
  &__inner {
    position: absolute;
    clip-path: $diamond;
  }

  // Metal rim (about 1px wide; a diamond inset of d leaves a d/√2 border).
  &__frame {
    inset: 0;
    background: linear-gradient(135deg, var(--metal-light) 0%, var(--metal) 30%, var(--metal-dark) 55%, var(--metal) 80%, var(--metal-light) 100%);
  }

  // Thin dark channel between rim and picture.
  &__gap {
    inset: max(1.5px, calc(var(--portrait-size) * 0.035));
    background: #060505;
  }

  &__inner {
    inset: max(4px, calc(var(--portrait-size) * 0.1));
    overflow: hidden;
    background: linear-gradient(160deg, #1a1714, #080707);
  }

  &__img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: center 22%;
    filter: saturate(0.9) contrast(1.05);
  }

  &__initials {
    display: grid;
    place-items: center;
    width: 100%;
    height: 100%;
    font-family: $font-family-display;
    font-size: calc(var(--portrait-size) * 0.28);
    font-weight: $font-weight-semibold;
    color: var(--metal);
  }

  &--muted &__img {
    filter: grayscale(0.8) brightness(0.8);
  }
}
</style>
