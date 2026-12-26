import * as AlertDialog from '@radix-ui/react-alert-dialog'
import { AlertTriangle } from 'lucide-react'
import { useTranslation } from '../../../shared/i18n'

type CancelConfirmDialogProps = {
  open: boolean
  onKeepGoing: () => void
  onDiscard: () => void
  title?: string
  body?: string
  keepGoingLabel?: string
  discardLabel?: string
}

export function CancelConfirmDialog({ open, onKeepGoing, onDiscard, title, body, keepGoingLabel, discardLabel }: CancelConfirmDialogProps) {
  const { t } = useTranslation()

  return (
    <AlertDialog.Root open={open}>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="scoopy-modal-overlay fixed inset-0 z-50" />
        <AlertDialog.Content className="scoopy-dialog fixed left-1/2 top-1/2 z-50 w-[calc(100%-32px)] max-w-sm -translate-x-1/2 -translate-y-1/2 p-5 sm:p-6">
          <div className="flex items-start gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-rose-400/25 bg-rose-400/10 text-rose-300">
              <AlertTriangle className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0 pt-0.5">
              <AlertDialog.Title className="text-base font-semibold leading-6 text-slate-100">
                {title ?? t('products.addProduct.cancelConfirmTitle')}
              </AlertDialog.Title>
            </div>
          </div>
          <AlertDialog.Description className="mt-2 text-sm text-slate-400">
            {body ?? t('products.addProduct.cancelConfirmBody')}
          </AlertDialog.Description>
          <div className="mt-6 flex flex-col-reverse justify-end gap-2 sm:flex-row sm:gap-3">
            <AlertDialog.Cancel asChild>
              <button
                type="button"
                onClick={onKeepGoing}
                className="scoopy-secondary-button justify-center px-4 py-2 text-sm"
              >
                {keepGoingLabel ?? t('products.addProduct.cancelConfirmKeepGoing')}
              </button>
            </AlertDialog.Cancel>
            <AlertDialog.Action asChild>
              <button
                type="button"
                onClick={onDiscard}
                className="rounded-xl border border-rose-300/20 bg-rose-500/90 px-4 py-2 text-sm font-medium text-white transition hover:bg-rose-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-300"
              >
                {discardLabel ?? t('products.addProduct.cancelConfirmDiscard')}
              </button>
            </AlertDialog.Action>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  )
}

