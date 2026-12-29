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

const timeline = computed(() => buildLeagueTimeline(settings.value, now.value))
const undated = computed(() => settings.value.dates.drafts
  .map((draft, index) => ({ draft, number: index + 1 }))
  .filter(({ draft }) => !draft.date))
</script>

<style lang="scss" scoped>
// The bars keep to the timeline's column; nested to win over the component's own, wider width.
.page--dates .dates-progress {
  width: min(100%, 56rem);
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
