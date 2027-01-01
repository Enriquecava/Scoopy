import * as Dialog from '@radix-ui/react-dialog'
import { AlertCircle, ArrowRight, Check, CheckCircle2, Copy, Info, Link2, LoaderCircle, Plus, Trash2 } from 'lucide-react'
import { useTranslation } from '../../../shared/i18n'
import { useProductIdentifierLookup } from '../hooks/useProductIdentifierLookup'
import { hasSuccessfulIdentifier } from '../utils/identifierLookupPresentation'

export function ProductIdentifierLookup() {
  const { t } = useTranslation()
  const lookup = useProductIdentifierLookup()
  const isLoading = lookup.status === 'loading'

  return (
    <>
      <section className="scoopy-panel scoopy-identifier-workspace p-4 sm:p-6" aria-labelledby="product-identifier-title">
        <div className="scoopy-identifier-intro">
          <div className="scoopy-identifier-illustration" aria-hidden="true">
            <span className="scoopy-identifier-illustration-page"><Link2 className="h-9 w-9" /></span>
            <CheckCircle2 className="scoopy-identifier-illustration-check" />
          </div>
          <div className="min-w-0">
            <h2 id="product-identifier-title" className="text-lg font-semibold tracking-tight sm:text-xl">
              {t('products.identifier.formTitle')}
            </h2>
            <p className="mt-1 max-w-2xl text-sm leading-6 text-slate-400">
              {t('products.identifier.description', { max: lookup.maxBatchItems })}
            </p>
          </div>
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
            <div className="space-y-2">
              {lookup.entries.map((entry, index) => {
                return (
                  <div key={entry.key} className="scoopy-identifier-entry">
                    <div className="grid gap-3 lg:grid-cols-[minmax(170px,0.7fr)_minmax(280px,1.8fr)_auto] lg:items-end">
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
                          className="scoopy-field h-11 w-full px-3 font-mono text-xs placeholder:font-sans placeholder:text-slate-500 disabled:opacity-60 sm:text-sm"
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

                  </div>
                )
              })}
            </div>

            <div className="scoopy-identifier-add-row mt-2">
              {lookup.entries.length < lookup.maxBatchItems ? (
                <button
                  type="button"
                  onClick={lookup.addEntry}
                  disabled={isLoading}
                  className="scoopy-identifier-add-link disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <span className="scoopy-identifier-add-icon"><Plus className="h-4 w-4" aria-hidden="true" /></span>
                  {t('products.identifier.addEntry')}
                </button>
              ) : <span />}
              <span className="text-xs text-slate-500">
                {t('products.identifier.batchLimit', { current: lookup.entries.length, max: lookup.maxBatchItems })}
              </span>
            </div>

            <div className="mt-4 flex flex-col gap-3 border-t border-white/10 pt-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="flex items-start gap-2 text-xs text-slate-400">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-300" aria-hidden="true" />
                {t('products.identifier.urlHint', { max: lookup.maxBatchItems })}
              </p>
              <button
                type="submit"
                disabled={isLoading || !lookup.entriesValid || lookup.providers.length === 0}
                className="scoopy-primary-button min-h-11 px-5 text-sm disabled:opacity-50"
              >
                <Link2 className="h-4 w-4" aria-hidden="true" />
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
                <button type="submit" className="font-medium underline">{t('products.identifier.retry')}</button>
              </div>
            ) : null}
          </form>
        )}
      </section>

      {lookup.results.length > 0 ? (
        <section aria-labelledby="identifier-results-title" className="scoopy-panel p-4 sm:p-5">
          <h2 id="identifier-results-title" className="border-b border-white/10 pb-3 text-xl font-semibold tracking-tight">
            {t('products.identifier.resultHeading')}
          </h2>
          <div className="mt-3 space-y-3">
            {lookup.results.map((result) => {
              const providerName = lookup.providers.find((provider) => provider.id === result.providerId)?.name ?? ''
              return (
                <article key={result.key} className="scoopy-identifier-result">
                  <div className="scoopy-identifier-result-icon" aria-hidden="true">
                    <Link2 className="h-6 w-6" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <p className="font-semibold text-slate-100">{providerName}</p>
                      <span className="text-xs text-slate-500">{t('products.identifier.providerResultLabel')}</span>
                    </div>
                    <p className="mt-1 truncate text-xs text-slate-400" title={result.url}>{result.url}</p>
                    {result.error ? (
                      <p role="alert" className="mt-3 text-sm text-rose-300">
                        {t(result.error, { providerUrl: result.providerUrl ?? '' })}
                      </p>
                    ) : (
                      <div className="mt-3 grid gap-2 sm:grid-cols-2">
                        {result.identifiers.map((variant, variantIndex) => {
                          const copied = lookup.copyState?.key === result.key &&
                            lookup.copyState.sku === variant.sku && lookup.copyState.status === 'copied'
                          const copyFailed = lookup.copyState?.key === result.key &&
                            lookup.copyState.sku === variant.sku && lookup.copyState.status === 'failed'

                          return (
                            <div key={`${variant.sku}-${variantIndex}`} className="scoopy-identifier-value">
                              <div className="min-w-0">
                                <p className="text-xs text-slate-400">{t('products.identifier.identifierLabel')}</p>
                                <p className="mt-1 break-all font-mono text-base font-bold tracking-wide text-cyan-50" aria-live="polite">
                                  {variant.sku}
                                </p>
                                <p className="mt-1 text-xs text-slate-400">
                                  {t('products.identifier.variantLabel')}: {variant.variante ?? t('products.identifier.singleVariant')}
                                </p>
                                {copyFailed ? <p role="alert" className="mt-1 text-xs text-rose-300">{t('products.identifier.copyError')}</p> : null}
                              </div>
                              <button
                                type="button"
                                onClick={() => void lookup.copyIdentifier(result.key, variant.sku)}
                                aria-label={`${copied ? t('products.identifier.copied') : t('products.identifier.copy')} ${variant.sku}`}
                                className="scoopy-secondary-button grid h-10 w-10 shrink-0 place-items-center p-0"
                              >
                                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                              </button>
                            </div>
                          )
                        })}
                      </div>
                    )}
                  </div>
                </article>
              )
            })}
          </div>
          {hasSuccessfulIdentifier(lookup.results) ? (
            <div className="mt-4 flex justify-end border-t border-white/10 pt-4">
              <button type="button" onClick={lookup.searchAnother} className="scoopy-secondary-button px-4 py-2 text-sm">
                {t('products.identifier.searchAnother')}
              </button>
            </div>
          ) : null}
        </section>
      ) : null}

      <Dialog.Root open={isLoading}>
        <Dialog.Portal>
          <Dialog.Overlay className="scoopy-modal-overlay fixed inset-0 z-[60]" />
          <Dialog.Content
            className="scoopy-dialog fixed left-1/2 top-1/2 z-[60] w-[calc(100%-32px)] max-w-md -translate-x-1/2 -translate-y-1/2 p-6 text-center sm:p-8"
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
