<template>
  <div class="rich-text-editor">
    <div class="rich-text-editor__toolbar" aria-label="Formatting controls">
      <button type="button" title="Bold" aria-label="Bold" @mousedown.prevent @click="command('bold')"><strong>B</strong></button>
      <button type="button" title="Italic" aria-label="Italic" @mousedown.prevent @click="command('italic')"><em>I</em></button>
      <button type="button" title="Heading" aria-label="Heading" @mousedown.prevent @click="format('h3')">H</button>
      <button type="button" title="Paragraph" aria-label="Paragraph" @mousedown.prevent @click="format('p')">P</button>
      <button type="button" title="Bulleted list" aria-label="Bulleted list" @mousedown.prevent @click="command('insertUnorderedList')">• List</button>
      <button type="button" title="Numbered list" aria-label="Numbered list" @mousedown.prevent @click="command('insertOrderedList')">1. List</button>
      <span class="rich-text-editor__swatches">
        <button
          v-for="swatch in colorSwatches"
          :key="swatch.name"
          type="button"
          class="rich-text-editor__swatch"
          :class="{ 'rich-text-editor__swatch--active': isActiveColor(swatch.value) }"
          :style="{ '--swatch-color': swatch.value }"
          :title="swatch.name"
          :aria-label="`Color text ${swatch.name}`"
          @mousedown.prevent
          @click="setColor(swatch.value)"
        />
        <button
          type="button"
          class="rich-text-editor__swatch rich-text-editor__swatch--clear"
          title="Clear color"
          aria-label="Clear text color"
          @mousedown.prevent
          @click="setColor('inherit')"
        >✕</button>
      </span>
      <button
        type="button"
        class="rich-text-editor__image"
        title="Insert picture (or paste / drop one into the text)"
        aria-label="Insert picture"
        :disabled="addingImages"
        @mousedown.prevent
        @click="chooseImages"
      >{{ addingImages ? 'Adding…' : 'Picture' }}</button>
      <input
        ref="imageInput"
        type="file"
        :accept="RICH_TEXT_IMAGE_TYPES.join(',')"
        multiple
        hidden
        @input.stop
        @change.stop="onImagesChosen"
      />
      <button
        v-if="variables.length"
        ref="linkButton"
        type="button"
        class="rich-text-editor__link"
        :class="{ 'rich-text-editor__link--open': variableMenuOpen }"
        title="Link a value from the league settings"
        aria-label="Link setting"
        :aria-expanded="variableMenuOpen"
        @mousedown.prevent
        @click="toggleVariableMenu"
      >{x} Link setting</button>
    </div>
    <div
      v-if="variableMenuOpen"
      ref="variableMenu"
      class="rich-text-editor__variables"
      role="dialog"
      aria-label="Link a setting"
      @keydown.esc.prevent="closeVariableMenu(true)"
    >
      <input
        ref="variableSearch"
        v-model="variableQuery"
        type="search"
        class="rich-text-editor__variables-search"
        placeholder="Search settings…"
        aria-label="Search settings"
        @keydown.enter.prevent="filteredVariables[0] && insertVariable(filteredVariables[0])"
      />
      <div class="rich-text-editor__variables-list">
        <template v-for="group in groupedVariables" :key="group.name">
          <div class="rich-text-editor__variables-group">{{ group.name }}</div>
          <button
            v-for="variable in group.items"
            :key="variable.key"
            type="button"
            class="rich-text-editor__variables-item"
            @mousedown.prevent
            @click="insertVariable(variable)"
          >
            <span>{{ variable.label }}</span>
            <span class="rich-text-editor__variables-value">{{ variable.value }}</span>
          </button>
        </template>
        <p v-if="!filteredVariables.length" class="rich-text-editor__variables-empty">No setting matches.</p>
      </div>
    </div>
    <div
      ref="editor"
      class="rich-text-editor__content"
      contenteditable="true"
      role="textbox"
      aria-multiline="true"
      :aria-label="ariaLabel"
      @input="emitValue"
      @blur="emitValue"
      @paste="onPaste"
      @dragover="onDragOver"
      @drop="onDrop"
    />
    <p v-if="imageError" class="rich-text-editor__error" role="alert">{{ imageError }}</p>
  </div>
</template>

<script setup lang="ts">
import { ruleVariableHtml, type RuleVariable } from '~/utils/ruleVariables'
import { RICH_TEXT_IMAGE_TYPES, toRichTextImage } from '~/utils/richTextImage'

