import { describe, expect, it } from 'vitest'
import { BaseService, createClient, ErrorCode, integerPathParam, pathSegment } from '../src/index.js'

const usage = expect.objectContaining({ code: ErrorCode.Usage })

describe('pathSegment', () => {
  it.each([
    ['abc', 'abc'],
    ['a-b_c.d~e', 'a-b_c.d~e'],
    ['a/b', 'a%2Fb'],
    ['a?b#c', 'a%3Fb%23c'],
    ['50%', '50%25'],
    ['../x', '..%2Fx'],
    ["!'()*", '%21%27%28%29%2A'],
    ['a b', 'a%20b'],
    ['é', '%C3%A9'],
    ['...', '...'],
  ])('encodes %j as %j', (value, expected) => {
    expect(pathSegment(value)).toBe(expected)
  })

  it.each(['', '.', '..', '\uD800'])('refuses %j', value => {
    expect(() => pathSegment(value)).toThrow(usage)
  })
})

describe('integerPathParam', () => {
  it.each<[number | bigint | string, string]>([
    [0, '0'],
    [42, '42'],
    [Number.MAX_SAFE_INTEGER, '9007199254740991'],
    [12345678901234567890n, '12345678901234567890'],
    ['007', '007'],
  ])('renders %s as %s', (value, expected) => {
    expect(integerPathParam(value)).toBe(expected)
  })

  it.each<unknown>([1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1, '', '-1', '+1', '1.0', '1e3', ' 1', '١', '12/3', null, undefined])(
    'refuses %s',
    value => {
      expect(() => integerPathParam(value as string)).toThrow(usage)
    },
  )
})

describe('account id', () => {
  class Probe extends BaseService {
    probe(segments: string) {
      return this.path(segments)
    }
  }
  const request = async () => new Response('{}')

  it('is encoded as one segment in service paths', () => {
    expect(new Probe(request, 'a/b?c').probe('/boards.json')).toBe('/a%2Fb%3Fc/boards.json')
  })

  it.each(['.', '..'])('refuses %j in forAccount', id => {
    const client = createClient({ baseUrl: 'https://api.example.com', accessToken: 't' })
    expect(() => client.forAccount(id)).toThrow(usage)
  })
})
