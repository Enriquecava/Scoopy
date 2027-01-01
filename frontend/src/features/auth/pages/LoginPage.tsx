import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowDownRight, Baby, House, Sparkles } from 'lucide-react'
import { useAuth } from '../../../app/providers/AuthProvider'
import { useTranslation } from '../../../shared/i18n'
import { LoginForm } from '../components/LoginForm'

const comparisonItems = [
  { name: 'Amazon', price: '10,99 €', mark: 'a', tone: 'amazon' },
  { name: 'Carrefour', price: '12,49 €', mark: '✦', tone: 'carrefour' },
  { name: 'Primor', price: '11,50 €', mark: 'P', tone: 'primor' },
]

export function LoginPage() {
  const navigate = useNavigate()
  const { login, isLoading, error, isAuthenticated } = useAuth()
  const { locale, setLocale, t } = useTranslation()

  useEffect(() => {
    if (isAuthenticated) navigate('/products', { replace: true })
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
    <main className="scoopy-app scoopy-auth-page">
      <div className="scoopy-auth-glow scoopy-auth-glow-top" aria-hidden="true" />
      <div className="scoopy-auth-glow scoopy-auth-glow-bottom" aria-hidden="true" />

      <div className="scoopy-language-switch" role="group" aria-label={t('auth.login.languageLabel')}>
        {(['es', 'en'] as const).map((language) => (
          <button
            key={language}
            type="button"
            onClick={() => setLocale(language)}
            aria-pressed={locale === language}
            className={locale === language ? 'is-active' : ''}
          >
            {t(`common.language.${language}`)}
          </button>
        ))}
      </div>

      <section className="scoopy-auth-shell" aria-label={t('auth.login.title')}>
        <div className="scoopy-auth-form-panel">
          <div className="scoopy-auth-brand" aria-label={t('common.brand')}>
            <div className="scoopy-auth-mascot">
              <img src="/logo-transparent.png" alt="" />
            </div>
            <span>{t('common.brand')}</span>
          </div>

          <div className="scoopy-auth-heading">
            <h1>{t('auth.login.title')}</h1>
            <p>{t('auth.login.subtitle')}</p>
          </div>

          <LoginForm onSubmit={handleSubmit} isSubmitting={isLoading} error={error} />
        </div>

        <div className="scoopy-auth-showcase" aria-hidden="true">
          <h2>{t('auth.login.showcaseTitle')}</h2>
          <div className="scoopy-comparison-card">
            <div className="scoopy-comparison-heading">
              <h3>{t('auth.login.comparisonTitle')}</h3>
              <p>{t('auth.login.comparisonProduct')}</p>
            </div>
            <div className="scoopy-comparison-items">
              {comparisonItems.map((item, index) => (
                <div className={`scoopy-comparison-item ${index === 0 ? 'is-best' : ''}`} key={item.name}>
                  <span className={`scoopy-provider-mark ${item.tone}`}>{item.mark}</span>
                  <span className="scoopy-provider-name">{item.name}</span>
                  <span className="scoopy-provider-price">{item.price}</span>
                </div>
              ))}
            </div>
            <svg className="scoopy-price-chart" viewBox="0 0 520 88" preserveAspectRatio="none">
              <defs>
                <linearGradient id="login-chart-fill" x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0%" stopColor="#00e7f2" stopOpacity=".3" />
                  <stop offset="100%" stopColor="#00e7f2" stopOpacity="0" />
                </linearGradient>
              </defs>
              <path d="M18 37 C64 28 72 22 110 25 S184 52 230 51 S308 35 360 31 S435 17 502 12 V86 H18Z" fill="url(#login-chart-fill)" />
              <path d="M18 37 C64 28 72 22 110 25 S184 52 230 51 S308 35 360 31 S435 17 502 12" fill="none" stroke="#00e7f2" strokeWidth="3" />
              {[ [18,37], [110,25], [230,51], [360,31], [502,12] ].map(([cx, cy]) => <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="5" fill="#00e7f2" />)}
            </svg>
          </div>
          <div className="scoopy-auth-categories">
            <span className="is-active"><Sparkles />{t('auth.login.categoryBeauty')}</span>
            <span><House />{t('auth.login.categoryHome')}</span>
            <span><Baby />{t('auth.login.categoryBaby')}</span>
          </div>
          <div className="scoopy-auth-decoration"><ArrowDownRight /></div>
        </div>
      </section>
    </main>
  )
}
