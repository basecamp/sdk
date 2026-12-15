import { vi } from 'vitest'
import type { AuthStrategy } from '../src/index.js'

export type FetchCall = { url: string; init: RequestInit }

/** Replaces global fetch with a stub that answers from `respond` and records each call. */
export function stubFetch(respond: (call: FetchCall, index: number) => Response) {
  const calls: FetchCall[] = []
  vi.stubGlobal('fetch', vi.fn(async (url: string | URL, init: RequestInit = {}) => {
    const call = { url: String(url), init }
    calls.push(call)
    return respond(call, calls.length - 1)
  }))
  return calls
}

/** An auth strategy that records whether it was asked for the credential. */
export function spyAuth() {
  const authenticate = vi.fn(async (headers: Record<string, string>) => {
    headers['Authorization'] = 'Bearer test-token'
  })
  const auth: AuthStrategy = { authenticate }
  return { auth, authenticate }
}

/** Resolves to the rejection of `promise`, or undefined if it fulfils. */
export function rejectionOf(promise: Promise<unknown>): Promise<any> {
  return promise.then(() => undefined, err => err)
}
