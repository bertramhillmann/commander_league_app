<template>
  <UITopMenu />

  <div class="page page--admin-unlocks">
    <div class="unl-shell">
      <AdminNav />

      <header class="unl-hero">
        <p class="unl-hero__eyebrow">Admin Controls</p>
        <h1 class="unl-hero__title">Unlocks</h1>
        <p class="unl-hero__subtitle">
          Edit the texts of every unlock. Each change is saved when you leave the field and applies in the app at once: titles and subtitles everywhere, missives for unlocks found from now on.
        </p>
      </header>

      <section class="unl-card" aria-label="Unlocks">
        <div class="unl-filters">
          <input v-model="search" type="search" class="unl-input unl-filters__search" placeholder="Search text, or #12 for a number" aria-label="Search unlocks" />
          <select v-model="group" class="unl-input unl-filters__group" aria-label="Area">
            <option value="">All areas</option>
            <option v-for="(label, key) in groups" :key="key" :value="key">{{ label }}</option>
          </select>
          <label class="unl-check"><input v-model="onlyUntested" type="checkbox" /> Only untested</label>
          <label class="unl-check"><input v-model="onlyFree" type="checkbox" /> Only free</label>
          <label class="unl-check"><input v-model="onlyQuick" type="checkbox" /> Only quick</label>
          <p class="unl-filters__count">{{ shown.length }} of {{ entries.length }} shown · {{ testedCount }} tested</p>
        </div>

        <p v-if="loadError" class="unl-empty">Could not load the unlocks. Reload the page to try again.</p>
        <p v-else-if="loading" class="unl-empty">Loading…</p>
        <p v-else-if="!shown.length" class="unl-empty">Nothing matches.</p>

        <ol v-else class="unl-list">
          <li v-for="entry in shown" :key="entry.id" class="unl-row" :class="{ 'unl-row--tested': entry.tested }">
            <div class="unl-row__head">
              <span class="unl-row__pic">
                <img v-if="iconUrl(entry.id)" :src="iconUrl(entry.id)!" alt="" loading="lazy" />
              </span>
              <div class="unl-row__meta">
                <p class="unl-row__number">
                  <span>#{{ entry.number }}</span>
                  <code class="unl-row__id">{{ entry.id }}</code>
                </p>
                <p class="unl-row__group">{{ groups[entry.group] ?? entry.group }}</p>
                <p class="unl-row__found">{{ foundText(entry) }}</p>
              </div>
              <div class="unl-row__side">
                <label class="unl-check"><input type="checkbox" :checked="entry.tested" @change="onTested(entry, ($event.target as HTMLInputElement).checked)" /> Tested</label>
                <span v-if="status[entry.id]" class="unl-status" :class="`unl-status--${status[entry.id]!.tone}`" role="status">{{ status[entry.id]!.text }}</span>
              </div>
            </div>

            <div class="unl-fields">
              <div v-for="field in fields" :key="field.key" class="unl-field" :class="`unl-field--${field.key}`">
                <label class="unl-field__label" :for="`${entry.id}-${field.key}`">
                  {{ field.label }}
                  <span v-if="isEdited(entry, field.key)" class="unl-field__edited">edited</span>
                  <button v-if="isEdited(entry, field.key)" type="button" class="unl-field__reset" @click="reset(entry, field.key)">Reset</button>
                </label>
                <input
                  v-if="field.rows === 1"
                  :id="`${entry.id}-${field.key}`"
                  v-model="drafts[entry.id]![field.key]"
                  type="text"
                  class="unl-input"
                  :maxlength="UNLOCK_TEXT_MAX[field.key]"
                  @change="save(entry, field.key)"
                  @blur="save(entry, field.key)"
                />
                <textarea
                  v-else
                  :id="`${entry.id}-${field.key}`"
                  v-model="drafts[entry.id]![field.key]"
                  class="unl-input unl-input--area"
                  :rows="field.rows"
                  :maxlength="UNLOCK_TEXT_MAX[field.key]"
                  @change="save(entry, field.key)"
                  @blur="save(entry, field.key)"
                ></textarea>
              </div>
            </div>
          </li>
        </ol>
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
import {
  UNLOCK_TEXT_MAX,
  isUnlockEditor,
  type AdminUnlockEntry,
  type AdminUnlockList,
  type AdminUnlockUpdate,
  type UnlockTextField,
  type UnlockTexts,
} from '~/utils/unlocks'

definePageMeta({ middleware: [] })
useHead({ title: 'Unlocks · Admin' })

const { refreshSession, user } = useAuth()
await refreshSession()
if (!isUnlockEditor(user.value)) await navigateTo('/dashboard')

