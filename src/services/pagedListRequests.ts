type PendingRequest = {
  controller: AbortController
  promise: Promise<unknown>
  subscribers: number
  settled: boolean
}

// Separate pools for domain lists and HTTP reads. Never keep a completed response.
export function createReadPool() {
  const pendingRequests = new Map<string, PendingRequest>()
  return function acquire<T>(key: string, load: (signal: AbortSignal) => Promise<T>, defer = true) {
    let request = pendingRequests.get(key)
    if (request?.controller.signal.aborted) request = undefined
    const reused = !!request
    if (!request) {
      const controller = new AbortController()
      request = {
        controller,
        promise: defer ? Promise.resolve().then(() => {
          if (current.subscribers === 0) controller.abort()
          controller.signal.throwIfAborted()
          return load(controller.signal)
        }) : load(controller.signal),
        subscribers: 0,
        settled: false,
      }
      pendingRequests.set(key, request)
      const current = request
      const finish = () => {
        current.settled = true
        if (pendingRequests.get(key) === current) pendingRequests.delete(key)
      }
      void current.promise.then(finish, finish)
    }

    const current = request
    current.subscribers += 1
    let released = false

    return {
      reused,
      promise: current.promise as Promise<T>,
      release: () => {
        if (released) return
        released = true
        current.subscribers -= 1
        // Effect replay can reclaim the same request before its last subscriber leaves.
        queueMicrotask(() => {
          if (current.subscribers !== 0 || current.settled) return
          if (pendingRequests.get(key) === current) pendingRequests.delete(key)
          current.controller.abort()
        })
      },
    }
  }
}

export const acquirePagedListRequest = createReadPool()
