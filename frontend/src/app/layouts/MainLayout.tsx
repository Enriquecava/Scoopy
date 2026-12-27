import { Link, NavLink, useNavigate } from 'react-router-dom'
import { BarChart3, Bell, House, LogOut, Search, Settings, Shield, Tag } from 'lucide-react'
import { useAuth } from '../providers/AuthProvider'
import { useTranslation } from '../../shared/i18n'
import type { ReactNode } from 'react'

type MainLayoutProps = {
  children: ReactNode
}

function SidebarNavigation({ role }: { role: 'user' | 'admin' | null }) {
  const { t } = useTranslation()

  const linkClassName = ({ isActive }: { isActive: boolean }) =>
    `scoopy-sidebar-link${isActive ? ' is-active' : ''}`

  return (
    <nav aria-label={t('common.mainNavigation')} className="scoopy-sidebar-nav">
      <NavLink to="/home" end className={linkClassName}>
        <House aria-hidden="true" className="h-5 w-5 shrink-0" />
        <span>{t('common.home')}</span>
      </NavLink>
      <button type="button" disabled aria-disabled="true" className="scoopy-sidebar-link is-disabled">
        <Search aria-hidden="true" className="h-5 w-5 shrink-0" />
        <span>{t('common.search')}</span>
      </button>
      <NavLink to="/products" className={linkClassName}>
        <Tag aria-hidden="true" className="h-5 w-5 shrink-0" />
        <span>{t('products.sectionTitle')}</span>
      </NavLink>
      <button type="button" disabled aria-disabled="true" className="scoopy-sidebar-link is-disabled">
        <Bell aria-hidden="true" className="h-5 w-5 shrink-0" />
        <span>{t('common.alerts')}</span>
      </button>
      <button type="button" disabled aria-disabled="true" className="scoopy-sidebar-link is-disabled">
        <BarChart3 aria-hidden="true" className="h-5 w-5 shrink-0" />
        <span>{t('common.reports')}</span>
      </button>
      <button type="button" disabled aria-disabled="true" className="scoopy-sidebar-link is-disabled">
        <Settings aria-hidden="true" className="h-5 w-5 shrink-0" />
        <span>{t('common.settings')}</span>
      </button>
      {role === 'admin' ? (
        <NavLink to="/admin" className={linkClassName}>
          <Shield aria-hidden="true" className="h-5 w-5 shrink-0" />
          <span>{t('admin.title')}</span>
        </NavLink>
      ) : null}
    </nav>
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
        <div className="scoopy-topbar-inner flex items-center justify-between gap-5">
          <Link to="/home" className="flex items-center gap-2 text-lg font-semibold">
            <img src="/logo.png" alt="" className="h-6 w-6 rounded-md object-cover" />
            {t('common.brand')}
          </Link>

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
      </header>

      <div className="scoopy-app-body">
        <aside className="scoopy-sidebar">
          <SidebarNavigation role={role} />
        </aside>
        <main className="scoopy-main">{children}</main>
      </div>
    </div>
  )
}
