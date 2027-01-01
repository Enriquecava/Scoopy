import { useState } from 'react'
import { Eye, EyeOff, Loader2, Lock, Mail } from 'lucide-react'
import { useTranslation } from '../../../shared/i18n'

type LoginFormProps = {
  onSubmit: (email: string, password: string) => Promise<void>
  isSubmitting: boolean
  error: string | null
}

export function LoginForm({ onSubmit, isSubmitting, error }: LoginFormProps) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const { t } = useTranslation()

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    await onSubmit(email, password)
  }

  return (
    <form onSubmit={handleSubmit} className="w-full space-y-4">
      <div className="scoopy-login-field">
        <label className="sr-only" htmlFor="email">{t('auth.login.emailLabel')}</label>
        <div className="scoopy-field flex items-center gap-3 px-4">
          <Mail className="h-4 w-4 text-cyan-400" />
          <input
            id="email"
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder={t('auth.login.emailPlaceholder')}
            className="w-full bg-transparent text-base outline-none placeholder:text-slate-400"
            required
          />
        </div>
      </div>

      <div className="scoopy-login-field">
        <label className="sr-only" htmlFor="password">{t('auth.login.passwordLabel')}</label>
        <div className="scoopy-field flex items-center gap-3 px-4">
          <Lock className="h-4 w-4 text-cyan-400" />
          <input
            id="password"
            type={showPassword ? 'text' : 'password'}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder={t('auth.login.passwordPlaceholder')}
            className="w-full bg-transparent text-base outline-none placeholder:text-slate-400"
            required
          />
          <button
            type="button"
            className="scoopy-password-toggle"
            onClick={() => setShowPassword((visible) => !visible)}
            aria-label={showPassword ? t('auth.login.hidePassword') : t('auth.login.showPassword')}
            aria-pressed={showPassword}
          >
            {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {error ? <p className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-sm text-rose-300">{error}</p> : null}

      <button
        type="submit"
        disabled={isSubmitting}
        className="scoopy-primary-button scoopy-login-submit w-full px-4"
      >
        {isSubmitting ? (
          <>
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            {t('auth.login.submitting')}
          </>
        ) : (
          t('auth.login.submit')
        )}
      </button>
    </form>
  )
}
