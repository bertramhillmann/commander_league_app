<template>
  <div class="page page--rules">
    <div class="rules-page">
      <header class="rules-page__head">
        <div class="rules-page__eyebrow">Limited Commander League</div>
        <input
          v-if="editing"
          v-model="editableRules.title"
          class="rules-page__title rules-page__editor"
          aria-label="Rulebook title"
          @update:model-value="dirty = true"
        />
        <h1 v-else class="rules-page__title">{{ editableRules.title }}</h1>
        <UIRichTextEditor
          v-if="editing"
          v-model="editableRules.subtitle"
          :variables="ruleVariables"
          class="rules-page__subtitle"
          aria-label="Rulebook subtitle"
          @input="dirty = true"
        />
        <div v-else class="rules-page__subtitle rules-page__rich-text" v-html="withValues(editableRules.subtitle)" />
        <div class="rules-page__links">
          <NuxtLink to="/rules/sets" class="rules-page__sets-link">Erlaubte Sets ansehen <span aria-hidden="true">→</span></NuxtLink>
          <NuxtLink to="/rules/banlist" class="rules-page__sets-link">Bannliste & Game Changer <span aria-hidden="true">→</span></NuxtLink>
        </div>
        <div v-if="isAdmin" class="rules-page__admin-actions">
          <span>{{ actionsHint }}</span>
          <div class="rules-page__admin-buttons">
            <button type="button" class="rules-page__preview" @click="previewing = !previewing">
              {{ previewing ? 'Back to editing' : 'View as player' }}
            </button>
            <button type="button" class="rules-page__save" :disabled="!dirty || saving" @click="saveRules">
              {{ saving ? 'Saving…' : 'Save rules' }}
            </button>
          </div>
        </div>
      </header>

      <div v-if="loading" class="rules-page__loading">Loading rules…</div>
      <div v-else class="rules-page__sections">
        <article v-for="(section, index) in editableRules.sections" :key="index" class="rules-section">
          <input
            v-if="editing"
            v-model="section.title"
            class="rules-section__title rules-page__editor"
            :aria-label="`Rule ${index + 1} heading`"
            @update:model-value="dirty = true"
          />
          <h2 v-else class="rules-section__title">{{ section.title }}</h2>
          <UIRichTextEditor
            v-if="editing"
            v-model="section.body"
            :variables="ruleVariables"
            class="rules-section__body"
            :aria-label="`Rule ${index + 1} text`"
            @input="dirty = true"
          />
          <div v-else-if="section.body" class="rules-section__body">
            <template v-for="(part, partIndex) in sectionParts(index)" :key="partIndex">
              <div v-if="part.html" class="rules-page__rich-text" v-html="part.html" />
              <!-- Right below the text that says which sets are allowed. -->
              <NuxtLink v-if="part.link === 'sets'" to="/rules/sets" class="rules-section__sets">
                <span>
                  <strong>Alle {{ STANDARD_SETS.length }} erlaubten Sets</strong>
                  <small>Die Liste der App, mit Suche und Links zu Scryfall</small>
                </span>
                <span aria-hidden="true">→</span>
              </NuxtLink>
              <!-- Right below the text about the ban list and the game changers: the season's lists, their source and date. -->
              <div v-else-if="part.link === 'lists'" class="rules-section__lists">
                <NuxtLink to="/rules/banlist#bannliste" class="rules-section__sets">
                  <span>
                    <strong>Commander-Bannliste: {{ COMMANDER_BANNED_CARDS.length }} Karten</strong>
                    <small>Stand {{ germanDate(BANNED_LIST.asOf) }} · Quelle: Scryfall</small>
                  </span>
                  <span aria-hidden="true">→</span>
                </NuxtLink>
                <NuxtLink to="/rules/banlist#game-changer" class="rules-section__sets">
                  <span>
                    <strong>Game Changer: {{ GAME_CHANGER_LIST.count }} Karten</strong>
                    <small>Stand {{ germanDate(GAME_CHANGER_LIST.asOf) }} · Quelle: Scryfall</small>
                  </span>
                  <span aria-hidden="true">→</span>
                </NuxtLink>
              </div>
            </template>
          </div>
        </article>
      </div>
      <p v-if="errorMessage" class="rules-page__error">{{ errorMessage }}</p>
    </div>
  </div>
</template>

