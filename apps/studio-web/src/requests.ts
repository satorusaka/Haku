import { useEffect, useReducer, useState } from 'react'
import { RequestError } from '@haku/browser'

export function signedOut(error: unknown) {
  return error instanceof RequestError && error.status === 401
}

export function requestMessage(error: unknown, fallback: string) {
  if (!(error instanceof RequestError)) return fallback
  const messages: Record<number, string> = {
    403: 'Your account can’t perform this action. Ask the Owner for help.',
    404: 'This item may have been removed or moved out of your Spaces. Refresh and try again.',
    409: 'Haku’s data changed. Refresh and try again.',
    426: 'This Haku server and Studio use different API versions. Reload Studio to try again.',
    429: 'Too many requests. Wait a moment, then try again.',
  }
  const message = messages[error.status] ?? fallback
  return error.problem.requestId ? `${message} Request ID: ${error.problem.requestId}` : message
}

type LoadState<T> = { pending: boolean; data?: T; error?: unknown }

export function useRead<T>(load: (signal: AbortSignal) => Promise<T>, expireSession: () => void, merge?: (previous: T, next: T) => T) {
  const [state, setState] = useState<LoadState<T>>({ pending: true })
  const [version, refresh] = useReducer((value: number) => value + 1, 0)
  useEffect(() => {
    const controller = new AbortController()
    setState(previous => ({ pending: true, data: previous.data }))
    void load(controller.signal).then(
      next => {
        if (!controller.signal.aborted) setState(previous => ({ pending: false, data: previous.data && merge ? merge(previous.data, next) : next }))
      },
      (error: unknown) => {
        if (controller.signal.aborted) return
        if (signedOut(error)) expireSession()
        else setState(previous => ({ pending: false, data: previous.data, error }))
      },
    )
    return () => controller.abort()
  }, [load, expireSession, merge, version])
  return { ...state, refresh }
}