const props = withDefaults(defineProps<{
  modelValue: string
  ariaLabel?: string
  /** Settings the text can link to (utils/ruleVariables); empty hides the button. */
  variables?: RuleVariable[]
}>(), { ariaLabel: 'Rich text editor', variables: () => [] })

const emit = defineEmits<{ 'update:modelValue': [value: string] }>()
const editor = ref<HTMLDivElement | null>(null)

function syncValue(value: string) {
  if (!editor.value || editor.value.innerHTML === value) return
  editor.value.innerHTML = value
  refreshVariableChips()
}

onMounted(() => syncValue(props.modelValue))
watch(() => props.modelValue, syncValue)
watch(() => props.variables, () => refreshVariableChips())

/** Linked settings show their current value, as one chip the caret cannot enter. */
function refreshVariableChips() {
  const byKey = new Map(props.variables.map((variable) => [variable.key, variable]))
  editor.value?.querySelectorAll<HTMLElement>('[data-setting]').forEach((chip) => {
    const variable = byKey.get(chip.dataset.setting ?? '')
    chip.className = 'rule-var'
    chip.contentEditable = 'false'
    chip.title = variable ? `${variable.group}: ${variable.label}` : 'Unknown setting'
    if (variable && chip.textContent !== variable.value) chip.textContent = variable.value
  })
}

const variableMenu = ref<HTMLDivElement | null>(null)
const linkButton = ref<HTMLButtonElement | null>(null)
const variableSearch = ref<HTMLInputElement | null>(null)
const variableMenuOpen = ref(false)
const variableQuery = ref('')
let savedRange: Range | null = null

const filteredVariables = computed(() => {
  const words = variableQuery.value.toLowerCase().split(/\s+/).filter(Boolean)
  return props.variables.filter((variable) => {
    const text = `${variable.group} ${variable.label} ${variable.value}`.toLowerCase()
    return words.every((word) => text.includes(word))
  })
})

const groupedVariables = computed(() => {
  const groups = new Map<string, RuleVariable[]>()
  for (const variable of filteredVariables.value) {
    groups.set(variable.group, [...(groups.get(variable.group) ?? []), variable])
  }
  return [...groups].map(([name, items]) => ({ name, items }))
})

/** The selection, when it is in this editor. */
function currentRange() {
  const selection = window.getSelection()
  const range = selection?.rangeCount ? selection.getRangeAt(0) : null
  return range && editor.value?.contains(range.commonAncestorContainer) ? range.cloneRange() : null
}

function toggleVariableMenu() {
  if (variableMenuOpen.value) return closeVariableMenu(true)
  // The search field takes the focus: remember where the value goes.
  savedRange = currentRange()
  variableQuery.value = ''
  variableMenuOpen.value = true
  nextTick(() => variableSearch.value?.focus())
}

function closeVariableMenu(refocus = false) {
  variableMenuOpen.value = false
  if (refocus) restoreSelection()
}

function restoreSelection(range = savedRange) {
  const target = editor.value
  if (!target) return
  target.focus()
  const selection = window.getSelection()
  if (!selection) return
  if (!range) {
    range = document.createRange()
    range.selectNodeContents(target)
    range.collapse(false)
  }
  selection.removeAllRanges()
  selection.addRange(range)
}

function insertVariable(variable: RuleVariable) {
  closeVariableMenu()
  restoreSelection()
  const html = ruleVariableHtml(variable.key, escapeText(variable.value), { editable: true })
  // insertHTML keeps the browser's undo history; the trailing space leaves the caret outside the chip.
  document.execCommand('insertHTML', false, `${html}&nbsp;`)
  refreshVariableChips()
  emitValue()
  savedRange = null
}

const imageInput = ref<HTMLInputElement | null>(null)
const addingImages = ref(false)
const imageError = ref('')
let imageRange: Range | null = null

function chooseImages() {
  imageRange = currentRange()
  imageInput.value?.click()
}

function onImagesChosen(event: Event) {
  const input = event.target as HTMLInputElement
  void insertImages([...(input.files ?? [])], imageRange)
  // The same file can be chosen again.
  input.value = ''
}

function onPaste(event: ClipboardEvent) {
  const files = imageFiles(event.clipboardData)
  // Office apps add a picture of the copied text: that is a text paste.
  if (!files.length || event.clipboardData?.getData('text/plain')) return
  event.preventDefault()
  void insertImages(files, currentRange())
}

