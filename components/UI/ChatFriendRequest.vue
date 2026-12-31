<template>
  <!-- Tom's friend request (utils/tom) in his chat. Accepting it unlocks his icon. -->
  <section class="chat-friend" aria-label="Friend request">
    <div class="chat-friend__who">
      <PlayersPlayerPortrait :name="TOM.name" :size="44" alt="" />
      <div>
        <p class="chat-friend__eyebrow">Friend request</p>
        <p class="chat-friend__name">{{ TOM.name }} wants to be your friend</p>
        <p class="chat-friend__network">{{ TOM.name }} is in your extended network</p>
      </div>
    </div>
    <div class="chat-friend__foot">
      <span class="chat-friend__note" role="status">{{ statusText }}</span>
      <template v-if="request.status === 'open'">
        <button type="button" class="chat-friend__button" :disabled="busy" @click="answer(false)">Decline</button>
        <button type="button" class="chat-friend__button chat-friend__button--primary" :disabled="busy" @click="answer(true)">{{ busy ? 'Adding…' : 'Accept' }}</button>
      </template>
    </div>
    <p v-if="error" class="chat-friend__error" role="alert">{{ error }}</p>
  </section>
</template>

<script setup lang="ts">
import { TOM } from '~/utils/tom'
import type { StoredChatMessage } from '~/composables/useChat'

const props = defineProps<{ message: StoredChatMessage }>()

const request = computed(() => props.message.friend ?? { status: 'open' as const })
const busy = ref(false)
const error = ref('')

const STATUS_TEXT = { open: '', accepted: 'You are friends now', declined: 'Declined', gone: 'Tom has moved on' } as const
const statusText = computed(() => STATUS_TEXT[request.value.status])

async function answer(accept: boolean) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  error.value = await answerFriendRequest(props.message.id, accept)
  busy.value = false
}
</script>

<style lang="scss" scoped>
// Like the chat's other cards (UIChatOffer).
.chat-friend {
  padding: $spacing-2 $spacing-3;
  border: 1px solid rgba($color-accent, 0.45);
  background: linear-gradient(180deg, rgba($color-accent, 0.1), rgba(10, 9, 8, 0.5));
  font-size: $font-size-sm;
  line-height: 1.4;
}

.chat-friend__who {
  display: flex;
  align-items: center;
  gap: $spacing-3;
}

.chat-friend__eyebrow {
  margin-bottom: 2px;
  color: $color-accent;
  @include ui-label(0.62rem);
}

.chat-friend__name {
  color: $color-text;
  overflow-wrap: anywhere;
}

.chat-friend__network {
  color: $color-text-muted;
  font-size: $font-size-xs;
}

.chat-friend__foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-top: $spacing-2;
}

.chat-friend__note {
  flex: 1;
  color: $color-text-muted;
  font-size: $font-size-xs;
}

.chat-friend__button {
  padding: 5px 10px;
  border: 1px solid rgba($color-accent, 0.45);
  background: none;
  color: $color-text-muted;
  cursor: pointer;
  @include ui-label(0.62rem);

  &--primary {
    border-color: $color-accent;
    background: rgba($color-accent, 0.16);
    color: $color-accent-light;
  }

  &:disabled {
    opacity: 0.5;
    cursor: default;
  }
}

.chat-friend__error {
  margin-top: 6px;
  color: #e0605a;
  font-size: $font-size-xs;
}
</style>
