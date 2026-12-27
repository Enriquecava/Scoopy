import { useTranslation } from '../../../shared/i18n'
import type { useAddProductProvidersStep } from '../hooks/useAddProductProvidersStep'

type ProvidersStepProps = {
  providersStep: ReturnType<typeof useAddProductProvidersStep>
}

export function ProvidersStep({ providersStep }: ProvidersStepProps) {
  const { t } = useTranslation()
  const {
    providersLoading,
    providersError,
    retryProviders,
    rows,
    addRow,
    removeRow,
    updateRowProvider,
    updateRowSsn,
    availableProvidersForRow,
    maxRows,
  } = providersStep

  if (providersLoading) {
    return <p className="text-sm text-slate-400">{t('products.addProduct.providersLoading')}</p>
  }

  if (providersError) {
    return (
      <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-300">
        <p>{t(providersError)}</p>
        <button type="button" onClick={retryProviders} className="mt-2 text-xs font-medium underline">
          {t('products.addProduct.providersRetry')}
        </button>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-400">{t('products.addProduct.providerBatchHint', { max: maxRows })}</p>
      {rows.map((row, index) => {
        const availableProviders = availableProvidersForRow(row.id)

        return (
          <div key={row.id} className="flex items-start gap-2">
            <div className="flex-1">
              <label htmlFor={`provider-select-${row.id}`} className="text-xs font-medium text-slate-400">
                {t('products.addProduct.providerRowLabel', { index: index + 1 })}
              </label>
              <select
                id={`provider-select-${row.id}`}
                value={row.providerId ?? ''}
                onChange={(event) => updateRowProvider(row.id, Number(event.target.value))}
                className="scoopy-field mt-1 w-full px-3 py-2 text-sm"
              >
                <option value="" disabled>
                  {t('products.addProduct.providerPlaceholder')}
                </option>
                {availableProviders.map((provider) => (
                  <option key={provider.id} value={provider.id}>
                    {provider.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex-1">
              <label htmlFor={`provider-ssn-${row.id}`} className="text-xs font-medium text-slate-400">
                {t('products.addProduct.ssnLabel')}
              </label>
              <input
                id={`provider-ssn-${row.id}`}
                type="text"
                value={row.ssn}
                onChange={(event) => updateRowSsn(row.id, event.target.value)}
                placeholder={t('products.addProduct.ssnPlaceholder')}
                className="scoopy-field mt-1 w-full px-3 py-2 text-sm placeholder:text-slate-500"
              />
            </div>

            {rows.length > 1 ? (
              <button
                type="button"
                onClick={() => removeRow(row.id)}
                aria-label={t('products.addProduct.removeProvider')}
                className="scoopy-secondary-button mt-6 px-2 py-2 text-sm"
              >
                ×
              </button>
            ) : null}
          </div>
        )
      })}

      <button
        type="button"
        onClick={addRow}
        disabled={rows.length >= maxRows}
        className="scoopy-secondary-button w-full border-dashed px-4 py-2 text-sm disabled:cursor-not-allowed disabled:opacity-40"
      >
        {t('products.addProduct.addProvider')} · {rows.length}/{maxRows}
      </button>
    </div>
  )
}
