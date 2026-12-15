import { describe, expect, it } from 'vitest'
import { computeWebhookSignature, verifyWebhookSignature } from '../src/webhooks.js'

// printf %s '{"event":"card_published","id":42}' | openssl dgst -sha256 -hmac 'whsec_test_secret'
const PAYLOAD = '{"event":"card_published","id":42}'
const SECRET = 'whsec_test_secret'
const SIGNATURE = 'fdea0b4055af6b7a2ce56156c975a4313c8a8e4f0aafd455a94974816d4156ec'

describe('webhook signatures', () => {
  it('computes the known vector', () => {
    expect(computeWebhookSignature(PAYLOAD, SECRET)).toBe(SIGNATURE)
    expect(computeWebhookSignature(new TextEncoder().encode(PAYLOAD), SECRET)).toBe(SIGNATURE)
  })

  it('verifies the known vector', () => {
    expect(verifyWebhookSignature(PAYLOAD, SIGNATURE, SECRET)).toBe(true)
  })

  it('rejects a mismatch', () => {
    expect(verifyWebhookSignature(PAYLOAD + ' ', SIGNATURE, SECRET)).toBe(false)
    expect(verifyWebhookSignature(PAYLOAD, SIGNATURE.replace(/^f/, '0'), SECRET)).toBe(false)
    expect(verifyWebhookSignature(PAYLOAD, SIGNATURE + '00', SECRET)).toBe(false)
    expect(verifyWebhookSignature(PAYLOAD, SIGNATURE + 'zz', SECRET)).toBe(false)
    expect(verifyWebhookSignature(PAYLOAD, SIGNATURE.slice(0, -2), SECRET)).toBe(false)
  })

  it('rejects an empty secret', () => {
    expect(verifyWebhookSignature(PAYLOAD, computeWebhookSignature(PAYLOAD, ''), '')).toBe(false)
  })

  it('rejects an empty signature', () => {
    expect(verifyWebhookSignature(PAYLOAD, '', SECRET)).toBe(false)
  })
})
