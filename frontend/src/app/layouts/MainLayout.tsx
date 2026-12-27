import { Link, NavLink, useNavigate } from 'react-router-dom'
import { LogOut } from 'lucide-react'
import { useAuth } from '../providers/AuthProvider'
import { useTranslation } from '../../shared/i18n'
import type { ReactNode } from 'react'

type MainLayoutProps = {
  children: ReactNode
}

function NavigationItems({ role }: { role: 'user' | 'admin' | null }) {
  const { t } = useTranslation()

  return (
    <>
      <NavLink
        to="/products"
        className={({ isActive }) => `scoopy-nav-link text-sm ${isActive ? 'text-cyan-100' : ''}`}
      >
        {t('products.sectionTitle')}
      </NavLink>
      {role === 'admin' ? (
        <NavLink
          to="/admin"
          className={({ isActive }) => `scoopy-nav-link text-sm ${isActive ? 'text-cyan-100' : ''}`}
        >
          {t('admin.title')}
        </NavLink>
      ) : null}
      <button type="button" disabled aria-disabled="true" className="scoopy-nav-link cursor-not-allowed text-sm opacity-45">
        {t('common.alerts')}
      </button>
      <button type="button" disabled aria-disabled="true" className="scoopy-nav-link cursor-not-allowed text-sm opacity-45">
        {t('common.reports')}
      </button>
      <button type="button" disabled aria-disabled="true" className="scoopy-nav-link cursor-not-allowed text-sm opacity-45">
        {t('common.settings')}
      </button>
    </>
  )
}

export function MainLayout({ children }: MainLayoutProps) {
  const { logout, role } = useAuth()
  const navigate = useNavigate()
  const { locale, setLocale, t } = useTranslation()

  const handleLogout = () => {
    logout()
    navigate('/login', { replace: true })
  }

  return (
    <div className="scoopy-app">
      <header className="scoopy-header">
        <div className="scoopy-header-inner flex items-center justify-between gap-5">
          <Link to="/products" className="flex items-center gap-2 text-lg font-semibold">
            <img src="/logo.png" alt="" className="h-6 w-6 rounded-md object-cover" />
            {t('common.brand')}
          </Link>

          <nav aria-label={t('common.mainNavigation')} className="hidden items-center gap-1 md:flex">
            <NavigationItems role={role} />
          </nav>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setLocale(locale === 'es' ? 'en' : 'es')}
              className="scoopy-secondary-button px-3 py-2 text-sm"
            >
              {t(`common.language.${locale}`)}
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="scoopy-secondary-button flex items-center gap-2 px-3 py-2 text-sm"
            >
              <LogOut className="h-4 w-4" />
              {t('common.logout')}
            </button>
          </div>
        </div>
        <nav aria-label={t('common.mainNavigation')} className="flex gap-1 overflow-x-auto px-4 pb-3 md:hidden">
          <NavigationItems role={role} />
        </nav>
      </header>

      <main className="scoopy-main">{children}</main>
    </div>
  )
}