<script setup lang="ts">
import { listRuleVariables, renderRuleVariables } from '~/utils/ruleVariables'
import { STANDARD_SETS } from '~/utils/standardSets'
import { BANNED_LIST, COMMANDER_BANNED_CARDS, GAME_CHANGER_LIST, germanDate } from '~/utils/seasonCardLists'

// Readable without signing in (middleware/auth.global.ts).
definePageMeta({ public: true })
// Now and then a riddle as a missive: RIDDLES IN THE DARK (composables/unlocks/useRiddle).
useRiddle()

type RuleSection = { title: string; body: string }
type LeagueRules = { title: string; subtitle: string; sections: RuleSection[] }

const { isAdmin, user } = useAuth()
const loading = ref(true)
const saving = ref(false)
const dirty = ref(false)
const errorMessage = ref('')
// Admins can look at the rules, unsaved changes included, the way players see them.
const previewing = ref(false)
const editing = computed(() => isAdmin.value && !previewing.value)
const actionsHint = computed(() => {
  if (previewing.value) return dirty.value ? 'What players will see once saved' : 'What players see'
  return dirty.value ? 'Unsaved changes' : 'Click any text to edit'
})

const defaultRules: LeagueRules = {
  title: 'Regelwerk: Limited Commander Langzeitliga',
  subtitle: 'Limited Commander League',
  sections: [
    { title: '1. Grundkonzept', body: 'Die Commander League ist eine einjährige Commander-Liga mit starkem Limited-Fokus.\n\nJede:r Spieler:in öffnet zu Beginn ein komplettes Play-Booster-Display. Aus diesem Display wird ein 100-Karten-Commander-Deck gebaut.\n\nIm weiteren Verlauf der Liga können Decks ausschließlich durch Karten erweitert werden, die in der Liga erspielt wurden.\n\nLeitgedanke der Liga\nAlle spielen mit ähnlichen, fairen Startbedingungen.\nDecks wachsen durchs Spiel und nicht durchs Geld.\nFairness, Kreativität und langfristiger Spielspaß stehen im Vordergrund.' },
    // HTML, to link the joining deadline to its setting (utils/ruleVariables: dates.firstGameUntil).
    { title: '2. Einstiegsregelung', body: '<p>Der Einstieg erfolgt über ein Play-Booster-Display eines Standard Sets des letzten Jahres. Aus diesem Display wird ein Liga-Commander-Deck gebaut.</p>'
      + '<p>Außerdem muss zum Einstieg das erste Produkt in den Preispool gegeben werden (siehe unten).</p>'
      + '<p>Spieler:innen können bis zum <span data-setting="dates.firstGameUntil.long">2. August 2027</span> einsteigen. Bis zum Ende dieses Tages muss ihr erstes gültiges Ligaspiel gespielt sein. '
      + 'Danach kann kein Spiel mit ihnen mehr eingetragen werden, und ein Einstieg ist im laufenden Ligajahr nicht mehr möglich.</p>' },
    { title: '3. Deckbau-Regeln', body: 'Es gelten die offiziellen Deckbauregeln für constructed Commander.\n\nEs gilt die offizielle Commander Bannliste.\n\nDie Karten der offiziellen „Game-Changer“-Liste sind gebannt.' },
    { title: '4. Spielregeln', body: 'Es gelten die offiziellen Jede:r-Gegen-Jeden-Multiplayer Commander-Regeln.\n\nBei Einstimmigkeit dürfen Pauper-Commander-Regeln angewendet werden.\n\nEin Spiel ist gültig und kann angerechnet werden, sofern mind. 3 Ligamitglieder teilnehmen und nur Liga-Decks gespielt werden.\n\nEs dürfen nur 3er, 4er und 5er Commander-Runden gespielt werden.\n\nEs kann neben Paper auch in TTS oder einer anderen Onlineplattform gespielt werden.' },
    { title: '5. Kartenpool & Deckerweiterung', body: 'Erlaubte Kartenquellen:\nInitiales Play-Booster-Display\nLimited-Events der Liga (z. B. Draft, Sealed)\nKarten dürfen dem Pool nur hinzugefügt werden (z. B. durch Drafts), wenn beim jeweiligen Event mindestens 50 % der Ligamitglieder (aufgerundet) teilgenommen haben.\nBei solchen Events abwesende Ligateilnehmer:innen dürfen Booster des gespielten Sets gleicher Anzahl öffnen und ihrem Pool hinzufügen.\nPreisbooster, die im Rahmen dieser Events gewonnen werden\nLooster (siehe unten)\nKartentausch mit anderen Ligamitgliedern\n\nZusätzliche Regeln:\nExtern verkaufte Karten gelten als aus dem Liga-Pool entfernt.\nProxies sind nicht erlaubt (sollte noch einmal abgestimmt werden).\nBasic-Länder dürfen frei hinzugefügt werden.\n\nExterne Kartenquellen sind verboten, u. a.:\nCardmarket oder andere Händler\nTausch mit Nicht-Liga-Spieler:innen\nKarten aus der eigenen privaten Sammlung' },
    { title: '6. „L-Punkte“', body: 'Jede Platzierung in einem gültigen Ligaspiel bringt L-Punkte wie nachfolgend:\n\n1. Platz → 0 L-Punkte\n2. Platz → 2 L-Punkte\n3. Platz → 3 L-Punkte\n4. Platz → 4 L-Punkte\n5. Platz → 5 L-Punkte\n\nLigamitglieder, die an einem Spiel nicht teilnehmen, erhalten automatisch einen L-Punkt.' },
    { title: '7. Looster-Belohnungen', body: 'Für 8 gesammelte L-Punkte darf ein Ligamitglied einen Looster öffnen.\n\nEin Looster darf nur geöffnet werden, wenn das Mitglied über ein entsprechendes Guthaben im Preispool in Höhe der Booster-Kosten verfügt (siehe Regelung zum Preispool).\n\nAls Looster dürfen Draft-Booster oder Play-Booster aus einem Base-Set oder Expansion-Set gewählt werden. Sets, die nicht in diesen beiden Kategorien gelistet sind, dürfen nicht als Looster geöffnet werden.\n\nDer Inhalt geöffneter Looster darf vollständig dem Liga-Pool sowie den Liga-Decks hinzugefügt werden.\n\nDas Öffnen von Loostern muss von mind. einem anderen Ligamitglied bezeugt werden!' },
    { title: '8. Ranking', body: 'Die Ligatabelle wird nach dem Player Rating sortiert. Ein höheres Player Rating bedeutet eine bessere Platzierung in der Liga.\n\nDas Player Rating bewertet nicht nur einzelne Siege, sondern die langfristige Gesamtleistung einer Spieler*in. Dafür werden mehrere Faktoren berechnet, auf eine gemeinsame Skala gebracht und gewichtet zusammengeführt.\n\nSeason Rating (40 %): Bewertet die Leistung innerhalb der laufenden Saison und ist damit einer der wichtigsten Faktoren für die aktuelle Tabellenplatzierung.\n\nDurchschnittliche Commander-MMR (40 %): Belohnt einen dauerhaft starken und erfolgreichen Commander-Pool.\n\nLeistung gegen stärkere Commander (5 %): Bewertet, ob ein Commander besser abschneidet, als es anhand seiner Commander-MMR im jeweiligen Pod zu erwarten gewesen wäre.\n\nAktivität (5 %): Berücksichtigt erspielte Punkte und regelmäßige Teilnahme.\n\nWinrate (5 %): Belohnt, wie häufig Spiele gewonnen werden.\n\nClutch-Leistung (5 %): Belohnt besonders starke Siege und übertroffene Erwartungen in anspruchsvollen Pods.\n\nDie Gewichtungen können durch die Ligaverwaltung angepasst werden.\n\nCommander-MMR\nJeder Commander besitzt eine eigene Commander-MMR. Sie beschreibt die aktuelle Spielstärke dieses konkreten Decks und wird nach jedem gültigen Ligaspiel angepasst.\n\nFür die Berechnung wird ein Pod in direkte Vergleiche zwischen allen beteiligten Commandern aufgeteilt:\n\nEin Commander gewinnt den direkten Vergleich gegen jeden Commander, der schlechter platziert ist.\nGegen Commander mit derselben Platzierung endet der direkte Vergleich unentschieden.\nEin Sieg gegen einen höher bewerteten Commander bringt mehr MMR.\nEine Niederlage gegen einen niedriger bewerteten Commander kostet mehr MMR.\nDie Änderungen aus allen direkten Vergleichen werden zu einer MMR-Änderung für den gespielten Commander zusammengefasst.\n\nDie Commander-MMR ist nicht allein entscheidend für den Tabellenplatz. Sie beeinflusst das Player Rating durch die Stärke des gesamten Commander-Pools und durch die Frage, ob ein Commander in schwierigen Pods besser oder schlechter als erwartet abschneidet.\n\nNeue oder selten gespielte Commander werden bei der Bewertung vorsichtiger eingeordnet. Mit zunehmender Spielanzahl wird die Bewertung aussagekräftiger.' },
    { title: '9. Preis-Pool', body: 'Der Preispool wird gemeinschaftlich von den Mitgliedern der Liga gestaltet.\n\nJedes Mitglied steuert Produkte zum Preispool bei. Der Gesamtwert der eingebrachten Produkte bestimmt gleichzeitig den maximalen Wert der Booster, die im Gegenzug geöffnet werden dürfen.\n\nBeispiel:\nBringt Spieler A ein Produkt im Wert von 20 € in den Preispool ein, so darf er – vorausgesetzt, er verfügt über ausreichend L-Punkte – Booster im Gesamtwert von bis zu 20 € öffnen. Sobald dieser Wert erreicht ist, muss der Spieler erneut ein Produkt in den Preispool einbringen, um weitere Booster öffnen zu dürfen.\n\nDie eingebrachten Produkte sollten thematisch im weitesten Sinne mit Magic: The Gathering (MtG) oder zumindest mit Trading Card Games (TCG) verbunden sein, insbesondere wenn es sich um Zubehör handelt. Dabei ist der gesunde Menschenverstand maßgeblich: Wählt idealerweise Produkte, über die ihr euch selbst freuen würdet, wenn ihr sie als Gewinn auswählen dürftet.' },
  ],
}

