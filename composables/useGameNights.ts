import type { GameNight } from '~/utils/gameNights'

const byDate = (left: GameNight, right: GameNight) => left.date.localeCompare(right.date) || left.createdAt.localeCompare(right.createdAt)

/** The game nights players proposed (Events page), and what a player can do with them. */
export function useGameNights() {
  const nights = useState<GameNight[]>('game-nights', () => [])

  function put(night: GameNight) {
    nights.value = [...nights.value.filter((entry) => entry.id !== night.id), night].sort(byDate)
  }

  async function refresh() {
    const list = await $fetch<GameNight[]>('/api/game-nights').catch(() => null)
    if (list) nights.value = list
  }

  async function propose(input: { title: string, date: string, from: string }) {
    const night = await $fetch<GameNight>('/api/game-nights', { method: 'POST', body: input })
    put(night)
    return night
  }

  /** Registers the player, or changes the time from which they can come. */
  async function attend(id: string, from: string) {
    put(await $fetch<GameNight>(`/api/game-nights/${id}/attendance`, { method: 'PUT', body: { from } }))
  }

  async function withdraw(id: string) {
    put(await $fetch<GameNight>(`/api/game-nights/${id}/attendance`, { method: 'DELETE' }))
  }

  /** The proposer cancels it, or an admin removes it. */
  async function remove(id: string) {
    await $fetch(`/api/game-nights/${id}`, { method: 'DELETE' })
    nights.value = nights.value.filter((entry) => entry.id !== id)
  }

  return { nights, refresh, propose, attend, withdraw, remove }
}

/** The server's reason for a failed request, else `fallback`. */
export function gameNightError(error: unknown, fallback = 'That did not work. Try again.') {
  return (error as { data?: { statusMessage?: string } })?.data?.statusMessage ?? fallback
}
