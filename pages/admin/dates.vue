<template>
  <UITopMenu />

  <div class="page page--admin-settings">
    <div class="settings-shell">
      <AdminNav />
      <header class="settings-hero">
        <div>
          <p class="settings-hero__eyebrow">Admin Controls</p>
          <h1 class="settings-hero__title">Dates</h1>
          <p class="settings-hero__subtitle">
            The league, its seasons, the draft events and free dates, as everyone sees them under Dates. From a week before a draft event
            and before the end of a season, every player gets one missive a day.
          </p>
        </div>

        <div class="settings-hero__actions">
          <button type="button" class="btn btn--primary" :disabled="saving || uploading > 0" @click="save">
            {{ saving ? 'Saving...' : uploading ? 'Uploading...' : 'Save Dates' }}
          </button>
        </div>
      </header>

      <p v-if="successMessage" class="form-msg form-msg--success" role="status">{{ successMessage }}</p>
      <p v-if="errorMessage" class="form-msg form-msg--error" role="alert">{{ errorMessage }}</p>

      <section class="settings-card">
        <div class="settings-card__header">
          <h2 class="settings-card__title">League &amp; Seasons</h2>
          <p class="settings-card__subtitle">Only games dated between League Start and League End are counted or shown. Leave a date empty to keep that side open.</p>
        </div>

        <div class="settings-subgrid">
          <label class="form-field">
            <span class="form-label">League Start</span>
            <input v-model="form.seasons.leagueStartDate" type="date" class="form-input" />
          </label>
          <label class="form-field">
            <span class="form-label">League End</span>
            <input v-model="form.seasons.leagueEndDate" type="date" class="form-input" />
          </label>
        </div>

        <label class="toggle-field">
          <input v-model="form.seasons.enabled" type="checkbox" class="toggle-field__input" />
          <span class="toggle-field__copy">
            <span class="toggle-field__label">Split the league into seasons</span>
            <span class="toggle-field__hint">Player Rating uses the current season for recent form. A finished season in which a player has fewer than {{ SEASON_MINIMUM_GAMES }} games scores 0 for them.</span>
          </span>
        </label>

        <template v-if="form.seasons.enabled">
          <div class="settings-subgrid">
            <label class="form-field">
              <span class="form-label">Number Of Seasons</span>
              <input v-model.number="form.seasons.seasonCount" type="number" step="1" min="1" max="12" class="form-input" />
              <span class="form-help">The league is split into seasons of equal length unless a start is set below.</span>
            </label>
          </div>
          <div v-if="seasonRanges.length" class="settings-subgrid">
            <label v-for="season in seasonRanges" :key="season.index" class="form-field">
              <span class="form-label">{{ season.label }} start</span>
              <input v-model="form.seasons.seasonStartDates[season.index]" type="date" class="form-input" />
              <span class="form-help">
                {{ form.seasons.seasonStartDates[season.index] ? '' : 'Automatic: ' }}{{ formatDayRange(season.startDate, season.endDate) }}
              </span>
            </label>
          </div>
          <p v-else class="form-help form-help--error">Seasons need a league start and a league end after it.</p>
        </template>
      </section>

      <section class="settings-card">
        <div class="settings-card__header">
          <h2 class="settings-card__title">Draft &amp; Sealed Events</h2>
          <p class="settings-card__subtitle">
            {{ MAX_DRAFT_EVENTS }} per league year. Day, set and artwork can each follow later; an event shows on the Dates page as soon as one of them is there.
            The set may be one Scryfall does not list yet: a known code fills in its name, any other code and name are kept as typed.
          </p>
        </div>

        <datalist id="draft-set-options">
          <option v-for="set in setOptions" :key="set.code" :value="set.code.toUpperCase()">{{ set.name }}</option>
        </datalist>

        <div class="draft-slots">
          <fieldset v-for="(draft, index) in form.drafts" :key="index" class="draft-slot">
            <legend class="draft-slot__legend">Event {{ index + 1 }}</legend>

            <div
              class="draft-slot__art"
              :class="{ 'draft-slot__art--empty': !draft.artwork }"
              @dragover.prevent
              @drop.prevent="uploadArtwork(draft, $event.dataTransfer?.files[0])"
            >
              <img v-if="draft.artwork" :src="eventArtworkUrl(draft.artwork)" :alt="`Artwork of event ${index + 1}`" />
              <label class="draft-slot__upload">
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  class="draft-slot__file"
                  :aria-label="`Artwork of event ${index + 1}`"
                  @change="onArtworkChosen(draft, $event)"
                />
                <span class="btn btn--muted">{{ draft.uploading ? 'Uploading…' : draft.artwork ? 'Replace artwork' : 'Upload artwork' }}</span>
              </label>
              <button v-if="draft.artwork" type="button" class="btn btn--ghost draft-slot__clear" @click="draft.artwork = ''">Remove</button>
            </div>
            <p v-if="draft.problem" class="form-help form-help--error" role="alert">{{ draft.problem }}</p>

            <div class="draft-slot__fields">
              <label class="form-field">
                <span class="form-label">Day</span>
                <input v-model="draft.date" type="date" class="form-input" />
                <span v-if="outsideLeague(draft.date)" class="form-help form-help--error">Outside the league.</span>
              </label>
              <label class="form-field">
                <span class="form-label">Format</span>
                <select v-model="draft.kind" class="form-input">
                  <option value="draft">Draft</option>
                  <option value="sealed">Sealed</option>
                </select>
              </label>
              <label class="form-field">
                <span class="form-label">Set code</span>
                <input
                  :value="draft.code"
                  type="text"
                  class="form-input"
                  list="draft-set-options"
                  maxlength="6"
                  placeholder="e.g. BLB"
                  @input="onCodeInput(draft, ($event.target as HTMLInputElement).value)"
                />
                <span v-if="draft.code.trim()" class="form-help" :class="{ 'form-help--error': codeHint(draft.code).error }">{{ codeHint(draft.code).text }}</span>
              </label>
              <label class="form-field">
                <span class="form-label">Set name</span>
                <input v-model="draft.name" type="text" class="form-input" maxlength="100" placeholder="e.g. Bloomburrow" />
              </label>
              <label class="form-field">
                <span class="form-label">Boosters per player</span>
                <input v-model.number="draft.boosters" type="number" class="form-input" min="1" :max="MAX_EVENT_SET_BOOSTERS" step="1" />
                <span class="form-help">The Event-Set each player scans or imports: one booster at a time, this many in all.</span>
              </label>
            </div>
            <button v-if="draft.date || draft.code || draft.name || draft.artwork" type="button" class="draft-slot__reset" @click="form.drafts[index] = emptyDraft()">
              Clear this event
            </button>
          </fieldset>
        </div>
      </section>

      <section class="settings-card">
        <div class="settings-card__header">
          <h2 class="settings-card__title">Free Dates</h2>
          <p class="settings-card__subtitle">Anything else worth a place in the timeline, for example a big play session.</p>
        </div>

        <ul v-if="form.freeDates.length" class="free-dates">
          <li v-for="(entry, index) in form.freeDates" :key="entry.key" class="free-date">
            <label class="form-field">
              <span class="form-label">Name</span>
              <input v-model="entry.title" type="text" class="form-input" :maxlength="MAX_EVENT_TITLE_LENGTH" placeholder="Big play session" />
            </label>
            <label class="form-field">
              <span class="form-label">Day</span>
              <input v-model="entry.date" type="date" class="form-input" />
            </label>
            <label class="form-field">
              <span class="form-label">Last day (optional)</span>
              <input v-model="entry.endDate" type="date" class="form-input" :min="entry.date" />
            </label>
            <label class="form-field">
              <span class="form-label">Note (optional)</span>
              <input v-model="entry.note" type="text" class="form-input" :maxlength="MAX_EVENT_NOTE_LENGTH" placeholder="Where, from when, what to bring" />
            </label>
            <button type="button" class="btn btn--ghost free-date__remove" :aria-label="`Remove ${entry.title || 'this date'}`" @click="form.freeDates.splice(index, 1)">×</button>
          </li>
        </ul>
        <button type="button" class="btn btn--muted" :disabled="form.freeDates.length >= MAX_FREE_DATES" @click="addFreeDate">Add a date</button>
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
import {
  EVENT_SET_BOOSTERS,
  eventArtworkUrl,
  MAX_DRAFT_EVENTS,
  MAX_EVENT_SET_BOOSTERS,
  MAX_EVENT_NOTE_LENGTH,
  MAX_EVENT_TITLE_LENGTH,
  MAX_FREE_DATES,
  type DraftEventKind,
} from '~/utils/leagueEvents'
import {
  buildLeagueSeasonRanges,
  SEASON_MINIMUM_GAMES,
  type LeagueSettingsDocument,
  type ResolvedLeagueSettings,
} from '~/utils/leagueSettings'
import { formatDayRange } from '~/utils/leagueTimeline'

