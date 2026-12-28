<script setup lang="ts">
import { CARD_BACK_IMAGE, type TableSleeve } from '~/utils/play'

// The back of a card: the owner's sleeve, or the plain Magic back without one. It fills its
// parent, which keeps square corners for a sleeve and rounded ones for the plain back.
// standalone: a preview; an image that fails to load is only reported, not hidden at the table.
const props = defineProps<{ sleeve?: TableSleeve, standalone?: boolean }>()
const emit = defineEmits<{ error: [] }>()

function failed() {
  if (!props.standalone && props.sleeve) markSleeveFailed(props.sleeve.image)
  emit('error')
}
</script>

<template>
  <span v-if="sleeve" class="sleeve" :class="`sleeve--${sleeve.border}`">
    <img :src="sleeve.image" alt="" referrerpolicy="no-referrer" draggable="false" @error="failed">
  </span>
  <img v-else class="sleeve-plain" :src="CARD_BACK_IMAGE" alt="" draggable="false">
</template>

<style lang="scss" scoped>
.sleeve,
.sleeve-plain {
  display: block;
  width: 100%;
  height: 100%;
}

// Padding in percent is measured against the width, so the border is even on all four sides.
.sleeve {
  position: relative;
  box-sizing: border-box;
  padding: 4.5%;
  border-radius: 0;
  overflow: hidden;

  &--black { background: #050505; }
  &--white { background: #f3f1ec; }

  img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  // A faint sheen across the plastic.
  &::after {
    content: '';
    position: absolute;
    inset: 0;
    background: linear-gradient(125deg, rgba(255, 255, 255, 0.14), transparent 38%, transparent 70%, rgba(255, 255, 255, 0.06));
    pointer-events: none;
  }
}

.sleeve-plain {
  border-radius: inherit;
  object-fit: cover;
}
</style>
