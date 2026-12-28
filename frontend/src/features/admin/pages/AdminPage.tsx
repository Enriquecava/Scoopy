import { useState } from 'react'
import type { FormEvent } from 'react'
import { Navigate } from 'react-router-dom'
import { Eye, EyeOff, UserPlus, UsersRound } from 'lucide-react'
import { useAuth } from '../../../app/providers/AuthProvider'
import { apiClient } from '../../../shared/api/client'
import { useTranslation } from '../../../shared/i18n'
import { CatalogManager } from '../components/CatalogManager'

export function AdminPage() {
  const { role } = useAuth()
  const { t } = useTranslation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [passwordConfirmation, setPasswordConfirmation] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [showPasswordConfirmation, setShowPasswordConfirmation] = useState(false)
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  if (role !== 'admin') {
    return <Navigate to="/home" replace />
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
    <div className="scoopy-page space-y-5">
      <header>
        <h1 className="scoopy-page-title">{t('admin.title')}</h1>
        <p className="mt-2 text-sm text-slate-400 sm:text-base">{t('admin.subtitle')}</p>
      </header>

      <section className="scoopy-panel scoopy-admin-users p-4 sm:p-5" aria-labelledby="admin-users-title">
        <div className="scoopy-admin-section-heading">
          <UsersRound aria-hidden="true" className="h-8 w-8 shrink-0 text-cyan-300" />
          <div>
            <h2 id="admin-users-title" className="text-xl font-semibold">{t('admin.users')}</h2>
            <p className="mt-1 text-sm text-slate-400">{t('admin.userSectionDescription')}</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="scoopy-admin-user-form mt-4">
          <label className="scoopy-admin-form-field">
            <span>{t('admin.email')}</span>
            <input required type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder={t('admin.emailPlaceholder')} className="scoopy-field h-11 w-full px-3" />
          </label>
          <label className="scoopy-admin-form-field">
            <span>{t('admin.password')}</span>
            <span className="scoopy-admin-password-field">
              <input required minLength={6} type={showPassword ? 'text' : 'password'} value={password} onChange={(event) => setPassword(event.target.value)} className="scoopy-field h-11 w-full px-3 pr-11" />
              <button type="button" onClick={() => setShowPassword((visible) => !visible)} aria-label={showPassword ? t('admin.hidePassword') : t('admin.showPassword')} className="scoopy-admin-password-toggle">
                {showPassword ? <EyeOff aria-hidden="true" className="h-4 w-4" /> : <Eye aria-hidden="true" className="h-4 w-4" />}
              </button>
            </span>
          </label>
          <label className="scoopy-admin-form-field">
            <span>{t('admin.passwordConfirmation')}</span>
            <span className="scoopy-admin-password-field">
              <input required minLength={6} type={showPasswordConfirmation ? 'text' : 'password'} value={passwordConfirmation} onChange={(event) => setPasswordConfirmation(event.target.value)} className="scoopy-field h-11 w-full px-3 pr-11" />
              <button type="button" onClick={() => setShowPasswordConfirmation((visible) => !visible)} aria-label={showPasswordConfirmation ? t('admin.hidePassword') : t('admin.showPassword')} className="scoopy-admin-password-toggle">
                {showPasswordConfirmation ? <EyeOff aria-hidden="true" className="h-4 w-4" /> : <Eye aria-hidden="true" className="h-4 w-4" />}
              </button>
            </span>
          </label>
          <button type="submit" disabled={isSubmitting} className="scoopy-primary-button min-h-11 px-4 text-sm">
            <UserPlus aria-hidden="true" className="h-4 w-4" />
            {isSubmitting ? t('admin.creating') : t('admin.createUser')}
          </button>
        </form>
        {feedback ? (
          <p role={feedback.type === 'error' ? 'alert' : 'status'} className={`mt-3 rounded-xl p-3 text-sm ${feedback.type === 'success' ? 'bg-emerald-500/10 text-emerald-300' : 'bg-rose-500/10 text-rose-300'}`}>
            {feedback.message}
          </p>
        ) : null}
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <CatalogManager catalog="brands" title={t('admin.brands')} />
        <CatalogManager catalog="categories" title={t('admin.categories')} />
      </div>
      <CatalogManager catalog="unit_measures" title={t('admin.measures')} />
    </div>
  )
}
