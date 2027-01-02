/**
 * RIDDLES IN THE DARK (unlock 'riddles', utils/unlocks): each time a rules page (pages/rules/…)
 * opens, signed in, 1 in `RIDDLE_CHANCE` asks the server to send the riddle as a missive
 * (server/utils/riddles: at most one a day, only while the icon is free). It is answered in the
 * missive itself (components/UI/Notifications).
 */
const RIDDLE_CHANCE = 1 / 10

export function useRiddle() {
  onMounted(() => {
    if (!useAuth().user.value || isUnlockFound('riddles') || Math.random() >= RIDDLE_CHANCE) return
    void $fetch('/api/unlocks/riddles', { method: 'POST', body: { step: 'ask' } }).catch(() => {})
  })
}
