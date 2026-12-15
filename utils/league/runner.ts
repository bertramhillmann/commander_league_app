import {
  computeLeagueState,
  type LeagueComputationInput,
  type LeagueComputationResult,
} from '~/utils/league/engine'
import { buildLeagueProjection, type LeagueProjection, type LeagueProjectionInput } from '~/utils/league/projection'
import type {
  LeagueWorkerComputeRequest,
  LeagueWorkerProjectRequest,
  LeagueWorkerRequest,
  LeagueWorkerResponse,
} from '~/workers/league.worker'

type ProgressCallback = (current: number, total: number) => void

let worker: Worker | null = null
let workerUnavailable = false
let nextRequestId = 1

/** The computation itself failed (bad data), as opposed to the worker infrastructure. */
class LeagueComputationError extends Error {}

function getWorker() {
  if (workerUnavailable) return null
  if (worker) return worker

  try {
    worker = new Worker(new URL('../../workers/league.worker.ts', import.meta.url), { type: 'module' })
    return worker
  } catch {
    workerUnavailable = true
    return null
  }
}

/**
 * Computes the league state off the main thread so slow machines keep a responsive
 * UI. Falls back to the main thread (yielding between games) when module workers
 * are unavailable or fail.
 */
export async function runLeagueComputation(
  input: LeagueComputationInput,
  options: { onProgress?: ProgressCallback; cacheVersion?: string | null } = {},
): Promise<LeagueComputationResult> {
  const activeWorker = import.meta.client ? getWorker() : null

  if (activeWorker) {
    try {
      return await runInWorker(activeWorker, input, options.cacheVersion ?? null, options.onProgress)
    } catch (error) {
      if (error instanceof LeagueComputationError) throw error
      console.warn('[league] Worker computation failed, computing on the main thread instead.', error)
      worker?.terminate()
      worker = null
      workerUnavailable = true
    }
  }

  return computeLeagueState(input, { onProgress: options.onProgress, yieldEvery: 5 })
}

/**
 * Projects the league to its end (see `projection.ts`) from the state that was computed
 * last. The worker still holds that state; `input` is only used without a worker.
 */
export async function runLeagueProjection(input: LeagueProjectionInput): Promise<LeagueProjection | null> {
  if (worker && !workerUnavailable) {
    try {
      return await requestFromWorker(worker, { type: 'project' }, (message) =>
        message.type === 'projection' ? { value: message.projection } : null)
    } catch (error) {
      console.warn('[league] Worker projection failed, projecting on the main thread instead.', error)
    }
  }

  return buildLeagueProjection(input, { yieldEvery: 5 })
}

function runInWorker(
  activeWorker: Worker,
  input: LeagueComputationInput,
  cacheVersion: string | null,
  onProgress?: ProgressCallback,
) {
  return requestFromWorker(activeWorker, { type: 'compute', input, cacheVersion }, (message) => {
    if (message.type === 'progress') onProgress?.(message.current, message.total)
    return message.type === 'result' ? { value: message.result } : null
  })
}

/** Sends one request and resolves with the first answer `read` accepts. */
function requestFromWorker<T>(
  activeWorker: Worker,
  request: Omit<LeagueWorkerComputeRequest, 'id'> | Omit<LeagueWorkerProjectRequest, 'id'>,
  read: (message: LeagueWorkerResponse) => { value: T } | null,
) {
  const id = nextRequestId++

  return new Promise<T>((resolve, reject) => {
    const cleanup = () => {
      activeWorker.removeEventListener('message', onMessage)
      activeWorker.removeEventListener('error', onError)
    }
    const onMessage = (event: MessageEvent<LeagueWorkerResponse>) => {
      const message = event.data
      if (message.id !== id) return

      if (message.type === 'error') {
        cleanup()
        reject(new LeagueComputationError(message.message))
        return
      }
      const answer = read(message)
      if (!answer) return
      cleanup()
      resolve(answer.value)
    }
    const onError = (event: ErrorEvent) => {
      cleanup()
      reject(event.error ?? new Error(event.message || 'League worker failed'))
    }

    activeWorker.addEventListener('message', onMessage)
    activeWorker.addEventListener('error', onError)
    activeWorker.postMessage({ ...request, id } as LeagueWorkerRequest)
  })
}
