import { describe, expect, it } from 'vitest'
import { hasSuccessfulIdentifier } from './identifierLookupPresentation'

describe('identifier lookup presentation', () => {
  it('does not offer a new search before results exist', () => {
    expect(hasSuccessfulIdentifier([])).toBe(false)
  })

  it('does not offer a new search when all lookups failed', () => {
    expect(hasSuccessfulIdentifier([
      { identifiers: [] },
      { identifiers: [] },
    ])).toBe(false)
  })

  it('offers a new search when at least one lookup returned identifiers', () => {
    expect(hasSuccessfulIdentifier([
      { identifiers: [] },
      { identifiers: [{ sku: 'A-123' }] },
    ])).toBe(true)
  })
})
