import { afterEach, describe, expect, it, vi } from 'vitest'
import { createClient, ErrorCode, errorFromResponse, parseRetryAfter } from '../src/index.js'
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

  it('returns a value past the longest timer delay at once, whatever the configured ceiling', async () => {
    // setTimeout would fire a 30-day delay after 1 ms and resend at once.
    const calls = stubFetch(() => reply(503, { 'Retry-After': '2592000' }))
    const client = createClient({ baseUrl: BASE, accessToken: 't', maxRetryAfter: Infinity })

    const err = await within(rejectionOf(client.request('GET', '/x')), 1500)

    expect(err).not.toBe('timed out')
    expect(err?.retryAfter).toBe(2592000)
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

  it('saturates a digit string too long for a number at a finite maximum', async () => {
    const seconds = await retryAfterOf('9'.repeat(400))
    expect(seconds).toBe(Number.MAX_SAFE_INTEGER)
    expect(JSON.stringify({ seconds })).toBe(`{"seconds":${Number.MAX_SAFE_INTEGER}}`)
    expect(parseRetryAfter('99999999999999999999')).toBe(Number.MAX_SAFE_INTEGER)
  })

  // RFC 9110 §5.6.7's example instant, Sun, 06 Nov 1994 08:49:37 GMT, 2.25 s on.
  const NOW = Date.UTC(1994, 10, 6, 8, 49, 34, 750)

  it.each([
    ['Sun, 06 Nov 1994 08:49:37 GMT', 3],
    ['Sunday, 06-Nov-94 08:49:37 GMT', 3],
    ['Sun Nov  6 08:49:37 1994', 3],
    ['Sun Nov 06 08:49:37 1994', 3],
    ['Sun, 06 Nov 1994 08:49:35 GMT', 1],
    ['Sun, 06 Nov 1994 08:49:34 GMT', 0],
    ['Sun, 06 Nov 1994 08:49:59 GMT', 25],
    // A leap second names the moment it ends.
    ['Sun, 06 Nov 1994 08:49:60 GMT', 26],
    ['Thu, 29 Feb 1996 00:00:00 GMT', 41_440_226],
  ])('reads the HTTP-date %j as %j seconds', (value, expected) => {
    expect(parseRetryAfter(value, NOW)).toBe(expected)
  })

  it.each([
    'sun, 06 Nov 1994 08:49:37 GMT',
    'Sun, 06 nov 1994 08:49:37 GMT',
    'Sun, 06 Nov 1994 08:49:37 gmt',
    'Sun, 06 Nov 1994 08:49:37 UTC',
    'Sun, 06 Nov 1994 08:49:37 +0000',
    'Sun, 06 Nov 1994 08:49:37 Z',
    'Sun, 06 Nov 1994 08:49:37',
    'Sun,  06 Nov 1994 08:49:37 GMT',
    ' Sun, 06 Nov 1994 08:49:37 GMT',
    'Sun, 06 Nov 1994 08:49:37 GMT ',
    'Sun, 6 Nov 1994 08:49:37 GMT',
    'Sun, 06 Nov 94 08:49:37 GMT',
    '06 Nov 1994 08:49:37 GMT',
    'Sun, 31 Feb 1994 08:49:37 GMT',
    'Sun, 29 Feb 1995 08:49:37 GMT',
    'Sun, 00 Nov 1994 08:49:37 GMT',
    'Sun, 06 Nov 1994 24:00:00 GMT',
    'Sun, 06 Nov 1994 08:60:00 GMT',
    'Sun, 06 Nov 1994 08:49:61 GMT',
    'Sun, 06 Nov 1994 8:49:37 GMT',
    'Sunday, 06-Nov-1994 08:49:37 GMT',
    'Sun, 06-Nov-94 08:49:37 GMT',
    'Sunday, 6-Nov-94 08:49:37 GMT',
    'Sun Nov 6 08:49:37 1994',
    'Sun Nov  6 08:49:37 1994 GMT',
    'Sun Nov  6 08:49:37 94',
    '1994-11-06T08:49:37Z',
    '1994-11-06',
    'Sun Nov 06 1994 08:49:37 GMT+0000 (Coordinated Universal Time)',
    'November 6, 1994',
  ])('refuses %j, which is not an HTTP-date', value => {
    expect(parseRetryAfter(value, NOW)).toBeUndefined()
  })

  it('reads an RFC 850 two-digit year as no more than 50 years ahead', () => {
    const now = Date.UTC(2026, 0, 1)
    // 2076 is 50 years on, so it stands; 2077 would be 51, so 77 is 1977.
    expect(parseRetryAfter('Wednesday, 01-Jan-76 00:00:00 GMT', now)).toBe((Date.UTC(2076, 0, 1) - now) / 1000)
    expect(parseRetryAfter('Saturday, 01-Jan-77 00:00:00 GMT', now)).toBe(0)
    expect(parseRetryAfter('Saturday, 01-Jan-28 00:00:00 GMT', now)).toBe((Date.UTC(2028, 0, 1) - now) / 1000)
    expect(parseRetryAfter('Tuesday, 01-Jan-69 00:00:00 GMT', now)).toBe((Date.UTC(2069, 0, 1) - now) / 1000)
  })
})
