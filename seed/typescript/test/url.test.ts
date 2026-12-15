import { afterEach, describe, expect, it, vi } from 'vitest'
import { createClient, ErrorCode } from '../src/index.js'
import { rejectionOf, spyAuth, stubFetch } from './helpers.js'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('request URL chokepoint', () => {
  for (const path of ['@evil.example/x', '//evil.example/x', 'x', '']) {
    it(`refuses ${JSON.stringify(path)} before auth and fetch`, async () => {
      const calls = stubFetch(() => new Response('{}'))
      const { auth, authenticate } = spyAuth()
      const client = createClient({ baseUrl: 'https://api.example.com', auth, maxRetries: 0 })

      const err = await rejectionOf(client.request('GET', path))

      expect(err?.code).toBe(ErrorCode.Usage)
      expect(calls).toHaveLength(0)
      expect(authenticate).not.toHaveBeenCalled()
    })
  }

  it('sends an on-origin path to the base URL', async () => {
    const calls = stubFetch(() => new Response('{}'))
    const client = createClient({ baseUrl: 'https://api.example.com/', accessToken: 't', maxRetries: 0 })

    await client.request('GET', '/1/boards.json')

    expect(calls.map(c => c.url)).toEqual(['https://api.example.com/1/boards.json'])
  })

  it("sets redirect: 'manual' and a default timeout signal on fetch", async () => {
    const calls = stubFetch(() => new Response('{}'))
    const client = createClient({ baseUrl: 'https://api.example.com', accessToken: 't', maxRetries: 0 })

    await client.request('GET', '/x')

    expect(calls[0].init.redirect).toBe('manual')
    expect(calls[0].init.signal).toBeInstanceOf(AbortSignal)
  })
})

describe('base URL', () => {
  for (const baseUrl of [
    'https://user@api.example.com',
    'https://user:pass@api.example.com',
    'https://@api.example.com',
    'https://:@api.example.com',
    'https://api.example.com?a=b',
    'https://api.example.com?',
    'https://api.example.com#frag',
    'https://api.example.com/#',
  ]) {
    it(`refuses ${JSON.stringify(baseUrl)}, which has userinfo, a query or a fragment`, () => {
      expect(() => createClient({ baseUrl, accessToken: 't' })).toThrow(
        expect.objectContaining({ code: ErrorCode.Usage }),
      )
    })
  }

  it('allows http to the IPv6 loopback', () => {
    expect(() => createClient({ baseUrl: 'http://[::1]:3000', accessToken: 't' })).not.toThrow()
  })

  it('refuses http to any other host', () => {
    expect(() => createClient({ baseUrl: 'http://api.example.com', accessToken: 't' })).toThrow(
      expect.objectContaining({ code: ErrorCode.Usage }),
    )
  })
})
