import { afterEach, describe, expect, it, vi } from 'vitest'
import { createClient, ErrorCode, errorFromResponse } from '../src/index.js'
import { rejectionOf, stubFetch } from './helpers.js'

afterEach(() => {
  vi.unstubAllGlobals()
})

const BASE = 'https://api.example.com'

/** Settles with `promise`, or with 'timed out' after `ms`, so a client that sleeps fails instead of hanging. */
function within<T>(promise: Promise<T>, ms: number): Promise<T | 'timed out'> {
  let timer: ReturnType<typeof setTimeout>
  const deadline = new Promise<'timed out'>(resolve => { timer = setTimeout(() => resolve('timed out'), ms) })
  return Promise.race([promise, deadline]).finally(() => clearTimeout(timer))
}

function reply(status: number, headers: Record<string, string> = {}) {
  return new Response(status === 200 ? '{}' : null, { status, headers })
}

// Runs before the ceiling tests: a client that sleeps out a long Retry-After
// would otherwise wake during a later test and call that test's stub.
describe('retry gate', () => {
  it('does not resend a POST on 503', async () => {
    const calls = stubFetch(() => reply(503, { 'Retry-After': '0' }))
    const client = createClient({ baseUrl: BASE, accessToken: 't', maxRetries: 3 })

    const err = await rejectionOf(client.request('POST', '/x', { a: 1 }))

    expect(err?.httpStatus).toBe(503)
    expect(calls).toHaveLength(1)
  })

  it('resends a GET on 503', async () => {
    const calls = stubFetch((_, i) => (i === 0 ? reply(503, { 'Retry-After': '0' }) : reply(200)))
    const client = createClient({ baseUrl: BASE, accessToken: 't', maxRetries: 3 })

    const response = await client.request('GET', '/x')

    expect(response.status).toBe(200)
    expect(calls).toHaveLength(2)
  })
})

describe('Retry-After ceiling', () => {
  it('returns a 429 with Retry-After 86400 at once, without resending', async () => {
    const calls = stubFetch(() => reply(429, { 'Retry-After': '86400' }))
    const client = createClient({ baseUrl: BASE, accessToken: 't' })

    const err = await within(rejectionOf(client.request('GET', '/x')), 1500)

    expect(err).not.toBe('timed out')
    expect(err?.code).toBe(ErrorCode.RateLimit)
    expect(err?.retryAfter).toBe(86400)
    expect(calls).toHaveLength(1)
  })

  it('returns a value over the default 60 s ceiling at once', async () => {
    const calls = stubFetch(() => reply(503, { 'Retry-After': '61' }))
    const client = createClient({ baseUrl: BASE, accessToken: 't' })

    const err = await within(rejectionOf(client.request('GET', '/x')), 1500)

    expect(err?.httpStatus).toBe(503)
    expect(err?.retryAfter).toBe(61)
    expect(calls).toHaveLength(1)
  })

  it('returns a value over a configured ceiling at once', async () => {
    const calls = stubFetch(() => reply(503, { 'Retry-After': '3' }))
    const client = createClient({ baseUrl: BASE, accessToken: 't', maxRetryAfter: 2000 })

    const err = await within(rejectionOf(client.request('GET', '/x')), 1500)

    expect(err?.retryAfter).toBe(3)
    expect(calls).toHaveLength(1)
  })

  it('waits out a value within the configured ceiling, then retries', async () => {
    const calls = stubFetch((_, i) => (i === 0 ? reply(503, { 'Retry-After': '1' }) : reply(200)))
    const client = createClient({ baseUrl: BASE, accessToken: 't', maxRetryAfter: 2000 })
    const started = Date.now()

    const response = await client.request('GET', '/x')

    expect(response.status).toBe(200)
    expect(calls).toHaveLength(2)
    expect(Date.now() - started).toBeGreaterThanOrEqual(900)
  })
})

describe('Retry-After parsing', () => {
  const retryAfterOf = async (value: string) =>
    (await errorFromResponse(reply(429, { 'Retry-After': value }))).retryAfter

  it.each([
    ['120', 120],
    ['0', 0],
    ['1.5', undefined],
    ['-1', undefined],
    ['+5', undefined],
    ['5s', undefined],
    ['soon', undefined],
    ['', undefined],
  ])('reads %j as %j', async (value, expected) => {
    expect(await retryAfterOf(value)).toBe(expected)
  })

  it('reads an HTTP-date as seconds from now, rounded up', async () => {
    const seconds = await retryAfterOf(new Date(Date.now() + 90_000).toUTCString())
    expect(seconds).toBeGreaterThanOrEqual(89)
    expect(seconds).toBeLessThanOrEqual(90)
  })

  it.each([301, 400, 401, 403, 404, 422, 500, 503])('carries Retry-After on a %i error', async status => {
    expect((await errorFromResponse(reply(status, { 'Retry-After': '7' }))).retryAfter).toBe(7)
  })

  it('reads a past HTTP-date as 0', async () => {
    expect(await retryAfterOf('Mon, 01 Jan 2001 00:00:00 GMT')).toBe(0)
  })
})
