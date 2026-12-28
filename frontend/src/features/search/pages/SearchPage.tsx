import { ProductIdentifierLookup } from '../../products/components/ProductIdentifierLookup'
import { useTranslation } from '../../../shared/i18n'

export function SearchPage() {
  const { t } = useTranslation()

  return (
    <div className="space-y-6">
      <header>
        <h1 className="scoopy-page-title">{t('products.identifier.title')}</h1>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-400 sm:text-base">
          {t('products.identifier.pageDescription')}
        </p>
      </header>

      <ProductIdentifierLookup />
    </div>
  )
}