const editableRules = reactive<LeagueRules>(toRichTextRules(defaultRules))

// Values linked to the league settings (the editor's "Link setting" button) show the current setting.
// Until the settings arrive, linked values keep the value stored with the rules.
const { settings: leagueSettings, loaded: leagueSettingsLoaded, init: initLeagueSettings } = useLeagueSettings()
const ruleVariables = computed(() => leagueSettingsLoaded.value ? listRuleVariables(leagueSettings.value) : [])

function withValues(html: string) {
  return renderRuleVariables(html, ruleVariables.value)
}

type RuleLink = 'sets' | 'lists'
type RulePart = { html: string, link?: RuleLink }

/**
 * Where the first paragraph that passes the test ends, or -1. Inside a list the
 * text cannot be cut in two, so a paragraph there does not count.
 */
function paragraphEnd(html: string, test: (paragraph: string) => boolean) {
  for (const paragraph of html.matchAll(/<p>[\s\S]*?<\/p>/g)) {
    if (!test(paragraph[0])) continue
    const end = paragraph.index + paragraph[0].length
    const before = html.slice(0, end)
    if ((before.match(/<[uo]l>/g)?.length ?? 0) !== (before.match(/<\/[uo]l>/g)?.length ?? 0)) continue
    return end
  }
  return -1
}

