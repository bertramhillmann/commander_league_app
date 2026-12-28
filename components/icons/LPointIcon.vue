<template>
  <img :src="iconUrl" alt="" class="l-point-icon" :style="{ width: `${size}px`, height: `${size}px` }" />
</template>

<script setup lang="ts">
import iconUrl from '~/assets/img/icons/l_points.svg'
withDefaults(defineProps<{ size?: number }>(), { size: 12 })
</script>

<style scoped>
.l-point-icon {
  display: inline-block;
  vertical-align: middle;
  flex-shrink: 0;
  object-fit: contain;
  margin-right: 0.25em;
  margin-bottom: 1px;
}
</style>
