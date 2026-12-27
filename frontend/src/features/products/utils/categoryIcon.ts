import type { LucideIcon } from 'lucide-react'
import { Apple, Baby, Droplets, Heart, Home, PackageOpen, Sparkles } from 'lucide-react'

export function categoryIcon(name: string): LucideIcon {
  const normalizedName = name.toLocaleLowerCase()

  if (/beb[eé]|niñ|infant|baby/.test(normalizedName)) return Baby
  if (/hogar|limpie|casa|home/.test(normalizedName)) return Home
  if (/aliment|food|despensa|fruta|bebida/.test(normalizedName)) return Apple
  if (/salud|farm|bienestar|health/.test(normalizedName)) return Heart
  if (/piel|higiene|cabello|personal|belleza|derm/.test(normalizedName)) return Droplets
  if (/natural|plant|jard[ií]n|eco/.test(normalizedName)) return Sparkles

  return PackageOpen
}
