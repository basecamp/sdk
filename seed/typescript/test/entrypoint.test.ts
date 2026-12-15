import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import * as root from '../src/index.js'

const SRC = join(dirname(fileURLToPath(import.meta.url)), '..', 'src')

/** Every module specifier the root entrypoint reaches, following relative imports and re-exports. */
function reachableSpecifiers(): Set<string> {
  const seen = new Set<string>()
  const specifiers = new Set<string>()
  const pending = [join(SRC, 'index.ts')]
  while (pending.length > 0) {
    const file = pending.pop()!
    if (seen.has(file)) continue
    seen.add(file)
    const source = readFileSync(file, 'utf8')
    for (const m of source.matchAll(/(?:import|export)\b[^'";]*?\bfrom\s*['"]([^'"]+)['"]|import\s*\(\s*['"]([^'"]+)['"]|import\s+['"]([^'"]+)['"]/g)) {
      const specifier = m[1] ?? m[2] ?? m[3]
      specifiers.add(specifier)
      if (specifier.startsWith('.')) pending.push(resolve(dirname(file), specifier.replace(/\.js$/, '.ts')))
    }
  }
  return specifiers
}

describe('root entrypoint', () => {
  it('loads no Node built-in, so it runs in a browser', () => {
    const specifiers = [...reachableSpecifiers()]
    expect(specifiers.length).toBeGreaterThan(1)
    expect(specifiers.filter(s => s.startsWith('node:') || s === 'crypto' || s === 'buffer')).toEqual([])
  })

  it('leaves webhook verification to the webhooks entrypoint', () => {
    expect(Object.keys(root)).not.toContain('verifyWebhookSignature')
    expect(Object.keys(root)).not.toContain('computeWebhookSignature')
  })
})
