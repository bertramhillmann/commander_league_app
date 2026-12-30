import type { StakeSeat } from '~/utils/league/stakes'

/** The game at the table you sit at, for the chat's @stakes. Null away from a table or when only watching. */
export interface TablePod {
  /** Your seat name. */
  you: string
  seats: StakeSeat[]
}

/** Set by the table page (pages/play/table/[id].vue) while it is open. */
export const useTablePod = () => useState<TablePod | null>('play:table-pod', () => null)
