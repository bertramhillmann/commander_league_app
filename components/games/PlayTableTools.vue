<script setup lang="ts">
import { LINE_COLORS, LINE_WIDTHS } from '~/utils/play'
import type { PencilTool } from '~/composables/useTablePencil'

// Table tools, floating halfway down the board's left edge as part of the HUD: a token, a
// labelled area, and the pencil with its tray (ink, thickness, eraser, erase all).
defineProps<{
  canPlay: boolean
  // The token form is open.
  tokenOpen: boolean
  // Waiting for a rectangle to be dragged on your battlefield.
  areaMode: boolean
  // Whether Erase all has anything to take away.
  canClear: boolean
  // The HUD rests (no input for a while): the tools fade until the next input.
  idle?: boolean
}>()
const emit = defineEmits<{
  // The click, so the form can open beside the button.
  token: [event: MouseEvent]
  area: []
  clear: []
}>()
// The pencil: off, drawing, or wiping lines.
const tool = defineModel<PencilTool>('tool', { required: true })
const color = defineModel<string>('color', { required: true })
const width = defineModel<number>('width', { required: true })

const COLOR_NAMES = ['White', 'Gold', 'Orange', 'Red', 'Green', 'Blue', 'Violet', 'Black']
const WIDTH_NAMES = ['Thin', 'Medium', 'Thick']

function pick(ink: { color?: string, width?: number }) {
  if (ink.color) color.value = ink.color
  if (ink.width) width.value = ink.width
  tool.value = 'pen'
}
</script>

<template>
  <div
    class="table-tools" :class="{ 'table-tools--idle': idle }" role="toolbar" aria-label="Table tools" aria-orientation="vertical"
    @click.stop @pointerdown.stop
  >
    <button
      type="button" class="table-tools__tool" :disabled="!canPlay" :aria-expanded="tokenOpen"
      title="Create a token on your battlefield" @click.stop="emit('token', $event)"
    >
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="12" cy="12" r="8.5" /><path d="M12 8v8M8 12h8" /></svg>
      <span>Token</span>
    </button>
    <button
      type="button" class="table-tools__tool" :class="{ 'table-tools__tool--on': areaMode }" :disabled="!canPlay" :aria-pressed="areaMode"
      title="Draw a labelled area on your battlefield, such as '+1/+1 for creatures here'" @click.stop="emit('area')"
    >
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><rect x="3.5" y="5.5" width="17" height="13" rx="1" stroke-dasharray="3 2.4" /></svg>
      <span>Area</span>
    </button>
    <button
      type="button" class="table-tools__tool" :class="{ 'table-tools__tool--on': tool }" :disabled="!canPlay" :aria-pressed="Boolean(tool)"
      title="Draw on the table: lines lie under the cards, for everyone to see" @click.stop="tool = tool ? null : 'pen'"
    >
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M4 20l1.2-4.8L16.6 3.8a2 2 0 0 1 2.8 0l.8.8a2 2 0 0 1 0 2.8L8.8 18.8 4 20zM14.5 6l3.5 3.5" /></svg>
      <span>Draw</span>
    </button>

    <p v-if="areaMode" class="table-tools__hint" role="status">Drag on your battlefield<kbd>Esc</kbd></p>

    <div v-if="tool" class="pencil-tray" role="group" aria-label="Pencil">
      <div class="pencil-tray__colors" role="radiogroup" aria-label="Colour">
        <button
          v-for="(ink, index) in LINE_COLORS" :key="ink" type="button" role="radio" class="pencil-tray__color"
          :class="{ 'pencil-tray__color--on': tool === 'pen' && color === ink }" :aria-checked="tool === 'pen' && color === ink"
          :aria-label="COLOR_NAMES[index]" :title="COLOR_NAMES[index]" :style="{ '--ink': ink }" @click="pick({ color: ink })"
        />
      </div>
      <div class="pencil-tray__widths" role="radiogroup" aria-label="Thickness">
        <button
          v-for="(size, index) in LINE_WIDTHS" :key="size" type="button" role="radio" class="pencil-tray__width"
          :class="{ 'pencil-tray__width--on': tool === 'pen' && width === size }" :aria-checked="tool === 'pen' && width === size"
          :aria-label="WIDTH_NAMES[index]" :title="WIDTH_NAMES[index]" @click="pick({ width: size })"
        ><i :style="{ '--dot': `${4 + index * 3}px`, '--ink': color }" /></button>
      </div>
      <button
        type="button" class="pencil-tray__action" :class="{ 'pencil-tray__action--on': tool === 'eraser' }" :aria-pressed="tool === 'eraser'"
        aria-label="Eraser" title="Eraser: wipe the lines you drew, and any line on your battlefield"
        @click="tool = tool === 'eraser' ? 'pen' : 'eraser'"
      >
        <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><path d="M9 19.5h11M4.6 14.1l9-9a1.6 1.6 0 0 1 2.3 0l3.5 3.5a1.6 1.6 0 0 1 0 2.3l-8.6 8.6H7.6l-3-3a1.7 1.7 0 0 1 0-2.4zM9.5 9.2l5.8 5.8" /></svg>
      </button>
      <button
        type="button" class="pencil-tray__action pencil-tray__action--clear" :disabled="!canPlay || !canClear"
        aria-label="Erase all lines" title="Erase all: every line you drew, and every line on your battlefield" @click="emit('clear')"
      >
        <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 12.5h9l1-12.5M10 10.5v6M14 10.5v6" /></svg>
      </button>
    </div>
  </div>
</template>

