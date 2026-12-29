/**
 * What every task in the admin popup needs (components/admin/tasks): loads it when shown,
 * and runs one decision at a time.
 */
export function useAdminTask<T>(fetchTask: () => Promise<T | null | undefined>) {
  /** Null until loaded, and when nothing is left to decide. */
  const item = shallowRef<T | null>(null)
  const loading = ref(true)
  /** The decision being saved, or ''. */
  const busy = ref('')
  const error = ref('')

  async function load() {
    try {
      item.value = (await fetchTask()) ?? null
    } catch (failure: any) {
      error.value = failure?.data?.statusMessage ?? 'This could not be loaded. Please try again.'
    } finally {
      loading.value = false
    }
  }

  /** Saves a decision. False when it failed: the error shows, with the task as it is now. */
  async function run(name: string, request: () => Promise<unknown>) {
    if (busy.value) return false
    busy.value = name
    error.value = ''
    try {
      await request()
      return true
    } catch (failure: any) {
      error.value = failure?.data?.statusMessage ?? 'That did not work. Please try again.'
      // Someone else may have decided it meanwhile.
      await load()
      return false
    } finally {
      busy.value = ''
    }
  }

  onMounted(load)

  return { item, loading, busy, error, load, run }
}
