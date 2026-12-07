import * as Dialog from '@radix-ui/react-dialog'
import { AlertCircle, ArrowRight, Check, Copy, Info, Link2, LoaderCircle, Plus, Trash2 } from 'lucide-react'
import { useTranslation } from '../../../shared/i18n'
import { useProductIdentifierLookup } from '../hooks/useProductIdentifierLookup'

export function ProductIdentifierLookup() {
  const { t } = useTranslation()
  const lookup = useProductIdentifierLookup()
  const isLoading = lookup.status === 'loading'

  return (
    <>
      <section className="scoopy-panel border border-cyan-300/15 p-5 sm:p-6" aria-labelledby="product-identifier-title">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="scoopy-eyebrow">{t('products.identifier.eyebrow')}</p>
            <h2 id="product-identifier-title" className="mt-1 text-lg font-semibold tracking-tight sm:text-xl">
              {t('products.identifier.title')}
            </h2>
            <p className="mt-1 max-w-2xl text-sm leading-6 text-slate-400">
              {t('products.identifier.description', { max: lookup.maxBatchItems })}
            </p>
          </div>
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-cyan-300/15 bg-cyan-300/[0.07] text-cyan-200">
            <Link2 className="h-5 w-5" aria-hidden="true" />
          </span>
        </div>

        {lookup.providersError ? (
          <div role="alert" className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-300">
            <span>{t(lookup.providersError)}</span>
            <button type="button" onClick={() => void lookup.loadProviders()} className="font-medium underline">
              {t('products.identifier.retry')}
            </button>
          </div>
        ) : lookup.providersLoading ? (
          <div className="mt-5 flex items-center gap-2 text-sm text-slate-400">
            <LoaderCircle className="h-4 w-4 animate-spin text-cyan-300" />
            {t('products.identifier.providersLoading')}
          </div>
        ) : (
          <form onSubmit={(event) => void lookup.submit(event)} className="mt-5">
            <div className="space-y-3">
              {lookup.entries.map((entry, index) => {
                const result = lookup.results.find((item) => item.key === entry.key)
                return (
                  <div key={entry.key} className="rounded-xl border border-white/10 bg-white/[0.02] p-3 sm:p-4">
                    <div className="grid gap-3 sm:grid-cols-[minmax(170px,0.7fr)_minmax(280px,1.8fr)_auto] sm:items-end">
                      <div>
                        <label htmlFor={`identifier-provider-${entry.key}`} className="mb-1.5 block text-xs font-medium text-slate-300">
                          {t('products.identifier.providerLabel')}
                        </label>
                        <select
                          id={`identifier-provider-${entry.key}`}
                          value={entry.providerId ?? ''}
                          onChange={(event) => lookup.updateProviderId(entry.key, Number(event.target.value))}
                          disabled={lookup.providers.length === 0 || isLoading}
                          className="scoopy-field h-11 w-full px-3 text-sm disabled:opacity-50"
                          required
                        >
                          <option value="" disabled>{t('products.identifier.providerPlaceholder')}</option>
                          {lookup.providers.map((provider) => (
                            <option key={provider.id} value={provider.id}>{provider.name}</option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label htmlFor={`identifier-url-${entry.key}`} className="mb-1.5 block text-xs font-medium text-slate-300">
                          {t('products.identifier.urlLabel')}
                        </label>
                        <input
                          id={`identifier-url-${entry.key}`}
                          type="url"
                          value={entry.url}
                          onChange={(event) => lookup.updateUrl(entry.key, event.target.value)}
                          maxLength={2048}
                          placeholder={t('products.identifier.urlPlaceholder')}
                          autoComplete="url"
                          required
                          disabled={isLoading}
                          className="scoopy-field h-11 w-full px-3 text-sm placeholder:text-slate-500 disabled:opacity-60"
                        />
                      </div>

                      {lookup.entries.length > 1 ? (
                        <button
                          type="button"
                          onClick={() => lookup.removeEntry(entry.key)}
                          disabled={isLoading}
                          aria-label={t('products.identifier.removeEntry', { index: index + 1 })}
                          className="scoopy-secondary-button h-11 px-3 text-sm disabled:opacity-50"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                          <span className="sm:hidden">{t('products.identifier.removeEntryShort')}</span>
                        </button>
                      ) : null}
                    </div>

                    {result ? (
                      <div className="mt-4 border-t border-white/10 pt-4">
                        <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400">
                          {t('products.identifier.resultLabel', {
                            provider: lookup.providers.find((provider) => provider.id === result.providerId)?.name ?? '',
                          })}
                        </p>
                        {result.error ? (
                          <p role="alert" className="mt-2 text-sm text-rose-300">
                            {t(result.error, { providerUrl: result.providerUrl ?? '' })}
                          </p>
                        ) : (
                          <div className="mt-2 divide-y divide-white/10">
                            {result.identifiers.map((variant, variantIndex) => {
                              const copied = lookup.copyState?.key === result.key &&
                                lookup.copyState.sku === variant.sku &&
                                lookup.copyState.status === 'copied'
                              const copyFailed = lookup.copyState?.key === result.key &&
                                lookup.copyState.sku === variant.sku &&
                                lookup.copyState.status === 'failed'

                              return (
                                <div key={`${variant.sku}-${variantIndex}`} className="flex flex-col gap-3 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
                                  <div className="min-w-0">
                                    <p className="text-xs text-slate-400">{t('products.identifier.variantLabel')}</p>
                                    <p className="mt-0.5 text-sm font-medium text-slate-100">
                                      {variant.variante ?? t('products.identifier.singleVariant')}
                                    </p>
                                    <p className="mt-2 text-xs text-slate-400">{t('products.identifier.skuLabel')}</p>
                                    <p className="mt-0.5 break-all font-mono text-base font-bold tracking-wide text-cyan-50" aria-live="polite">
                                      {variant.sku}
                                    </p>
                                    {copyFailed ? (
                                      <p role="alert" className="mt-1 text-xs text-rose-300">{t('products.identifier.copyError')}</p>
                                    ) : null}
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => void lookup.copyIdentifier(result.key, variant.sku)}
                                    className="scoopy-secondary-button min-w-28 shrink-0 px-3 py-2 text-sm"
                                  >
                                    {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                                    {copied ? t('products.identifier.copied') : t('products.identifier.copy')}
                                  </button>
                                </div>
                              )
                            })}
                          </div>
                        )}
                      </div>
                    ) : null}
                  </div>
                )
              })}
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={lookup.addEntry}
                disabled={isLoading || lookup.entries.length >= lookup.maxBatchItems}
                className="scoopy-secondary-button px-3 py-2 text-sm disabled:opacity-50"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                {t('products.identifier.addEntry')}
              </button>
              <span className="text-xs text-slate-500">
                {t('products.identifier.batchLimit', {
                  current: lookup.entries.length,
                  max: lookup.maxBatchItems,
                })}
              </span>
            </div>

            <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="flex items-start gap-2 text-xs text-slate-500">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-300/80" aria-hidden="true" />
                {t('products.identifier.urlHint')}
              </p>
              <button
                type="submit"
                disabled={isLoading || !lookup.entriesValid || lookup.providers.length === 0}
                className="scoopy-primary-button h-11 px-4 text-sm"
              >
                {t('products.identifier.searchButton')}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {lookup.error ? (
              <div role="alert" className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-300">
                <span className="flex items-start gap-2">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  {t(lookup.error, { max: lookup.maxBatchItems })}
                </span>
                <button type="submit" className="font-medium underline">
                  {t('products.identifier.retry')}
                </button>
              </div>
            ) : null}

            {lookup.results.length > 0 ? (
              <div className="mt-4 flex justify-end border-t border-white/10 pt-4">
                <button type="button" onClick={lookup.searchAnother} className="scoopy-secondary-button shrink-0 px-3 py-2 text-sm text-cyan-100">
                  {t('products.identifier.searchAnother')}
                </button>
              </div>
            ) : null}
          </form>
        )}
      </section>

      <Dialog.Root open={isLoading}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-[60] bg-slate-950/80 backdrop-blur-md" />
          <Dialog.Content
            className="fixed left-1/2 top-1/2 z-[60] w-[calc(100%-32px)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-[21px] border border-cyan-300/20 bg-gradient-to-br from-slate-800 to-slate-900 p-7 text-center shadow-2xl shadow-black/50 sm:p-8"
            onEscapeKeyDown={(event) => event.preventDefault()}
            onPointerDownOutside={(event) => event.preventDefault()}
          >
            <div className="mx-auto mb-5 grid h-16 w-16 place-items-center rounded-2xl border border-cyan-300/20 bg-cyan-300/[0.07]">
              <LoaderCircle className="h-8 w-8 animate-spin text-cyan-300" aria-hidden="true" />
            </div>
            <Dialog.Title className="text-lg font-semibold text-slate-100">
              {t('products.identifier.loadingTitle')}
            </Dialog.Title>
            <Dialog.Description className="mt-2 text-sm leading-6 text-slate-400">
              {t('products.identifier.loadingBody', { count: lookup.entries.length })}
            </Dialog.Description>
            <span className="mt-4 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.035] px-3 py-1.5 text-xs text-slate-300">
              <span className="h-2 w-2 rounded-full bg-cyan-300 shadow-[0_0_10px_rgba(81,213,208,0.7)]" />
              {t('products.identifier.loadingCount', { count: lookup.entries.length })}
            </span>
            <p className="mt-5 text-[11px] text-slate-500">{t('products.identifier.loadingNote')}</p>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  )
}
