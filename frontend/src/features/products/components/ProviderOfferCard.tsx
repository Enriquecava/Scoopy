import type { ReactNode } from 'react'
import { Crown, PackageOpen } from 'lucide-react'
import { useTranslation } from '../../../shared/i18n'
import { providerLogoClass, providerLogoFile } from '../utils/providerLogo'

export function ProviderOfferCard({
  providerName,
  ssn,
  ssnEditor,
  presentationControl,
  packagePrice,
  normalizedPrice,
  active,
  isBestPrice,
  incidentSince,
  priceDate,
  children,
}: {
  providerName: string
  ssn: string | null
  ssnEditor?: ReactNode
  presentationControl: ReactNode
  packagePrice: string
  normalizedPrice: string | null
  active: boolean
  isBestPrice: boolean
  incidentSince: string | null
  priceDate: string | null
  children?: ReactNode
}) {
  const { t } = useTranslation()
  const logo = providerLogoFile(providerName)

  return (
    <article className={`scoopy-inset flex min-h-44 flex-col p-4 ${isBestPrice ? 'scoopy-best-price-card' : ''}`}>
      <div className="flex items-center gap-3 border-b border-white/10 pb-3">
        <div className="flex h-11 w-16 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-slate-950/30 p-2">
          {logo ? <img src={`/providers/${logo}`} alt="" className={providerLogoClass(providerName)} /> : <PackageOpen className="h-5 w-5 text-cyan-300" />}
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-lg font-semibold text-slate-100">{providerName}</h3>
          {ssnEditor ?? <p className="mt-1 truncate text-xs text-slate-400">SSN: {ssn ?? 'N/A'}</p>}
        </div>
        <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium ${active ? 'bg-emerald-500/10 text-emerald-300' : 'bg-rose-500/10 text-rose-300'}`}>
          {active ? t('products.detail.active') : t('products.detail.inactive')}
        </span>
      </div>
      {isBestPrice ? (
        <span className="mt-3 inline-flex w-fit items-center gap-1.5 rounded-full bg-cyan-400 px-2.5 py-1 text-xs font-semibold text-slate-950">
          <Crown aria-hidden="true" className="h-3.5 w-3.5" />{t('products.detail.bestPrice')}
        </span>
      ) : null}
      <div className="flex flex-1 flex-col justify-between gap-4 pt-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs text-slate-500">{t('products.detail.presentation')}</p>
            {presentationControl}
          </div>
          <div className="text-right">
            <p className="text-xs text-slate-500">{t('products.detail.packagePrice')}</p>
            <p className="mt-1 text-xl font-bold text-slate-50">{packagePrice}</p>
          </div>
        </div>
        <div className="flex items-end justify-between gap-3 border-t border-white/10 pt-3">
          {normalizedPrice ? (
            <div>
              <p className="text-xs text-slate-500">{t('products.detail.normalizedPrice')}</p>
              <p className="mt-1 font-semibold text-cyan-200">{normalizedPrice}</p>
            </div>
          ) : <span className="text-xs text-slate-500">{t('products.detail.normalizationNotice')}</span>}
          {incidentSince ? (
            <p className="text-right text-xs text-rose-300">{t('products.detail.incidentSince')}: {incidentSince}</p>
          ) : priceDate ? (
            <p className="text-right text-xs text-slate-500">{priceDate}</p>
          ) : null}
        </div>
      </div>
      {children}
    </article>
  )
}
