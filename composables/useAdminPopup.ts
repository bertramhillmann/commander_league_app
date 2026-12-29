import type { AdminTask } from '~/utils/adminTasks'

/**
 * The admin popup (components/admin/AdminPopup.vue, mounted once by SignedInLayer) shows
 * whichever admin task is open here, from any page.
 */
export function useAdminPopup() {
  const openedTask = useState<AdminTask | null>('admin-popup:task', () => null)
  /** Goes up with every decision made in the popup, so the pages behind it reload their lists. */
  const decisions = useState<number>('admin-popup:decisions', () => 0)

  function openAdminTask(task: AdminTask) {
    openedTask.value = task
  }

  function closeAdminTask() {
    openedTask.value = null
  }

  return { openedTask, decisions, openAdminTask, closeAdminTask }
}
