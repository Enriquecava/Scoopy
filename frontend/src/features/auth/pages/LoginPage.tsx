import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../../../app/providers/AuthProvider'
import { useTranslation } from '../../../shared/i18n'
import { LoginForm } from '../components/LoginForm'

export function LoginPage() {
  const navigate = useNavigate()
  const { login, isLoading, error, isAuthenticated } = useAuth()
  const { locale, setLocale, t } = useTranslation()

  useEffect(() => {
    if (isAuthenticated) {
      navigate('/products', { replace: true })
    }
  }, [isAuthenticated, navigate])

  const handleSubmit = async (email: string, password: string) => {
    try {
      await login(email, password)
      navigate('/products', { replace: true })
    } catch {
      // The auth provider already stores the error message.
    }
  }

  return (
    <div className="scoopy-app scoopy-auth-page relative">
      <div className="absolute right-4 top-4">
        <button
          type="button"
          onClick={() => setLocale(locale === 'es' ? 'en' : 'es')}
          className="scoopy-secondary-button px-3 py-2 text-sm"
        >
          {t(`common.language.${locale}`)}
        </button>
      </div>

      <div className="scoopy-auth-card relative p-7 sm:p-9">
        <div className="mb-8 text-center">
          <div className="mb-6 flex items-center justify-center gap-2 text-lg font-bold tracking-tight">
            <span className="scoopy-brand-mark">S</span>
            <span>{t('common.brand')}</span>
          </div>
          <p className="scoopy-eyebrow">{t('products.sectionTitle')}</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight">{t('auth.login.title')}</h1>
          <p className="mt-2 text-sm text-slate-400">{t('auth.login.subtitle')}</p>
        </div>

        <LoginForm onSubmit={handleSubmit} isSubmitting={isLoading} error={error} />
      </div>
    </div>
  )
}
