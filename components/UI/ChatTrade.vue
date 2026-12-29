<template>
  <!-- A quick trade in the chat (utils/quickTrade): its terms, and what the player can answer. -->
  <section class="chat-trade" :class="`chat-trade--${trade.status}`" aria-label="Quick trade">
    <p class="chat-trade__eyebrow">Quick trade</p>
    <div class="chat-trade__sides">
      <div v-for="side in sides" :key="side.label" class="chat-trade__side">
        <p class="chat-trade__label">{{ side.label }}</p>
        <ul class="chat-trade__items">
          <li v-for="(card, index) in side.cards" :key="index"><GamesGameCommentText :text="`[${card}]`" /></li>
          <li v-if="side.points"><IconsLPointIcon :size="13" />{{ formatLoosterPoints(side.points) }} L-Points</li>
        </ul>
      </div>
    </div>

    <p v-if="error" class="chat-trade__error" role="alert">{{ error }}</p>
    <div v-if="trade.status === 'open'" class="chat-trade__actions">
      <template v-if="own">
        <span class="chat-trade__status">Waiting for {{ otherName }}</span>
        <button type="button" class="chat-trade__button" :disabled="busy" @click="answer('withdraw')">Withdraw</button>
      </template>
      <template v-else>
        <button type="button" class="chat-trade__button" :disabled="busy" @click="answer('decline')">Decline</button>
        <button type="button" class="chat-trade__button chat-trade__button--primary" :disabled="busy" @click="answer('accept')">Confirm trade</button>
      </template>
    </div>
    <div v-else class="chat-trade__actions">
      <span class="chat-trade__status" role="status">{{ statusText }}</span>
      <button v-if="trade.tradeId" type="button" class="chat-trade__button" @click="openTrade(trade.tradeId)">Open trade</button>
    </div>
  </section>
</template>

<script setup lang="ts">
import type { ChatMessage } from '~/utils/chat'
import { formatLoosterPoints } from '~/utils/loosterPoints'

const props = defineProps<{
  message: ChatMessage
  /** The signed-in player offered it. */
  own: boolean
  /** Display name of the other player. */
  otherName: string
}>()

const { answerQuickTrade } = useQuickTrade()
const { openTrade } = useTradeDialog()

const busy = ref(false)
const error = ref('')

const trade = computed(() => props.message.trade!)
// Each player reads it from their own side.
const sides = computed(() => [
  { label: 'You give', ...(props.own ? trade.value.gives : trade.value.gets) },
  { label: 'You get', ...(props.own ? trade.value.gets : trade.value.gives) },
])

const statusText = computed(() => {
  switch (trade.value.status) {
    case 'accepted': return 'Trade completed'
    case 'declined': return props.own ? `${props.otherName} declined` : 'You declined'
    case 'withdrawn': return props.own ? 'You withdrew it' : `${props.otherName} withdrew it`
    default: return 'Expired'
  }
})

async function answer(action: 'accept' | 'decline' | 'withdraw') {
  if (busy.value) return
  busy.value = true
  error.value = ''
  error.value = await answerQuickTrade(props.message, action)
  busy.value = false
}
</script>

<style lang="scss" scoped>
.chat-trade {
  padding: $spacing-2 $spacing-3;
  border: 1px solid rgba($color-accent, 0.45);
  background: linear-gradient(180deg, rgba($color-accent, 0.1), rgba(10, 9, 8, 0.5));
  font-size: $font-size-sm;
  line-height: 1.4;

  &--declined,
  &--withdrawn,
  &--expired {
    border-color: $border-color;
    background: rgba(255, 255, 255, 0.03);

    .chat-trade__sides { opacity: 0.55; }
  }
}

.chat-trade__eyebrow {
  margin-bottom: 6px;
  color: $color-accent;
  @include ui-label(0.62rem);
}

.chat-trade__sides {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: $spacing-3;
}

.chat-trade__side {
  min-width: 0;
}

.chat-trade__label {
  color: $color-text-muted;
  font-size: 0.68rem;
}

.chat-trade__items {
  margin: 0;
  padding: 0;
  list-style: none;
  overflow-wrap: anywhere;
}

.chat-trade__error {
  margin-top: 6px;
  color: #e0605a;
  font-size: $font-size-xs;
}

.chat-trade__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 6px;
  margin-top: $spacing-2;
}

.chat-trade__status {
  flex: 1;
  color: $color-text-muted;
  font-size: $font-size-xs;

  .chat-trade--accepted & { color: $color-accent-light; }
}

.chat-trade__button {
  padding: 5px 10px;
  border: 1px solid $border-color-strong;
  background: none;
  color: $color-text;
  cursor: pointer;
  @include ui-label(0.62rem);

  &:hover:not(:disabled),
  &:focus-visible {
    border-color: $color-accent;
    color: $color-accent-light;
  }

  &:disabled {
    opacity: 0.5;
    cursor: default;
  }

  &--primary {
    border-color: $color-accent;
    background: rgba($color-accent, 0.16);
    color: $color-accent-light;
  }
}
</style>