const namesSetRule = (paragraph: string) => /Expansion[\s-]Sets?\b/i.test(paragraph)
const namesBanList = (paragraph: string) => /Bannliste/i.test(paragraph)
const namesGameChangers = (paragraph: string) => /Game[\s-]?Changer/i.test(paragraph)

/**
 * Where the lists' link goes, once in the whole rulebook: below the paragraph that
 * names both lists, or else the first that names one of them.
 */
const listsLinkAt = computed(() => {
  const bodies = editableRules.sections.map((section) => withValues(section.body))
  for (const test of [(paragraph: string) => namesBanList(paragraph) && namesGameChangers(paragraph),
    (paragraph: string) => namesBanList(paragraph) || namesGameChangers(paragraph)]) {
    for (const [section, html] of bodies.entries()) {
      const end = paragraphEnd(html, test)
      if (end >= 0) return { section, end }
    }
  }
  return null
})

/**
 * A rule's text in parts, each followed by the link it calls for: the list of sets
 * below the paragraph that names the allowed set categories ("Expansion sets"),
 * the ban list and game changers below the paragraph about them.
 */
function sectionParts(index: number): RulePart[] {
  const html = withValues(editableRules.sections[index]!.body)
  const cuts: { end: number, link: RuleLink }[] = []
  const setsEnd = paragraphEnd(html, namesSetRule)
  if (setsEnd >= 0) cuts.push({ end: setsEnd, link: 'sets' })
  if (listsLinkAt.value?.section === index) cuts.push({ end: listsLinkAt.value.end, link: 'lists' })
  cuts.sort((left, right) => left.end - right.end)
  const parts: RulePart[] = []
  let start = 0
  for (const cut of cuts) {
    parts.push({ html: html.slice(start, cut.end), link: cut.link })
    start = cut.end
  }
  parts.push({ html: html.slice(start) })
  return parts
}

