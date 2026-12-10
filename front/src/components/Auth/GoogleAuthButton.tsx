import { useState } from 'react'
import { FcGoogle } from 'react-icons/fc'
import { toast } from 'react-toastify'
import { Btn } from '@/components/General/Btn'
import { useAppDispatch, useTranslate } from '@/store/hooks'
import { loginWithGoogle } from '@/store/slices/authSlice'
import type { GoogleWindow } from '@/types/auth'
import type { GoogleAuthButtonProps } from '@/types/components'
import { frontendConfig } from '@/utils/env'

const googleScriptUrl = 'https://accounts.google.com/gsi/client'

const ensureGoogleIdentityScript = (): Promise<boolean> => {
  return new Promise(resolve => {
    const win = window as GoogleWindow
    if (win.google?.accounts?.id) {
      resolve(true)
      return
    }

    const existingScript = document.querySelector<HTMLScriptElement>(
      `script[src="${googleScriptUrl}"]`
    )
    if (existingScript) {
      if (existingScript.dataset.loaded === 'true') {
        resolve(Boolean(win.google?.accounts?.id))
        return
      }
      existingScript.addEventListener('load', () => resolve(Boolean(win.google?.accounts?.id)), {
        once: true
      })
      existingScript.addEventListener('error', () => resolve(false), { once: true })
      return
    }

    const scriptElement = document.createElement('script')
    scriptElement.src = googleScriptUrl
    scriptElement.async = true
    scriptElement.defer = true
    scriptElement.onload = () => {
      scriptElement.dataset.loaded = 'true'
      resolve(Boolean(win.google?.accounts?.id))
    }
    scriptElement.onerror = () => {
      scriptElement.remove()
      resolve(false)
    }
    document.head.appendChild(scriptElement)
  })
}

export const GoogleAuthButton = ({ disabled = false, onSuccess }: GoogleAuthButtonProps) => {
  const dispatch = useAppDispatch()
  const { t } = useTranslate()
  const [loadingGoogle, setLoadingGoogle] = useState(false)

  const handleGoogleSignIn = async () => {
    if (!frontendConfig.googleClientId) {
      toast.info(t('auth.login.googleUnavailable'))
      return
    }

    setLoadingGoogle(true)
    const sdkReady = await ensureGoogleIdentityScript()
    const googleAccountsId = (window as GoogleWindow).google?.accounts?.id

    if (!sdkReady || !googleAccountsId) {
      setLoadingGoogle(false)
      toast.error(t('auth.login.googleUnavailable'))
      return
    }

    googleAccountsId.initialize({
      client_id: frontendConfig.googleClientId,
      callback: async response => {
        if (!response.credential) {
          setLoadingGoogle(false)
          toast.error(t('auth.login.googleUnavailable'))
          return
        }

        const resultAction = await dispatch(loginWithGoogle({ idToken: response.credential }))
        setLoadingGoogle(false)

        if (loginWithGoogle.fulfilled.match(resultAction)) {
          toast.success(t('auth.login.success'))
          onSuccess?.()
        } else if (resultAction.payload) {
          toast.error(resultAction.payload)
        }
      }
    })

    googleAccountsId.prompt(notification => {
      if (
        notification.isNotDisplayed() ||
        notification.isSkippedMoment() ||
        notification.isDismissedMoment()
      ) {
        setLoadingGoogle(false)
      }
    })
  }

  return (
    <Btn
      variant="secondary"
      fullWidth
      loading={loadingGoogle}
      disabled={disabled}
      leftIcon={<FcGoogle />}
      onClick={handleGoogleSignIn}
    >
      {t('auth.login.googleButton')}
    </Btn>
  )
}
