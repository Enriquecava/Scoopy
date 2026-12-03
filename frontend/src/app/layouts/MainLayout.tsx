import { Link, NavLink, useNavigate } from 'react-router-dom'
import { LogOut } from 'lucide-react'
import { useAuth } from '../providers/AuthProvider'
import { useTranslation } from '../../shared/i18n'
import type { ReactNode } from 'react'

type MainLayoutProps = {
  children: ReactNode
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
          </nav>

          <div className="flex items-center gap-2">
            {role === 'admin' ? (
              <Link to="/admin" className="scoopy-secondary-button px-2 py-2 text-xs md:hidden">
                {t('admin.title')}
              </Link>
            ) : null}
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
      </header>

      <main className="scoopy-main">{children}</main>
    </div>
  )
}