// DOVIN BAAN (unlock 'dovin', server/api/unlocks/dovin.post.ts): a signed-in player scrolled all the
// way down the rules, once they are loaded. Asked once per visit.
let readToTheEnd = false
function checkRulesEnd() {
  if (isUnlockFound('dovin')) return // somebody has it already
  if (readToTheEnd || loading.value || !user.value || window.scrollY <= 0) return
  if (window.innerHeight + window.scrollY < document.documentElement.scrollHeight - 4) return
  readToTheEnd = true
  void $fetch('/api/unlocks/dovin', { method: 'POST' }).catch(() => { readToTheEnd = false })
}
onMounted(() => window.addEventListener('scroll', checkRulesEnd, { passive: true }))
onBeforeUnmount(() => window.removeEventListener('scroll', checkRulesEnd))

onMounted(async () => {
  initLeagueSettings()
  try {
    const response = await $fetch<{ rules: LeagueRules | null }>('/api/rules')
    if (response.rules) Object.assign(editableRules, toRichTextRules(response.rules))
  } catch {
    errorMessage.value = 'The rules could not be loaded. Showing the default rulebook.'
  } finally {
    loading.value = false
  }
})

async function saveRules() {
  saving.value = true
  errorMessage.value = ''
  try {
    const response = await $fetch<{ rules: LeagueRules }>('/api/rules', {
      method: 'PUT',
      body: { rules: editableRules },
    })
    Object.assign(editableRules, toRichTextRules(response.rules))
    dirty.value = false
  } catch (error: any) {
    errorMessage.value = error?.data?.statusMessage ?? 'Could not save the rules.'
  } finally {
    saving.value = false
  }
}

function toRichTextRules(rules: LeagueRules): LeagueRules {
  return {
    ...structuredClone(rules),
    subtitle: toHtml(rules.subtitle),
    sections: rules.sections.map((section) => ({ ...section, body: toHtml(section.body) })),
  }
}

function toHtml(value: string) {
  if (/<[a-z][\s\S]*>/i.test(value)) return value
  return value
    .split(/\n\n+/)
    .filter(Boolean)
    .map((paragraph) => `<p>${escapeHtml(paragraph).replace(/\n/g, '<br>')}</p>`)
    .join('')
}