definePageMeta({ middleware: [] })

const { refreshSession, isAdmin } = useAuth()
await refreshSession()
if (!isAdmin.value) await navigateTo('/login')

const { settings, init, applyLocalSettings } = useLeagueSettings()
const { refresh: refreshLeagueState } = useLeagueState()
await init(true)

const { options: setOptions, findByCode } = useCatalogSets()

type DraftRow = {
  id: string
  kind: DraftEventKind
  date: string
  /** Set code as typed; it need not be on Scryfall yet (sets not yet released). */
  code: string
  name: string
  artwork: string
  /** Boosters each player opens at the event (their Event-Set). */
  boosters: number
  uploading: boolean
  problem: string
}

let nextKey = 1
const emptyDraft = (): DraftRow => ({ id: '', kind: 'draft', date: '', code: '', name: '', artwork: '', boosters: EVENT_SET_BOOSTERS, uploading: false, problem: '' })

function createForm({ seasons, dates }: ResolvedLeagueSettings) {
  const drafts = dates.drafts.map((draft): DraftRow => ({
    ...emptyDraft(),
    id: draft.id,
    kind: draft.kind,
    date: draft.date,
    code: draft.set.toUpperCase(),
    name: draft.setName,
    artwork: draft.artwork,
    boosters: draft.boosters,
  }))
  while (drafts.length < MAX_DRAFT_EVENTS) drafts.push(emptyDraft())
  return {
    seasons: { ...seasons, seasonStartDates: [...seasons.seasonStartDates] },
    drafts,
    freeDates: dates.freeDates.map((entry) => ({ ...entry, key: nextKey++ })),
  }
}

