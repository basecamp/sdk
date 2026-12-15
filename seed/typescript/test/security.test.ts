import { describe, expect, it } from 'vitest'
import { isLocalhost, redactHeaders } from '../src/index.js'

describe('redactHeaders', () => {
  it('redacts every sensitive header, in any case', () => {
    const headers = {
      Authorization: 'Bearer t',
      Cookie: 'a=1',
      'Set-Cookie': 'b=2',
      'X-API-Key': 'k',
      'X-CSRF-Token': 'csrf',
      Accept: 'application/json',
    }
    expect(redactHeaders(headers)).toEqual({
      Authorization: '[REDACTED]',
      Cookie: '[REDACTED]',
      'Set-Cookie': '[REDACTED]',
      'X-API-Key': '[REDACTED]',
      'X-CSRF-Token': '[REDACTED]',
      Accept: 'application/json',
    })
  })
})

describe('isLocalhost', () => {
  it('accepts the hostname URL gives for IPv6 loopback', () => {
    expect(isLocalhost(new URL('http://[::1]:3000').hostname)).toBe(true)
  })

  it('refuses other hosts', () => {
    expect(isLocalhost('example.com')).toBe(false)
  })
})