function escapeHtml(value: string) {
  return value.replace(/[&<>'"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[char] ?? char)
}
</script>

<style lang="scss" scoped>
.rules-page { max-width: 860px; margin: 0 auto; padding: $spacing-8 $spacing-4 $spacing-8; }

.rules-page__head { padding-bottom: $spacing-6; margin-bottom: $spacing-6; border-bottom: 1px solid rgba($color-primary-light, .16); }
.rules-page__eyebrow { color: $color-primary-light; font-size: $font-size-xs; font-weight: $font-weight-semibold; letter-spacing: .14em; text-transform: uppercase; }
.rules-page__title { display: block; width: 100%; margin: $spacing-2 0; color: $color-accent; font: inherit; font-size: clamp(1.4rem, 2.6vw, 1.75rem); font-weight: $font-weight-bold; letter-spacing: .01em; line-height: 1.25; }
.rules-page__subtitle { display: block; width: 100%; max-width: 640px; margin: 0; color: $color-text-muted; font-size: $font-size-base; line-height: 1.6; }

// minmax(0, …): a wide picture in a text must not stretch the column past the page.
.rules-page__sections { display: grid; grid-template-columns: minmax(0, 1fr); gap: $spacing-4; }
.rules-section {
  padding: $spacing-4 $spacing-6;
  border-radius: $border-radius-lg;
  background:
    linear-gradient(180deg, rgba($color-primary, .06), rgba(255, 255, 255, .015)),
    rgba(10, 12, 20, .4);
}
.rules-section__title { display: block; width: 100%; margin: 0 0 $spacing-3; color: $color-accent; font: inherit; font-size: $font-size-lg; font-weight: $font-weight-bold; letter-spacing: .01em; }
.rules-section__body { display: block; width: 100%; margin: 0; color: rgba($color-text, .7); font: inherit; font-size: $font-size-sm; line-height: 1.7; }
.rules-page__links { display: flex; flex-wrap: wrap; gap: 0 $spacing-6; }
.rules-page__sets-link { display: inline-block; margin-top: $spacing-3; font-size: $font-size-sm; font-weight: $font-weight-semibold; }
.rules-section__lists { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: $spacing-3; margin: $spacing-3 0 $spacing-4; }
.rules-section__lists .rules-section__sets { margin: 0; }
.rules-section__sets { display: flex; align-items: center; justify-content: space-between; gap: $spacing-4; margin: $spacing-3 0 $spacing-4; padding: $spacing-3 $spacing-4; border: 1px solid rgba($color-accent, .35); background: rgba($color-accent, .06); color: $color-accent; transition: background $transition-fast, border-color $transition-fast; }
.rules-section__sets:hover, .rules-section__sets:focus-visible { border-color: $color-accent; background: rgba($color-accent, .12); }
.rules-section__sets small { display: block; color: $color-text-muted; font-size: $font-size-xs; }
.rules-page__rich-text :deep(p), .rules-page__rich-text :deep(h3) { margin: 0 0 $spacing-3; }
.rules-page__rich-text :deep(p:last-child), .rules-page__rich-text :deep(h3:last-child) { margin-bottom: 0; }
.rules-page__rich-text :deep(ul), .rules-page__rich-text :deep(ol) { margin: 0 0 $spacing-3; padding-left: 1.4rem; }
.rules-page__rich-text :deep(strong), .rules-page__rich-text :deep(b),
.rules-section__body :deep(strong), .rules-section__body :deep(b),
.rules-page__subtitle :deep(strong), .rules-page__subtitle :deep(b) { color: $color-text; font-weight: $font-weight-semibold; }

.rules-page__rich-text :deep(img) { display: block; max-width: 100%; height: auto; margin: $spacing-2 0; border-radius: $border-radius-sm; }
.rules-page__rich-text :deep(.rule-var) { white-space: nowrap; }

.rules-section:nth-of-type(3n+1) .rules-page__rich-text :deep(h3) { color: $color-primary-light; }
.rules-section:nth-of-type(3n+2) .rules-page__rich-text :deep(h3) { color: $color-secondary; }
.rules-section:nth-of-type(3n+3) .rules-page__rich-text :deep(h3) { color: $color-accent; }

.rules-page__editor { box-sizing: border-box; padding: 2px 4px; margin-left: -4px; border: 1px solid transparent; border-radius: $border-radius-sm; outline: none; background: transparent; resize: vertical; transition: border-color $transition-fast, background $transition-fast; }
.rules-page__editor:hover, .rules-page__editor:focus { border-color: rgba($color-primary-light, .5); background: rgba($color-primary, .09); }
.rules-page__admin-actions { display: flex; align-items: center; justify-content: space-between; gap: $spacing-3; margin-top: $spacing-4; color: $color-text-muted; font-size: $font-size-xs; }
.rules-page__admin-buttons { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: $spacing-2; }
.rules-page__preview { padding: $spacing-2 $spacing-3; border: 1px solid rgba($color-text, .2); border-radius: $border-radius-md; background: transparent; color: $color-text; font: inherit; font-size: $font-size-xs; font-weight: $font-weight-semibold; cursor: pointer; transition: background $transition-fast, border-color $transition-fast; }
.rules-page__preview:hover { background: rgba($color-text, .06); border-color: rgba($color-text, .4); }
.rules-page__save { padding: $spacing-2 $spacing-3; border: 1px solid rgba($color-primary-light, .4); border-radius: $border-radius-md; background: rgba($color-primary, .14); color: $color-text; font: inherit; font-size: $font-size-xs; font-weight: $font-weight-semibold; cursor: pointer; transition: background $transition-fast, border-color $transition-fast; }
.rules-page__save:hover:not(:disabled) { background: rgba($color-primary, .24); border-color: rgba($color-primary-light, .6); }
.rules-page__save:disabled { cursor: default; opacity: .5; }
.rules-page__loading, .rules-page__error { color: $color-text-muted; }
.rules-page__error { color: $color-danger; margin-top: $spacing-3; }

// Page, wrapper and card padding add up on small screens. Keep their sum below
// 10vw so the text itself still gets at least 90% of the viewport.
@media (max-width: $breakpoint-md) {
  .page--rules { padding-right: 2vw; padding-left: 2vw; }
  .rules-page { padding: $spacing-4 0; }
  .rules-section { padding: $spacing-4 2.5vw; }
}
</style>