function onDragOver(event: DragEvent) {
  if (event.dataTransfer?.types.includes('Files')) event.preventDefault()
}

function onDrop(event: DragEvent) {
  if (!event.dataTransfer?.files.length) return
  // Also for other files: the browser would open them and leave the page.
  event.preventDefault()
  const files = imageFiles(event.dataTransfer)
  if (files.length) void insertImages(files, rangeFromPoint(event.clientX, event.clientY))
  else imageError.value = 'Only pictures can be added to the text.'
}

function imageFiles(data: DataTransfer | null) {
  return [...(data?.files ?? [])].filter((file) => file.type.startsWith('image/'))
}

function rangeFromPoint(x: number, y: number) {
  const position = document.caretPositionFromPoint?.(x, y)
  let range: Range | null = null
  if (position) {
    range = document.createRange()
    range.setStart(position.offsetNode, position.offset)
  } else {
    range = document.caretRangeFromPoint?.(x, y) ?? null
  }
  return range && editor.value?.contains(range.startContainer) ? range : null
}

async function insertImages(files: File[], range: Range | null) {
  if (!files.length || addingImages.value) return
  imageError.value = ''
  addingImages.value = true
  try {
    const images = await Promise.allSettled(files.map(toRichTextImage))
    const html = images.map((image) => image.status === 'fulfilled' ? `<img src="${image.value}" alt="">` : '').join('')
    if (images.some((image) => image.status === 'rejected')) {
      imageError.value = 'A picture could not be read. Use PNG, JPEG, WebP or GIF.'
    }
    if (!html || !editor.value) return
    restoreSelection(range)
    document.execCommand('insertHTML', false, html)
    emitValue()
  } finally {
    addingImages.value = false
  }
}

function escapeText(value: string) {
  return value.replace(/[&<>]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[char] ?? char)
}

function onDocumentPointerDown(event: PointerEvent) {
  if (!variableMenuOpen.value) return
  const target = event.target as Node
  if (variableMenu.value?.contains(target) || linkButton.value?.contains(target)) return
  closeVariableMenu()
}

onMounted(() => document.addEventListener('pointerdown', onDocumentPointerDown))
onBeforeUnmount(() => document.removeEventListener('pointerdown', onDocumentPointerDown))

function emitValue() {
  emit('update:modelValue', editor.value?.innerHTML ?? '')
}

function command(name: string) {
  editor.value?.focus()
  document.execCommand(name)
  emitValue()
}

function format(tag: 'h3' | 'p') {
  editor.value?.focus()
  document.execCommand('formatBlock', false, tag)
  emitValue()
}

const colorSwatches = [
  { name: 'Purple', value: '#d4533f' },
  { name: 'Green', value: '#2c9c6a' },
  { name: 'Yellow', value: '#e8a030' },
]

const activeColor = ref('')

function setColor(value: string) {
  editor.value?.focus()
  document.execCommand('foreColor', false, value)
  emitValue()
  refreshActiveColor()
}

function refreshActiveColor() {
  if (document.activeElement !== editor.value) {
    activeColor.value = ''
    return
  }
  try {
    activeColor.value = document.queryCommandValue('foreColor')
  } catch {
    activeColor.value = ''
  }
}

function isActiveColor(hex: string) {
  return !!activeColor.value && colorToRgb(activeColor.value) === colorToRgb(hex)
}

function colorToRgb(color: string) {
  const probe = document.createElement('span')
  probe.style.color = color
  document.body.appendChild(probe)
  const rgb = getComputedStyle(probe).color
  document.body.removeChild(probe)
  return rgb
}

onMounted(() => document.addEventListener('selectionchange', refreshActiveColor))
onBeforeUnmount(() => document.removeEventListener('selectionchange', refreshActiveColor))
</script>

