import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createClient, ErrorCode } from '../src/index.js'
import { rejectionOf } from './helpers.js'

let origin: Server
let target: Server
let targetHits: number

function listen(server: Server): Promise<number> {
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve((server.address() as AddressInfo).port)))
}

function close(server: Server): Promise<void> {
  server.closeAllConnections()
  return new Promise(resolve => server.close(() => resolve()))
}

async function start(status: number) {
  targetHits = 0
  target = createServer((req, res) => {
    targetHits++
    req.resume()
    res.writeHead(200, { 'Content-Type': 'application/json' }).end('{}')
  })
  const targetPort = await listen(target)
  origin = createServer((req, res) => {
    req.resume()
    res.writeHead(status, { Location: `http://127.0.0.1:${targetPort}/landed`, 'X-Request-Id': 'req-redirect' }).end()
  })
  const originPort = await listen(origin)
  return createClient({ baseUrl: `http://127.0.0.1:${originPort}`, accessToken: 'secret', maxRetries: 0 })
}

beforeEach(() => {
  targetHits = 0
})

afterEach(async () => {
  await Promise.all([origin, target].filter(Boolean).map(close))
})

describe('redirects', () => {
  it('does not follow a 302 on GET', async () => {
    const client = await start(302)

    const err = await rejectionOf(client.request('GET', '/x'))

    expect(err?.code).toBe(ErrorCode.API)
    expect(err?.httpStatus).toBe(302)
    expect(err?.requestId).toBe('req-redirect')
    expect(targetHits).toBe(0)
  })

  it('does not follow a 307 on POST', async () => {
    const client = await start(307)

    const err = await rejectionOf(client.request('POST', '/x', { name: 'card' }))

    expect(err?.code).toBe(ErrorCode.API)
    expect(err?.httpStatus).toBe(307)
    expect(targetHits).toBe(0)
  })
})