const { displayName, ensureLoaded } = usePlayerNames()
await ensureLoaded()

const fields: Array<{ key: UnlockTextField, label: string, rows: number }> = [
  { key: 'label', label: 'Title', rows: 1 },
  { key: 'how', label: 'Subtitle', rows: 2 },
  { key: 'testNote', label: 'Text', rows: 4 },
  { key: 'missiveTitle', label: 'Missive title', rows: 1 },
  { key: 'missiveMessage', label: 'Missive text', rows: 3 },
]

const entries = ref<AdminUnlockEntry[]>([])
const groups = ref<Record<string, string>>({})
/** What the inputs hold, per unlock (kept while saving). */
const drafts = reactive<Record<string, UnlockTexts>>({})
const status = reactive<Record<string, { tone: 'saving' | 'saved' | 'error', text: string } | undefined>>({})
const loading = ref(true)
const loadError = ref(false)

const search = ref('')
const group = ref('')
const onlyUntested = ref(false)
const onlyFree = ref(false)
const onlyQuick = ref(false)

function textsOf(entry: AdminUnlockEntry): UnlockTexts {
  return { label: entry.label, how: entry.how, testNote: entry.testNote, missiveTitle: entry.missiveTitle, missiveMessage: entry.missiveMessage }
}

async function load() {
  try {
    const list = await $fetch<AdminUnlockList>('/api/admin/unlocks')
    groups.value = list.groups
    entries.value = list.entries
    for (const entry of list.entries) drafts[entry.id] = textsOf(entry)
  } catch (failure: any) {
    loadError.value = true
    if (failure?.statusCode === 403 || failure?.statusCode === 401) await navigateTo('/dashboard')
  } finally {
    loading.value = false
  }
}
onMounted(() => void load())

const dateFormat = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' })

function foundText(entry: AdminUnlockEntry) {
  if (!entry.ownerName) return 'Free'
  const when = entry.unlockedAt ? ` · ${dateFormat.format(new Date(entry.unlockedAt))}` : ''
  return `Found by ${displayName(entry.ownerName)}${when}`
}