<style lang="scss" scoped>
.rich-text-editor { position: relative; }
.rich-text-editor__toolbar { display: flex; flex-wrap: wrap; gap: 4px; margin-bottom: $spacing-2; opacity: .12; transition: opacity $transition-fast; }
.rich-text-editor:hover .rich-text-editor__toolbar, .rich-text-editor:focus-within .rich-text-editor__toolbar { opacity: 1; }
.rich-text-editor__toolbar button { padding: 3px 7px; border: 1px solid rgba($color-primary-light, .4); border-radius: $border-radius-sm; background: rgba($color-bg-elevated, .75); color: $color-text; font: inherit; font-size: 11px; cursor: pointer; }
.rich-text-editor__toolbar button:hover { border-color: $color-primary-light; background: rgba($color-primary, .2); }
.rich-text-editor__swatches { display: flex; align-items: center; gap: 4px; margin-left: 4px; padding-left: 8px; border-left: 1px solid rgba($color-primary-light, .25); }
.rich-text-editor__swatch { box-sizing: border-box; width: 18px; height: 18px; padding: 0; border: 1px solid rgba(255, 255, 255, .25); border-radius: $border-radius-full; background: var(--swatch-color); cursor: pointer; }
.rich-text-editor__swatch:hover { border-color: $color-text; transform: scale(1.1); }
.rich-text-editor__swatch--active { border-color: $color-text; box-shadow: 0 0 0 2px rgba($color-text, .4); }
.rich-text-editor__swatch--clear { display: flex; align-items: center; justify-content: center; background: rgba($color-bg-elevated, .75); color: $color-text-muted; font-size: 10px; line-height: 1; }
.rich-text-editor__swatch--clear:hover { color: $color-text; }
.rich-text-editor__content { box-sizing: border-box; width: 100%; min-height: 1.7em; padding: 2px 4px; border: 1px solid transparent; border-radius: $border-radius-sm; outline: none; overflow: visible; white-space: pre-wrap; }
.rich-text-editor__toolbar .rich-text-editor__link { margin-left: 4px; font-family: inherit; }
.rich-text-editor__toolbar .rich-text-editor__link--open { border-color: $color-primary-light; background: rgba($color-primary, .2); }
.rich-text-editor__variables {
  position: absolute; z-index: 20; top: 30px; right: 0; width: min(360px, 100%);
  display: flex; flex-direction: column; gap: 6px; padding: 8px;
  border: 1px solid rgba($color-primary-light, .45); border-radius: $border-radius-md;
  background: $color-bg-elevated; box-shadow: 0 12px 32px rgba(0, 0, 0, .45);
  font-size: $font-size-xs; line-height: 1.4;
}
.rich-text-editor__variables-search { box-sizing: border-box; width: 100%; padding: 5px 8px; border: 1px solid rgba($color-primary-light, .35); border-radius: $border-radius-sm; outline: none; background: rgba(0, 0, 0, .25); color: $color-text; font: inherit; }
.rich-text-editor__variables-search:focus { border-color: $color-primary-light; }
.rich-text-editor__variables-list { max-height: 280px; overflow-y: auto; }
.rich-text-editor__variables-group { padding: 6px 6px 2px; color: $color-primary-light; font-size: 10px; font-weight: $font-weight-semibold; letter-spacing: .1em; text-transform: uppercase; }
.rich-text-editor__variables-item { display: flex; justify-content: space-between; gap: 12px; width: 100%; padding: 4px 6px; border: 0; border-radius: $border-radius-sm; background: transparent; color: $color-text; font: inherit; text-align: left; cursor: pointer; }
.rich-text-editor__variables-item:hover, .rich-text-editor__variables-item:focus-visible { background: rgba($color-primary, .2); outline: none; }
.rich-text-editor__variables-value { flex-shrink: 0; color: $color-accent; white-space: nowrap; }
.rich-text-editor__variables-empty { margin: 0; padding: 6px; color: $color-text-muted; }
.rich-text-editor__toolbar .rich-text-editor__image { margin-left: 4px; }
.rich-text-editor__toolbar button:disabled { cursor: default; opacity: .5; }
.rich-text-editor__error { margin: $spacing-2 0 0; color: $color-danger; font-size: $font-size-xs; }
.rich-text-editor__content :deep(img) { display: block; max-width: 100%; height: auto; margin: $spacing-2 0; border-radius: $border-radius-sm; }
.rich-text-editor__content :deep(.rule-var) { padding: 0 4px; border: 1px dashed rgba($color-accent, .6); border-radius: $border-radius-sm; background: rgba($color-accent, .12); color: $color-accent; white-space: nowrap; cursor: default; }
.rich-text-editor__content:hover, .rich-text-editor__content:focus { border-color: rgba($color-primary-light, .68); background: rgba($color-primary, .09); }
.rich-text-editor__content :deep(p), .rich-text-editor__content :deep(h3) { margin: 0 0 $spacing-3; }
.rich-text-editor__content :deep(p:last-child), .rich-text-editor__content :deep(h3:last-child) { margin-bottom: 0; }
</style>