const form = reactive(createForm(settings.value))
const seasonRanges = computed(() => buildLeagueSeasonRanges({
  ...form.seasons,
  // An emptied number field holds ''; the server refuses numbers outside 1–12.
  seasonCount: Math.min(12, Number(form.seasons.seasonCount) || 1),
}))

function outsideLeague(day: string) {
  const { leagueStartDate: start, leagueEndDate: end } = form.seasons
  return Boolean(day) && Boolean((start && day < start) || (end && day > end))
}

const SET_CODE = /^[a-z0-9]{2,6}$/i

function codeHint(code: string): { text: string, error: boolean } {
  const typed = code.trim()
  if (!SET_CODE.test(typed)) return { text: 'A set code has 2 to 6 letters or digits.', error: true }
  const known = findByCode(typed)
  return known
    ? { text: `On Scryfall: ${known.name}`, error: false }
    : { text: 'Not on Scryfall (yet): type the name yourself.', error: false }
}

/** A known code fills in the set's name, unless the admin typed a name of their own. */
function onCodeInput(draft: DraftRow, value: string) {
  // The name came from the code typed before when it is that set's name.
  const filledIn = !draft.name.trim() || draft.name === findByCode(draft.code.trim())?.name
  draft.code = value.toUpperCase()
  if (filledIn) draft.name = findByCode(value.trim())?.name ?? ''
}

function addFreeDate() {
  form.freeDates.push({ id: '', title: '', date: '', endDate: '', note: '', key: nextKey++ })
}

// ── Artwork ──────────────────────────────────────────────────────────────────

const MAX_ARTWORK_WIDTH = 1920
const uploading = computed(() => form.drafts.filter((draft) => draft.uploading).length)

/** The picture no larger than pages show it; as it is when the browser cannot read or shrink it. */
async function shrinkPicture(file: File): Promise<Blob> {
  try {
    const picture = await createImageBitmap(file)
    const scale = Math.min(1, MAX_ARTWORK_WIDTH / Math.max(picture.width, picture.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(picture.width * scale)
    canvas.height = Math.round(picture.height * scale)
    const context = canvas.getContext('2d')!
    // JPEG has no transparency: see-through parts get the plate's colour.
    context.fillStyle = '#0a0908'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(picture, 0, 0, canvas.width, canvas.height)
    picture.close()
    const shrunk = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.86))
    return shrunk && shrunk.size < file.size ? shrunk : file
  } catch {
    return file
  }
}

async function uploadArtwork(draft: DraftRow, file: File | undefined) {
  if (!file || draft.uploading) return
  draft.problem = ''
  draft.uploading = true
  try {
    const { id } = await $fetch<{ id: string }>('/api/admin/dates/artwork', {
      method: 'POST',
      body: await shrinkPicture(file),
      headers: { 'Content-Type': 'application/octet-stream' },
    })
    draft.artwork = id
    successMessage.value = ''
  } catch (error: any) {
    draft.problem = error?.data?.statusMessage ?? 'Could not upload the picture.'
  } finally {
    draft.uploading = false
  }
}

