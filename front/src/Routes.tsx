import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { Card } from '@/components/General/Card'
import { EmptyState } from '@/components/General/EmptyState'
import { Loader } from '@/components/General/Loader'
import { AppShell } from '@/components/Layout/AppShell'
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
const BoardsIndex = lazy(() =>
  import('@/views/Boards/Index').then(module => ({ default: module.BoardsIndex }))
)
const BoardsShow = lazy(() =>
  import('@/views/Boards/Show').then(module => ({ default: module.BoardsShow }))
)
const WorkspaceMembers = lazy(() =>
  import('@/views/Workspaces/Members').then(module => ({ default: module.WorkspaceMembers }))
)
const WorkspaceSettings = lazy(() =>
  import('@/views/Workspaces/Settings').then(module => ({ default: module.WorkspaceSettings }))
)
const AcceptInvitation = lazy(() =>
  import('@/views/Workspaces/AcceptInvitation').then(module => ({
    default: module.AcceptInvitation
  }))
)
const TemplatesIndex = lazy(() =>
  import('@/views/Templates/Index').then(module => ({ default: module.TemplatesIndex }))
)
const SearchIndex = lazy(() =>
  import('@/views/Search/Index').then(module => ({ default: module.SearchIndex }))
)
const MyCardsIndex = lazy(() =>
  import('@/views/MyCards/Index').then(module => ({ default: module.MyCardsIndex }))
)
const WorkspaceViewsIndex = lazy(() =>
  import('@/views/Workspaces/Views').then(module => ({ default: module.WorkspaceViewsIndex }))
)

const SectionPlaceholder = () => {
  const { t } = useTranslate()
  return (
    <div className="tk-page">
      <Card padding="lg">
        <EmptyState
          title={t('placeholder.sectionTitle')}
          description={t('placeholder.sectionDescription')}
        />
      </Card>
    </div>
  )
}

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
        <Route path="/boards/public/:shareToken" element={<BoardsShow isPublicRoute />} />
        <Route
          path="/boards/public/:shareToken/cards/:cardId"
          element={<BoardsShow isPublicRoute />}
        />
        <Route
          element={
            <ProtectedRoute>
              <AppShell />
            </ProtectedRoute>
          }
        >
          <Route path="/" element={<HomeIndex />} />
          <Route path="/boards" element={<BoardsIndex />} />
          <Route path="/boards/:boardId" element={<BoardsShow />} />
          <Route path="/boards/:boardId/cards/:cardId" element={<BoardsShow />} />
          <Route path="/templates" element={<TemplatesIndex />} />
          <Route path="/workspaces/:workspaceId/members" element={<WorkspaceMembers />} />
          <Route path="/workspaces/:workspaceId/settings" element={<WorkspaceSettings />} />
          <Route path="/workspaces/:workspaceId/views" element={<WorkspaceViewsIndex />} />
          <Route path="/search" element={<SearchIndex />} />
          <Route path="/invitations/accept" element={<AcceptInvitation />} />
          <Route path="/settings" element={<SectionPlaceholder />} />
          <Route path="/settings/profile" element={<SectionPlaceholder />} />
          <Route path="/settings/activity" element={<SectionPlaceholder />} />
          <Route path="/my-cards" element={<MyCardsIndex />} />
          <Route path="/admin" element={<SectionPlaceholder />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  )
}
