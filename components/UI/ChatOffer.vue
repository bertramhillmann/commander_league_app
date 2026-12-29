<template>
  <!-- A deck to look at once (@deck), or a reminder of trades (@remind), in the chat. -->
  <section class="chat-offer" :aria-label="message.deck ? 'Shared deck' : 'Trade reminder'">
    <template v-if="message.deck">
      <p class="chat-offer__eyebrow">{{ own ? 'You share a deck' : 'Shared deck' }}</p>
      <p class="chat-offer__name">{{ message.deck.label }}</p>
      <div class="chat-offer__foot">
        <span class="chat-offer__note" role="status">{{ deckStatus }}</span>
        <button v-if="!own && !message.deck.opened" type="button" class="chat-offer__button" :disabled="busy" @click="look">Look at it once</button>
      </div>
      <p v-if="error" class="chat-offer__error" role="alert">{{ error }}</p>
    </template>

    <template v-else>
      <p class="chat-offer__eyebrow">{{ own ? `You reminded ${otherName}` : `${otherName} reminds you` }}</p>
      <ul class="chat-offer__list">
        <li v-for="reminder in message.reminders" :key="reminder.tradeId">
          <button type="button" class="chat-offer__trade" @click="openTrade(reminder.tradeId)">{{ reminder.text }}</button>
        </li>
      </ul>
    </template>
  </section>
</template>

<script setup lang="ts">
import type { ChatMessage } from '~/utils/chat'

const props = defineProps<{
  message: ChatMessage
  /** The signed-in player sent it. */
  own: boolean
  /** Display name of the other player. */
  otherName: string
}>()

const { openTrade } = useTradeDialog()
const { openSharedDeck } = useSharedDeck()

const busy = ref(false)
const error = ref('')

const deckStatus = computed(() => {
  if (props.message.deck?.opened) return props.own ? `${props.otherName} looked at it` : 'You looked at it'
  return props.own ? `${props.otherName} can look at it once` : 'Gone once you close it'
})

async function look() {
  if (busy.value) return
  busy.value = true
  error.value = ''
  error.value = await openSharedDeck(props.message.id)
  busy.value = false
}
</script>

<style lang="scss" scoped>
.chat-offer {
  padding: $spacing-2 $spacing-3;
  border: 1px solid rgba($color-accent, 0.45);
  background: linear-gradient(180deg, rgba($color-accent, 0.1), rgba(10, 9, 8, 0.5));
  font-size: $font-size-sm;
  line-height: 1.4;
}

.chat-offer__eyebrow {
  margin-bottom: 4px;
  color: $color-accent;
  @include ui-label(0.62rem);
}

.chat-offer__name {
  color: $color-text;
  overflow-wrap: anywhere;
}

.chat-offer__foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-top: $spacing-2;
}

.chat-offer__note {
  flex: 1;
  color: $color-text-muted;
  font-size: $font-size-xs;
}

.chat-offer__button {
  padding: 5px 10px;
  border: 1px solid $color-accent;
  background: rgba($color-accent, 0.16);
  color: $color-accent-light;
  cursor: pointer;
  @include ui-label(0.62rem);

  &:disabled {
    opacity: 0.5;
    cursor: default;
  }
}

.chat-offer__error {
  margin-top: 6px;
  color: #e0605a;
  font-size: $font-size-xs;
}

.chat-offer__list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.chat-offer__trade {
  width: 100%;
  padding: 3px 0;
  border: 0;
  background: none;
  color: $color-text;
  font: inherit;
  text-align: left;
  overflow-wrap: anywhere;
  cursor: pointer;

  &:hover,
  &:focus-visible {
    color: $color-accent-light;
  }
}
</style>