function onArtworkChosen(draft: DraftRow, event: Event) {
  const input = event.target as HTMLInputElement
  void uploadArtwork(draft, input.files?.[0])
  // The same file can be chosen again after a failed upload.
  input.value = ''
}

// ── Saving ───────────────────────────────────────────────────────────────────

const saving = ref(false)
const successMessage = ref('')
const errorMessage = ref('')

async function save() {
  saving.value = true
  successMessage.value = ''
  errorMessage.value = ''
  try {
    const response = await $fetch<{ settings: LeagueSettingsDocument }>('/api/admin/dates', {
      method: 'PUT',
      body: {
        seasons: form.seasons,
        events: {
          drafts: form.drafts
            .filter((draft) => draft.date || draft.code.trim() || draft.name.trim() || draft.artwork)
            .map(({ id, kind, date, code, name, artwork, boosters }) => ({
              id,
              kind,
              date,
              artwork,
              boosters,
              set: code.trim(),
              setName: name.trim(),
            })),
          freeDates: form.freeDates.map(({ key: _key, ...entry }) => entry),
        },
      },
    })
    applyLocalSettings(response.settings)
    Object.assign(form, createForm(settings.value))
    successMessage.value = 'Dates saved.'
    // Games inside the league window and the seasons decide the standings.
    await refreshLeagueState()
  } catch (error: any) {
    errorMessage.value = error?.data?.statusMessage ?? 'Failed to save the dates.'
  } finally {
    saving.value = false
  }
}
</script>

<style lang="scss" scoped src="~/assets/styles/admin-settings.scss" />

<style lang="scss" scoped>
.draft-slots {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 26rem), 1fr));
  gap: $spacing-4;
}

.draft-slot {
  display: flex;
  flex-direction: column;
  gap: $spacing-3;
  min-width: 0;
  padding: $spacing-3 $spacing-4 $spacing-4;
  border: 1px solid rgba($color-accent, 0.25);
  background: rgba($color-bg-elevated, 0.4);

  &__legend {
    padding: 0 $spacing-2;
    color: $color-accent;
    @include ui-label(0.72rem);
  }

  &__art {
    position: relative;
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: $spacing-2;
    aspect-ratio: 5 / 2;
    padding: $spacing-2;
    overflow: hidden;
    background: rgba($color-bg-sunken, 0.8);

    img {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      object-fit: cover;
      object-position: center 30%;
    }

    .btn { background: rgba(10, 9, 8, 0.88); }

    &--empty {
      align-items: center;
      justify-content: center;
      border: 1px dashed rgba($color-accent, 0.35);
    }
  }

  &__upload {
    position: relative;
    z-index: 1;
    cursor: pointer;
  }

  // Over the button, so it can be reached and focused like one.
  &__file {
    position: absolute;
    inset: 0;
    width: 100%;
    opacity: 0;
    cursor: pointer;

    &:focus-visible + .btn {
      outline: 2px solid $color-accent;
      outline-offset: 2px;
    }
  }

  &__clear {
    position: relative;
    z-index: 1;
  }

  &__fields {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: $spacing-3;
  }

  &__reset {
    align-self: flex-start;
    padding: 0;
    border: 0;
    background: none;
    color: $color-text-muted;
    font: inherit;
    font-size: $font-size-xs;
    text-decoration: underline dotted;
    cursor: pointer;

    &:hover { color: $color-danger; }
  }
}

.free-dates {
  display: flex;
  flex-direction: column;
  gap: $spacing-3;
  margin: 0 0 $spacing-4;
  list-style: none;
}

.free-date {
  display: grid;
  grid-template-columns: minmax(0, 1.2fr) 11rem 11rem minmax(0, 1.6fr) 40px;
  align-items: end;
  gap: $spacing-3;

  &__remove {
    height: 42px;
    padding: 0;
    font-size: 1.2rem;
    line-height: 1;
  }

  @media (max-width: 1100px) {
    grid-template-columns: 1fr 1fr;
    padding-bottom: $spacing-3;
    border-bottom: 1px solid rgba($border-color, 0.5);

    &__remove { justify-self: start; width: 42px; }
  }

  @media (max-width: $breakpoint-sm) {
    grid-template-columns: 1fr;
  }
}
</style>