const shown = computed(() => {
  const query = search.value.trim().toLowerCase()
  return entries.value.filter((entry) => {
    if (group.value && entry.group !== group.value) return false
    if (onlyUntested.value && entry.tested) return false
    if (onlyFree.value && entry.ownerName) return false
    if (onlyQuick.value && !entry.quick) return false
    if (!query) return true
    if (/^#\d+$/.test(query)) return entry.number === Number(query.slice(1))
    const texts = drafts[entry.id] ?? textsOf(entry)
    const haystack = [
      entry.id, `#${entry.number}`, groups.value[entry.group] ?? '', entry.ownerName ?? '',
      texts.label, texts.how, texts.testNote, texts.missiveTitle, texts.missiveMessage,
    ].join('\n').toLowerCase()
    return haystack.includes(query)
  })
})

const testedCount = computed(() => entries.value.filter((entry) => entry.tested).length)

const isEdited = (entry: AdminUnlockEntry, field: UnlockTextField) => (drafts[entry.id]?.[field] ?? entry[field]) !== entry.defaults[field]

async function update(entry: AdminUnlockEntry, body: AdminUnlockUpdate, fields: UnlockTextField[]) {
  status[entry.id] = { tone: 'saving', text: 'Saving…' }
  try {
    const saved = await $fetch<AdminUnlockEntry>(`/api/admin/unlocks/${encodeURIComponent(entry.id)}`, { method: 'PUT', body })
    entries.value = entries.value.map((item) => item.id === saved.id ? saved : item)
    // Only the saved fields take the answer; text typed meanwhile in other fields stays.
    for (const field of fields) drafts[entry.id]![field] = saved[field]
    status[entry.id] = { tone: 'saved', text: 'Saved' }
  } catch (failure: any) {
    status[entry.id] = { tone: 'error', text: failure?.data?.statusMessage ?? 'Could not save. Try again.' }
    if (body.tested !== undefined) entries.value = entries.value.map((item) => item.id === entry.id ? { ...item } : item)
  }
}

/** change and blur both fire on leaving a field: send each value once. */
const sent = new Map<string, string>()

async function save(entry: AdminUnlockEntry, field: UnlockTextField) {
  const value = drafts[entry.id]?.[field]
  const key = `${entry.id}.${field}`
  if (value === undefined || value === entry[field] || sent.get(key) === value) return
  sent.set(key, value)
  try {
    await update(entry, { [field]: value }, [field])
  } finally {
    sent.delete(key)
  }
}

function reset(entry: AdminUnlockEntry, field: UnlockTextField) {
  void update(entry, { [field]: '' }, [field])
}

function onTested(entry: AdminUnlockEntry, tested: boolean) {
  void update(entry, { tested }, [])
}
</script>

<style lang="scss" scoped>
.unl-shell {
  max-width: 1100px;
  margin: 0 auto;
  padding: $spacing-6 $spacing-6 $spacing-12;
  display: flex;
  flex-direction: column;
  gap: $spacing-6;

  @media (max-width: 760px) {
    padding-inline: $spacing-3;
  }
}

.unl-hero,
.unl-card {
  background: rgba($color-bg-card, 0.58);
  backdrop-filter: blur(10px);
  box-shadow: $shadow-md;
}

.unl-hero {
  padding: $spacing-6;
}

.unl-hero__eyebrow {
  margin: 0 0 $spacing-2;
  font-size: 11px;
  font-weight: $font-weight-semibold;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: rgba($color-primary-light, 0.8);
}

.unl-hero__title {
  margin: 0;
  color: $color-accent;
}

.unl-hero__subtitle {
  max-width: 720px;
  margin: $spacing-2 0 0;
  color: $color-text-muted;
}

.unl-card {
  display: flex;
  flex-direction: column;
  gap: $spacing-4;
  padding: $spacing-4;
}

.unl-empty {
  color: $color-text-muted;
}

.unl-filters {
  position: sticky;
  top: 0;
  z-index: 5;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: $spacing-2 $spacing-4;
  margin: (-$spacing-4) (-$spacing-4) 0;
  padding: $spacing-3 $spacing-4;
  background: rgba($color-bg-card, 0.95);
  border-bottom: 1px solid $border-color;
}

.unl-filters__search {
  flex: 1 1 220px;
  min-width: 0;
}

.unl-filters__group {
  flex: 0 1 200px;
}

.unl-filters__count {
  flex: 1 1 100%;
  margin: 0;
  color: $color-text-muted;
  font-size: $font-size-xs;
}

.unl-input {
  width: 100%;
  padding: 7px 10px;
  border: 1px solid $border-color-strong;
  border-radius: $border-radius-md;
  background: rgba($color-bg-elevated, 0.68);
  color: $color-text;
  font: inherit;
  font-size: $font-size-sm;

  &:focus-visible {
    outline: none;
    border-color: rgba($color-accent, 0.7);
  }

  &--area {
    resize: vertical;
  }
}

.unl-check {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: $color-text-muted;
  font-size: $font-size-sm;
  cursor: pointer;
}

.unl-list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.unl-row {
  display: flex;
  flex-direction: column;
  gap: $spacing-3;
  padding: $spacing-4 0;
  border-bottom: 1px solid $border-color;

  &:last-child {
    border-bottom: 0;
  }

  &--tested {
    opacity: 0.6;

    .unl-field--label .unl-input {
      text-decoration: line-through;
    }
  }
}

.unl-row__head {
  display: flex;
  align-items: center;
  gap: $spacing-3;
}

.unl-row__pic {
  flex: none;
  width: 64px;
  height: 64px;
  border-radius: 50%;
  overflow: hidden;
  border: 1px solid $border-color-strong;
  background: rgba($color-bg-elevated, 0.68);

  img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
}

.unl-row__meta {
  flex: 1;
  min-width: 0;

  p {
    margin: 0;
  }
}

.unl-row__number {
  display: flex;
  align-items: baseline;
  gap: $spacing-2;
  color: $color-accent;
  font-weight: $font-weight-semibold;
}

.unl-row__id {
  color: $color-text-muted;
  font-family: monospace;
  font-size: $font-size-xs;
}

.unl-row__group,
.unl-row__found {
  color: $color-text-muted;
  font-size: $font-size-xs;
}

.unl-row__side {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 4px;
}

.unl-status {
  font-size: $font-size-xs;
  font-weight: $font-weight-semibold;

  &--saving {
    color: $color-text-muted;
  }

  &--saved {
    color: $color-success;
  }

  &--error {
    color: $color-danger;
  }
}

.unl-fields {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: $spacing-3;

  @media (max-width: 700px) {
    grid-template-columns: 1fr;
  }
}

.unl-field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;

  &--testNote {
    grid-column: 1 / -1;
  }
}

.unl-field__label {
  display: flex;
  align-items: center;
  gap: $spacing-2;
  @include ui-label(0.6rem);
  color: $color-text-muted;
}

.unl-field__edited {
  color: $color-warning;
}

.unl-field__reset {
  padding: 0 8px;
  border: 1px solid rgba($color-danger, 0.45);
  border-radius: $border-radius-md;
  background: transparent;
  color: $color-danger;
  font: inherit;
  cursor: pointer;
}
</style>
