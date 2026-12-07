import { useState } from 'react'
import type { FormEvent } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { UserPlus } from 'lucide-react'
import { useAuth } from '../../../app/providers/AuthProvider'
import { apiClient } from '../../../shared/api/client'
import { useTranslation } from '../../../shared/i18n'
import { CatalogManager } from '../components/CatalogManager'

export function AdminPage() {
  const { role } = useAuth()
  const navigate = useNavigate()
  const { t } = useTranslation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [passwordConfirmation, setPasswordConfirmation] = useState('')
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  if (role !== 'admin') {
    return <Navigate to="/products" replace />
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setFeedback(null)
    setIsSubmitting(true)

    try {
      await apiClient.post('/users', {
        user: { email, password, password_confirmation: passwordConfirmation },
      })
      setEmail('')
      setPassword('')
      setPasswordConfirmation('')
      setFeedback({ type: 'success', message: t('admin.userCreated') })
    } catch (error: unknown) {
      const response = typeof error === 'object' && error !== null && 'response' in error
        ? (error as { response?: { status?: number; data?: { errors?: string[] } } }).response
        : undefined
      const message = response?.status === 403
        ? t('auth.errors.forbidden')
        : response?.data?.errors?.[0] ?? t('admin.createError')
      setFeedback({ type: 'error', message })
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="scoopy-page space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="scoopy-eyebrow">{t('admin.title')}</p>
          <h1 className="scoopy-page-title mt-2">{t('admin.title')}</h1>
          <p className="mt-2 text-sm text-slate-400">{t('admin.subtitle')}</p>
        </div>
        <button type="button" onClick={() => navigate('/products')} className="scoopy-secondary-button px-3 py-2 text-sm">
          {t('admin.backToProducts')}
        </button>
      </div>
      <section className="scoopy-panel p-6">
        <div className="flex items-center gap-3">
          <UserPlus className="h-6 w-6 text-cyan-400" />
          <div>
            <h2 className="text-xl font-semibold">{t('admin.createUser')}</h2>
            <p className="mt-1 text-sm text-slate-400">{t('admin.subtitle')}</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <label className="block text-sm text-slate-300">
            {t('admin.email')}
            <input required type="email" value={email} onChange={(event) => setEmail(event.target.value)} className="scoopy-field mt-2 w-full px-3 py-2" />
          </label>
          <label className="block text-sm text-slate-300">
            {t('admin.password')}
            <input required minLength={6} type="password" value={password} onChange={(event) => setPassword(event.target.value)} className="scoopy-field mt-2 w-full px-3 py-2" />
          </label>
          <label className="block text-sm text-slate-300">
            {t('admin.passwordConfirmation')}
            <input required minLength={6} type="password" value={passwordConfirmation} onChange={(event) => setPasswordConfirmation(event.target.value)} className="scoopy-field mt-2 w-full px-3 py-2" />
          </label>
          {feedback ? <p className={feedback.type === 'success' ? 'rounded-xl bg-emerald-500/10 p-3 text-sm text-emerald-300' : 'rounded-xl bg-rose-500/10 p-3 text-sm text-rose-300'}>{feedback.message}</p> : null}
          <button type="submit" disabled={isSubmitting} className="scoopy-primary-button px-4 py-2 text-sm">
            <UserPlus className="h-4 w-4" />
            {isSubmitting ? t('admin.creating') : t('admin.createUser')}
          </button>
        </form>
      </section>
      <CatalogManager catalog="brands" title={t('admin.brands')} />
      <CatalogManager catalog="categories" title={t('admin.categories')} />
      <CatalogManager catalog="unit_measures" title={t('admin.measures')} />
    </div>
  )
}
