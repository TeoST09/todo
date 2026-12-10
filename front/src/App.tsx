import { useEffect } from 'react'
import { MotionConfig } from 'framer-motion'
import { useStore } from 'react-redux'
import { ToastContainer } from 'react-toastify'
import { AppRoutes } from '@/Routes'
import { useAppDispatch, useAppSelector } from '@/store/hooks'
import { fetchAuthProviders, fetchCurrentUser, forceSignOut } from '@/store/slices/authSlice'
import { applyUiPreferencesToDocument, syncSystemTheme } from '@/store/slices/uiSlice'
import type { RootState } from '@/types/store'
import { registerUnauthorizedHandler } from '@/utils/api'

export const App = () => {
  const dispatch = useAppDispatch()
  const store = useStore<RootState>()
  const ui = useAppSelector(state => state.ui)
  const initialized = useAppSelector(state => state.auth.initialized)
  const loading = useAppSelector(state => state.auth.loading)
  const providersLoaded = useAppSelector(state => state.auth.providersLoaded)
  const providersLoading = useAppSelector(state => state.auth.providersLoading)

  useEffect(() => {
    applyUiPreferencesToDocument(ui)
  }, [ui])

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return
    }

    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)')
    const handleChange = () => {
      dispatch(syncSystemTheme())
    }

    mediaQuery.addEventListener('change', handleChange)
    return () => {
      mediaQuery.removeEventListener('change', handleChange)
    }
  }, [dispatch])

  useEffect(() => {
    registerUnauthorizedHandler(() => {
      if (store.getState().auth.user) {
        dispatch(forceSignOut())
      }
    })

    return () => {
      registerUnauthorizedHandler(null)
    }
  }, [dispatch, store])

  useEffect(() => {
    if (!initialized && !loading) {
      dispatch(fetchCurrentUser())
    }
  }, [dispatch, initialized, loading])

  useEffect(() => {
    if (!providersLoaded && !providersLoading) {
      dispatch(fetchAuthProviders())
    }
  }, [dispatch, providersLoaded, providersLoading])

  return (
    <MotionConfig reducedMotion={ui.reduceMotion ? 'always' : 'user'}>
      <AppRoutes />
      <ToastContainer
        position="bottom-right"
        autoClose={3500}
        newestOnTop
        closeOnClick
        pauseOnHover
        theme={ui.resolvedTheme}
      />
    </MotionConfig>
  )
}

export default App
