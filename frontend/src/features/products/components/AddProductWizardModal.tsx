import * as Dialog from '@radix-ui/react-dialog'
import { CheckCircle2, AlertCircle } from 'lucide-react'
import { useTranslation } from '../../../shared/i18n'
import { useAddProductWizard } from '../hooks/useAddProductWizard'
import { useAddProductProvidersStep } from '../hooks/useAddProductProvidersStep'
import { useProductScreenshotsStep } from '../hooks/useProductScreenshotsStep'
import { apiClient } from '../../../shared/api/client'
import { CancelConfirmDialog } from './CancelConfirmDialog'
import { ProvidersStep } from './ProvidersStep'
import { ScreenshotsStep } from './ScreenshotsStep'
import { StepDots } from './StepDots'
import { useState } from 'react'
import { getProductCreationErrorMessage } from '../utils/productCreationError'
import { getConfirmedProviderProducts, reviewProductIdentity } from '../utils/productVerification'
import { useNavigate } from 'react-router-dom'

type AddProductWizardModalProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  onProductCreated?: () => void
}

export function AddProductWizardModal({ open, onOpenChange, onProductCreated }: AddProductWizardModalProps) {
  const navigate = useNavigate()
  const { t } = useTranslation()
  const wizard = useAddProductWizard()
  const providersStep = useAddProductProvidersStep({ active: wizard.step === 2 })
  const screenshotsStep = useProductScreenshotsStep({
    active: wizard.step === 3,
    rows: providersStep.rows,
    providers: providersStep.providers,
  })
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [createdProductId, setCreatedProductId] = useState<string | null>(null)
  const [acknowledgedTitleReviewKey, setAcknowledgedTitleReviewKey] = useState<string | null>(null)
  const identityReview = reviewProductIdentity(
    wizard.name,
    screenshotsStep.selectedBrandName,
    screenshotsStep.items,
    screenshotsStep.brandCatalog,
  )
  const titleReviewConfirmed = identityReview.titleReviewItems.length === 0 ||
    acknowledgedTitleReviewKey === identityReview.confirmationKey

  const resetAll = () => {
    wizard.reset()
    providersStep.reset()
    screenshotsStep.reset()
    setIsSubmitting(false)
    setSubmitError(null)
    setCreatedProductId(null)
    setAcknowledgedTitleReviewKey(null)
  }

  const handleOpenChange = (nextOpen: boolean) => {
    if (nextOpen) {
      onOpenChange(true)
      return
    }

    wizard.requestCancel()
  }

  const handleDiscard = () => {
    wizard.dismissCancelConfirm()
    resetAll()
    onOpenChange(false)
  }

  const handleNext = () => {
    wizard.goNext()
  }

  const handleAddProduct = async () => {
    if (identityReview.brandConflictItems.length > 0 || !titleReviewConfirmed) return

    setIsSubmitting(true)
    setSubmitError(null)

    try {
      const provider_products = getConfirmedProviderProducts(screenshotsStep.items)

      const brand_name = screenshotsStep.productBrandName

      const response = await apiClient.post<{ id?: string | number }>('/products', {
        name: wizard.name.trim(),
        ...(brand_name ? { brand_name } : {}),
        provider_products,
      })

      setCreatedProductId(response.data?.id === undefined || response.data?.id === null
        ? null
        : String(response.data.id))
      // Success - move to confirmation step
      wizard.goNext()
      // Notify parent to reload products
      onProductCreated?.()
    } catch (error: unknown) {
      setSubmitError(getProductCreationErrorMessage(error, t))
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleFinish = () => {
    const productId = createdProductId
    resetAll()
    onOpenChange(false)
    if (productId) navigate(`/products/${productId}`)
  }

  const handleExitConfirmCancel = () => {
    screenshotsStep.dismissExitConfirm()
    screenshotsStep.reset()
    providersStep.reset()
    wizard.goToStep(2)
  }

  const handleExitConfirmExit = () => {
    screenshotsStep.dismissExitConfirm()
    resetAll()
    onOpenChange(false)
  }

  const isNextDisabled = wizard.step === 1
    ? !wizard.canGoNext
    : wizard.step === 2
      ? !providersStep.isValid
      : wizard.step === 3
        ? !screenshotsStep.isAllConfirmed ||
          (screenshotsStep.detectedBrands.length > 1 && !screenshotsStep.selectedBrandName) ||
          identityReview.brandConflictItems.length > 0 ||
          !titleReviewConfirmed
        : false

  return (
    <>
      <Dialog.Root open={open} onOpenChange={handleOpenChange}>
        <Dialog.Portal>
          <Dialog.Overlay className="scoopy-modal-overlay fixed inset-0 z-40" />
          <Dialog.Content
            className="scoopy-dialog fixed left-1/2 top-1/2 z-40 max-h-[85vh] w-full max-w-2xl -translate-x-1/2 -translate-y-1/2 overflow-y-auto p-8"
            onEscapeKeyDown={(event) => {
              event.preventDefault()
              wizard.requestCancel()
            }}
            onInteractOutside={(event) => {
              event.preventDefault()
              wizard.requestCancel()
            }}
          >
            <Dialog.Title className="text-lg font-semibold text-slate-100">{t('products.addProduct.title')}</Dialog.Title>
            <Dialog.Description className="sr-only">{t('products.addProduct.title')}</Dialog.Description>

            <div className="mt-4">
              <StepDots currentStep={wizard.step} totalSteps={wizard.totalSteps} />
            </div>

            <div className="mt-6">
              {wizard.step === 1 ? (
                <div>
                  <label htmlFor="add-product-name" className="text-sm font-medium text-slate-300">
                    {t('products.addProduct.nameLabel')}
                  </label>
                  <input
                    id="add-product-name"
                    type="text"
                    value={wizard.name}
                    onChange={(event) => wizard.updateName(event.target.value)}
                    placeholder={t('products.addProduct.namePlaceholder')}
                    className="scoopy-field mt-2 w-full px-3 py-2 text-sm placeholder:text-slate-500"
                  />
                  <p className="mt-2 text-xs text-slate-500">{t('products.addProduct.nameHint')}</p>
                </div>
              ) : wizard.step === 2 ? (
                <ProvidersStep providersStep={providersStep} />
              ) : wizard.step === 3 ? (
                <div className="space-y-4">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-200">{t('products.addProduct.reviewTitle')}</h3>
                    <p className="mt-2 text-xs text-slate-400">{t('products.addProduct.savedName')}</p>
                    <p className="mt-1 rounded-lg border border-white/10 bg-slate-950/30 px-3 py-2 text-sm text-slate-100">{wizard.name}</p>
                  </div>
                  <ScreenshotsStep
                    screenshotsStep={screenshotsStep}
                    savedProductName={wizard.name}
                    identityReview={identityReview}
                    titleReviewConfirmed={titleReviewConfirmed}
                    onConfirmTitleReview={(confirmed) => setAcknowledgedTitleReviewKey(confirmed ? identityReview.confirmationKey : null)}
                  />
                </div>
              ) : (
                <div className="flex flex-col items-center gap-3 py-8 text-center">
                  <CheckCircle2 className="h-10 w-10 text-emerald-400" />
                  <h3 className="text-sm font-semibold text-slate-200">{t('products.addProduct.confirmationTitle')}</h3>
                  <p className="text-sm text-slate-400">{t('products.addProduct.confirmationBody')}</p>
                </div>
              )}

              {submitError && (
                <div className="mt-4 flex gap-3 rounded-xl border border-red-500/30 bg-red-500/10 p-3">
                  <AlertCircle className="h-5 w-5 shrink-0 text-red-400" />
                  <p className="text-sm text-red-300">{submitError}</p>
                </div>
              )}
            </div>

            {wizard.step < 4 ? (
              <div className="mt-8 flex items-center justify-between">
                <button
                  type="button"
                  onClick={wizard.requestCancel}
                  className="scoopy-secondary-button px-4 py-2 text-sm"
                >
                  {t('products.addProduct.cancel')}
                </button>

                <div className="flex gap-3">
                  {wizard.canGoBack ? (
                    <button
                      type="button"
                      onClick={wizard.goBack}
                      className="scoopy-secondary-button px-4 py-2 text-sm"
                    >
                      {t('products.addProduct.back')}
                    </button>
                  ) : null}
                  {wizard.step === 3 ? (
                    <button
                      type="button"
                      onClick={handleAddProduct}
                      disabled={isNextDisabled || isSubmitting}
                      className="scoopy-primary-button px-4 py-2 text-sm"
                    >
                      {isSubmitting ? t('products.addProduct.submitting') : t('products.addProduct.addProductButton')}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleNext}
                      disabled={isNextDisabled}
                      className="scoopy-primary-button px-4 py-2 text-sm"
                    >
                      {t('products.addProduct.next')}
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="mt-8 flex justify-end">
                <button
                  type="button"
                  onClick={handleFinish}
                  className="scoopy-primary-button px-4 py-2 text-sm"
                >
                  {createdProductId ? t('products.addProduct.viewProduct') : t('products.addProduct.finish')}
                </button>
              </div>
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      <CancelConfirmDialog open={wizard.isCancelConfirmOpen} onKeepGoing={wizard.dismissCancelConfirm} onDiscard={handleDiscard} />

      <CancelConfirmDialog
        open={screenshotsStep.exitConfirmOpen}
        onKeepGoing={handleExitConfirmCancel}
        onDiscard={handleExitConfirmExit}
        title={t('products.addProduct.exitConfirmTitle')}
        body={t('products.addProduct.exitConfirmBody')}
        keepGoingLabel={t('products.addProduct.exitConfirmCancel')}
        discardLabel={t('products.addProduct.exitConfirmExit')}
      />
    </>
  )
}

