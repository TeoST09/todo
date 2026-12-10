import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { Loader } from '@/components/General/Loader'
import { useAppSelector, useTranslate } from '@/store/hooks'
import type { RouteGuardProps } from '@/types/components'

const ForgotPassword = lazy(() =>
  import('@/views/Auth/ForgotPassword').then(module => ({ default: module.ForgotPassword }))
)
const Login = lazy(() => import('@/views/Auth/Login').then(module => ({ default: module.Login })))
const Register = lazy(() =>
  import('@/views/Auth/Register').then(module => ({ default: module.Register }))
)
const ResetPassword = lazy(() =>
  import('@/views/Auth/ResetPassword').then(module => ({ default: module.ResetPassword }))
)
const HomeIndex = lazy(() =>
  import('@/views/Home/Index').then(module => ({ default: module.HomeIndex }))
)

export const ProtectedRoute = ({ children }: RouteGuardProps) => {
  const user = useAppSelector(state => state.auth.user)
  const initialized = useAppSelector(state => state.auth.initialized)
  const { t } = useTranslate()

  if (!initialized) {
    return <Loader fullScreen label={t('common.loading')} />
  }

  if (!user) {
    return <Navigate to="/login" replace />
  }

  return <>{children}</>
}

export const PublicOnlyRoute = ({ children }: RouteGuardProps) => {
  const user = useAppSelector(state => state.auth.user)
  const initialized = useAppSelector(state => state.auth.initialized)
  const { t } = useTranslate()

  if (!initialized) {
    return <Loader fullScreen label={t('common.loading')} />
  }

  if (user) {
    return <Navigate to="/" replace />
  }

  return <>{children}</>
}

export const AppRoutes = () => {
  const { t } = useTranslate()

  return (
    <Suspense fallback={<Loader fullScreen label={t('common.loading')} />}>
      <Routes>
        <Route
          path="/login"
          element={
            <PublicOnlyRoute>
              <Login />
            </PublicOnlyRoute>
          }
        />
        <Route
          path="/register"
          element={
            <PublicOnlyRoute>
              <Register />
            </PublicOnlyRoute>
          }
        />
        <Route
          path="/forgot-password"
          element={
            <PublicOnlyRoute>
              <ForgotPassword />
            </PublicOnlyRoute>
          }
        />
        <Route
          path="/reset-password"
          element={
            <PublicOnlyRoute>
              <ResetPassword />
            </PublicOnlyRoute>
          }
        />
        <Route
          path="/"
          element={
            <ProtectedRoute>
              <HomeIndex />
            </ProtectedRoute>
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  )
}
