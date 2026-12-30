<template>
  <div class="page page--dates">
    <UIParallaxSparks />
    <UIOrnateHeading
      tag="h1"
      eyebrow="Season 2027"
      title="Events"
      subtitle=""
    />

    <DatesLeagueProgress class="dates-progress" />

    <div class="dates-propose">
      <button type="button" class="dates-propose__btn" @click="proposing = true"><span aria-hidden="true">+</span> Propose a game night</button>
      <p class="dates-propose__hint">Not an official event: pick a day and the time from which you can play, others can join you.</p>
    </div>
    <DatesGameNightDialog :open="proposing" @close="proposing = false" />

    <section v-if="timeline.length" class="dates-timeline" aria-label="Timeline">
      <DatesTimeline :entries="timeline" />
    </section>
    <p v-else-if="!undated.length" class="dates-empty">
      No dates are set yet.
      <NuxtLink v-if="isAdmin" to="/admin/dates">Set them under Admin Options → Dates.</NuxtLink>
    </p>

    <section v-if="undated.length" class="dates-undated" aria-labelledby="dates-undated-title">
      <h2 id="dates-undated-title" class="dates-undated__title">Day to be announced</h2>
      <div class="dates-undated__grid">
        <DatesDraftPlate v-for="entry in undated" :key="entry.draft.id" :draft="entry.draft" :number="entry.number">
          The day is not decided yet
        </DatesDraftPlate>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { buildLeagueTimeline } from '~/utils/leagueTimeline'

const { settings } = useLeagueSettings()
const { isAdmin } = useAuth()
const now = useLeagueClock()

// The plain red-black backdrop of the dashboard instead of the grunge photo.
useHead({ bodyAttrs: { class: 'backdrop-plain' } })

const { nights, refresh: refreshNights } = useGameNights()
const proposing = ref(false)

const timeline = computed(() => buildLeagueTimeline(settings.value, now.value, nights.value))

// Others register while the page is open: look again whenever it comes back into view.
function refreshWhenVisible() {
  if (document.visibilityState === 'visible') void refreshNights()
}
// Proposed, joined or removed by someone else: the websocket says so (league.changed).
const { leagueRevision } = useRealtimeNotifications()
watch(() => leagueRevision.value['game-nights'], () => void refreshNights())

onMounted(() => {
  void refreshNights()
  document.addEventListener('visibilitychange', refreshWhenVisible)
})
onBeforeUnmount(() => document.removeEventListener('visibilitychange', refreshWhenVisible))
const undated = computed(() => settings.value.dates.drafts
  .map((draft, index) => ({ draft, number: index + 1 }))
  .filter(({ draft }) => !draft.date))
</script>

<style lang="scss" scoped>
// The bars keep to the timeline's column; nested to win over the component's own, wider width.
.page--dates .dates-progress {
  width: min(100%, 56rem);
}

.dates-propose {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: $spacing-2 $spacing-4;
  width: min(100%, 56rem);
  margin: $spacing-6 auto 0;
  text-align: center;

  // The app's major button (button-major) in jade: the players' own, not the league's red.
  &__btn {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 7px 14px;
    @include button-major(0.7rem, 0.16em);
    border-color: rgba($color-secondary, 0.45);
    background: linear-gradient(180deg, #0f4a37, #072a1f);
    color: #b9f3dc;
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.08), 0 8px 22px -10px rgba($color-secondary, 0.55);

    span {
      font-size: 1rem;
      line-height: 1;
    }

    &:hover:not(:disabled),
    &:focus-visible {
      border-color: rgba($color-secondary, 0.8);
      color: #e4fff4;
      box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.12), 0 10px 26px -8px rgba($color-secondary, 0.7);
    }
  }

  &__hint {
    color: $color-text-muted;
    font-size: $font-size-xs;
    text-shadow: 0 2px 12px rgba(0, 0, 0, 0.9);
  }
}

.dates-timeline,
.dates-undated {
  width: min(100%, 56rem);
  margin: 0 auto $spacing-12;
}

// No panel: the entries float free over the sparks (see DatesTimeline).
.dates-timeline {
  padding: 50px 0;
}

.dates-undated__title {
  margin-bottom: $spacing-4;
  color: $color-text-muted;
  @include ui-label(0.8rem);
}

.dates-undated__grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 22rem), 1fr));
  gap: $spacing-4;
}

.dates-empty {
  padding: $spacing-8;
  text-align: center;
  color: $color-text-muted;

  a { color: $color-accent; }
}
</style>
