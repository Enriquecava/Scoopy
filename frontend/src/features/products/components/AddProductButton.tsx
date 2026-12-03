import { useState } from 'react'
import { Plus } from 'lucide-react'
import { useTranslation } from '../../../shared/i18n'
import { AddProductWizardModal } from './AddProductWizardModal'

type AddProductButtonProps = {
  onProductCreated?: () => void
}

export function AddProductButton({ onProductCreated }: AddProductButtonProps) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="scoopy-primary-button px-4 py-2 text-sm"
      >
        <Plus className="h-4 w-4" />
        {t('products.addProduct.button')}
      </button>

      <AddProductWizardModal open={open} onOpenChange={setOpen} onProductCreated={onProductCreated} />
    </>
  )
}
