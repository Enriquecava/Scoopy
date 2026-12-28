import { Navigate, Route, Routes } from 'react-router-dom'
import type { ReactNode } from 'react'
import { LoaderCircle } from 'lucide-react'
import { LoginPage } from '../features/auth/pages/LoginPage'
import { ProductDetailPage } from '../features/products/pages/ProductDetailPage'
import { ProductsPage } from '../features/products/pages/ProductsPage'
import { HomePage } from '../features/home/pages/HomePage'
import { AdminPage } from '../features/admin/pages/AdminPage'
import { SearchPage } from '../features/search/pages/SearchPage'
import { useTranslation } from '../shared/i18n'
import { MainLayout } from './layouts/MainLayout'
import { useAuth } from './providers/AuthProvider'

function ProtectedRoute({ children }: { children: ReactNode }) {
  const { isAuthenticated, isLoading } = useAuth()
  const { t } = useTranslation()

  if (isLoading) {
    return (
      <div className="scoopy-app flex min-h-screen items-center justify-center">
        <div className="scoopy-panel flex items-center gap-3 px-5 py-4 text-sm text-slate-300">
          <LoaderCircle className="h-5 w-5 animate-spin text-cyan-300" />
          {t('common.loading')}
        </div>
      </div>
    )
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />
  }

  return <>{children}</>
}

export function AppRouter() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        path="/home"
        element={
          <ProtectedRoute>
            <MainLayout>
              <HomePage />
            </MainLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/search"
        element={
          <ProtectedRoute>
            <MainLayout>
              <SearchPage />
            </MainLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/products"
        element={
          <ProtectedRoute>
            <MainLayout>
              <ProductsPage />
            </MainLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/products/:id"
        element={
          <ProtectedRoute>
            <MainLayout>
              <ProductDetailPage />
            </MainLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/admin"
        element={
          <ProtectedRoute>
            <MainLayout>
              <AdminPage />
            </MainLayout>
          </ProtectedRoute>
        }
      />
      <Route path="/" element={<Navigate to="/home" replace />} />
      <Route path="*" element={<Navigate to="/products" replace />} />
    </Routes>
  )
}
