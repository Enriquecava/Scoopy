import { describe, expect, it } from 'vitest'
import { providerLogoClass, providerLogoFile } from './providerLogo'

describe('provider logo assets', () => {
  it.each([
    ['Amazon', 'amazon.svg'],
    ['Carrefour', 'carrefour.svg'],
    ['Primor', 'primor.svg'],
    ['Druni', 'druni.svg'],
    ['El Corte Inglés', 'el-corte-ingles.svg'],
  ])('maps %s to its local logo asset', (name, expectedFile) => {
    expect(providerLogoFile(name)).toBe(expectedFile)
  })

  it('returns no logo for an unknown provider and uses the compact Primor sizing', () => {
    expect(providerLogoFile('Unknown Shop')).toBeUndefined()
    expect(providerLogoClass('Primor')).toContain('max-w-12')
    expect(providerLogoClass('Amazon')).toContain('w-7')
  })
})
