export function providerLogoFile(name: string) {
  const slug = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '')
  const logoFiles: Record<string, string> = {
    amazon: 'amazon.svg',
    carrefour: 'carrefour.svg',
    primor: 'primor.svg',
    druni: 'druni.svg',
    elcorteingles: 'el-corte-ingles.svg',
  }
  return logoFiles[slug]
}

export function providerLogoClass(name: string) {
  const slug = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '')
  return slug === 'primor' ? 'h-4 w-auto max-w-12 object-contain' : 'h-5 w-7 object-contain'
}
