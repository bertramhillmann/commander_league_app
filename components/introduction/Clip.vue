<template>
  <!-- A short silent recording of the app. It loads and plays only while its chapter is on screen. -->
  <figure class="clip" :style="{ '--ratio': ratio }">
    <video
      ref="video"
      class="clip__video"
      :src="`/tour/${name}.mp4`"
      :poster="`/tour/${name}.jpg`"
      :aria-label="label"
      muted
      loop
      playsinline
      preload="none"
      @click="toggle"
      @play="playing = true"
      @pause="playing = false"
    />
    <button v-if="!playing" type="button" class="clip__play" :aria-label="`Abspielen: ${label}`" @click="toggle">▶</button>
  </figure>
</template>

<script setup lang="ts">
const props = defineProps<{ name: string, label: string, ratio: string, active?: boolean }>()

const video = ref<HTMLVideoElement | null>(null)
const playing = ref(true)
/** Paused by hand: stays so until played by hand. */
let held = false

function play() {
  // Refused in low-power mode, for example: the play button is there then.
  video.value?.play().catch(() => (playing.value = false))
}

function toggle() {
  held = !video.value?.paused
  if (held) video.value?.pause()
  else play()
}

onMounted(() => {
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection
  held = window.matchMedia('(prefers-reduced-motion: reduce)').matches || connection?.saveData === true
  if (held) playing.value = false
  watch(() => props.active, (active) => {
    if (!active) video.value?.pause()
    else if (!held) play()
  }, { immediate: true })
})
</script>

<style lang="scss" scoped>
.clip {
  position: relative;
  // As wide as there is room for, but never so tall that the text beside it is pushed out.
  width: min(100%, calc(var(--clip-height, 48dvh) * var(--ratio)));
  aspect-ratio: var(--ratio);
  margin: 0 auto;
  border: 1px solid rgba($color-accent, 0.35);
  background: #0a0908;
  box-shadow: 0 1.5rem 3.5rem -1rem #000, 0 0 3rem -1rem rgba($color-primary-light, 0.35);

  &__video {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  &__play {
    position: absolute;
    inset: 0;
    width: 64px;
    height: 64px;
    margin: auto;
    border: 1px solid $color-accent;
    background: rgba(5, 4, 4, 0.8);
    color: $color-accent-light;
    font-size: 1.3rem;
    cursor: pointer;
  }
}

@media (min-width: $breakpoint-lg), (max-height: 480px) {
  .clip {
    --clip-height: 68dvh;
  }
}
</style>