<style scoped lang="scss">
// A column over the table's outer margin, as wide as the zoom column above it. The three tools
// stay where they are when the pencil's tray opens under them: the column hangs from the
// middle of the board's left edge by the tools' own height, not by its whole height.
.table-tools {
  --tool: 46px;
  position: absolute;
  z-index: 12;
  // Never up into the zoom column on a low screen.
  top: max(50%, 216px);
  left: 8px;
  display: flex;
  flex-direction: column;
  align-items: stretch;
  width: var(--tool);
  transform: translateY(calc(var(--tool) * -1.5 + 1px));
  filter: drop-shadow(0 4px 8px rgba(0, 0, 0, 0.8));
  transition: opacity 0.15s ease-out;

  // Resting like the rest of the HUD: fades slowly, comes back at once, and lets the pointer
  // through meanwhile, so a tap there only wakes it.
  &--idle {
    opacity: 0;
    pointer-events: none;
    transition: opacity 0.8s ease-in;
  }

  svg {
    fill: none;
    stroke: currentColor;
    stroke-width: 1.7;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  button {
    margin: 0;
    border: 1px solid rgba($color-accent, 0.34);
    border-radius: $border-radius-md;
    background: linear-gradient(180deg, rgba(22, 19, 16, 0.95), rgba(8, 7, 6, 0.96));
    box-shadow: inset 0 1px 0 rgba($color-accent-light, 0.1), 0 1px 2px rgba(0, 0, 0, 0.6);
    color: $color-accent-light;
    cursor: var(--cursor-pointer, pointer);
    transition: border-color $transition-fast, color $transition-fast, background $transition-fast;

    &:hover:not(:disabled) {
      border-color: $color-accent;
      background: linear-gradient(180deg, #3a3122, #221d15);
    }

    &:disabled {
      opacity: 0.4;
      cursor: var(--cursor-disabled, not-allowed);
    }
  }
}

.table-tools__tool {
  display: grid;
  place-items: center;
  align-content: center;
  gap: 2px;
  height: var(--tool);
  padding: 2px;

  & + & { margin-top: -1px; }

  span {
    @include ui-label(0.5rem);
    letter-spacing: 0.06em;
    color: $color-text-muted;
  }

  .table-tools &--on {
    position: relative;
    border-color: $color-accent;
    box-shadow: 0 0 12px -3px rgba($color-accent, 0.8);

    span { color: $color-accent-light; }
  }
}

// Beside the Area button while it waits for the rectangle.
.table-tools__hint {
  position: absolute;
  top: calc(var(--tool) * 1.5);
  left: calc(100% + 8px);
  margin: 0;
  padding: 4px 9px;
  border: 1px solid rgba($color-accent, 0.5);
  border-radius: $border-radius-md;
  background: rgba(8, 7, 6, 0.92);
  color: $color-accent-light;
  @include ui-label(0.6rem);
  white-space: nowrap;
  transform: translateY(-50%);
  pointer-events: none;

  kbd {
    margin-left: 6px;
    padding-left: 6px;
    border-left: 1px solid rgba($color-accent, 0.22);
    color: $color-text-muted;
    font: inherit;
    font-weight: $font-weight-normal;
    letter-spacing: 0.04em;
    text-transform: none;
  }
}

// The pencil's tray, under the tools: inks two by two, three thicknesses, eraser, erase all.
.pencil-tray {
  display: grid;
  justify-items: center;
  gap: 6px;
  margin-top: 6px;
  padding: 7px 0 0;
  border: 1px solid rgba($color-accent, 0.34);
  border-radius: $border-radius-md;
  background: linear-gradient(180deg, rgba(22, 19, 16, 0.95), rgba(8, 7, 6, 0.96));
}

.pencil-tray__colors {
  display: grid;
  grid-template-columns: repeat(2, 15px);
  gap: 5px;
}

.table-tools button.pencil-tray__color {
  width: 15px;
  height: 15px;
  padding: 0;
  border: 1px solid rgba(255, 255, 255, 0.4);
  border-radius: 50%;
  background: var(--ink);
  box-shadow: none;

  &:hover:not(:disabled) {
    border-color: #fff;
    background: var(--ink);
  }

  &.pencil-tray__color--on {
    border-color: #0b0a09;
    box-shadow: 0 0 0 2px $color-accent-light;
  }
}

.pencil-tray__widths {
  display: flex;
  justify-content: center;
  width: 100%;
}

.table-tools button.pencil-tray__width {
  display: grid;
  place-items: center;
  width: 14px;
  height: 20px;
  padding: 0;
  border: 0;
  border-bottom: 2px solid transparent;
  border-radius: 0;
  background: none;
  box-shadow: none;

  i {
    width: var(--dot);
    height: var(--dot);
    border-radius: 50%;
    background: $color-text-muted;
  }

  &:hover:not(:disabled) { background: none; }
  &:hover:not(:disabled) i { background: $color-text; }

  &.pencil-tray__width--on {
    border-bottom-color: $color-accent;

    i { background: var(--ink); box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.35); }
  }
}

.table-tools button.pencil-tray__action {
  display: grid;
  place-items: center;
  width: calc(100% + 2px);
  height: 28px;
  margin: 0 -1px -1px;
  padding: 0;
  color: $color-text-muted;

  // Flush under the eraser, across the tray's gap.
  & + button { margin-top: -7px; }

  &:hover:not(:disabled) { color: $color-accent-light; }

  &.pencil-tray__action--on {
    position: relative;
    border-color: $color-accent;
    color: $color-accent-light;
    box-shadow: 0 0 12px -3px rgba($color-accent, 0.8);
  }

  &.pencil-tray__action--clear:hover:not(:disabled) {
    border-color: $color-danger;
    color: $color-danger;
  }
}
</style>
