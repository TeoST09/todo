import type { CardDensity, LanguageCode, PlanTier, TextSize, ThemeMode } from '@/types/ui'

export type UserRole = 'user' | 'admin'

export interface UserProfile {
  id: string
  email: string
  username: string
  fullName: string
  avatarUrl: string | null
  bio: string | null
  timezone: string
  language: LanguageCode
  role: UserRole
  isActive: boolean
  theme: ThemeMode
  cardDensity: CardDensity
  textSize: TextSize
  reduceMotion: boolean
  keyboardShortcutsEnabled: boolean
  onboardingCompleted: boolean
  hasPassword: boolean
  googleLinked: boolean
  createdAt: string
  updatedAt: string
}

export interface AuthProvidersState {
  emailPassword: boolean
  googleEnabled: boolean
}

export interface LoginPayload {
  identifier: string
  password: string
}

export interface RegisterPayload {
  fullName: string
  username: string
  email: string
  password: string
  language?: LanguageCode
  timezone?: string
}

export interface ForgotPasswordPayload {
  email: string
}

export interface ResetPasswordPayload {
  token: string
  newPassword: string
}

export interface GoogleLoginPayload {
  idToken: string
}

export interface AuthResponse {
  user: UserProfile
  accessToken: string
  sessionId: string
  expiresAt: string
}

export interface MessageResponse {
  message: string
}

export interface LogoutResponse {
  loggedOut: boolean
}

export interface ValidationFieldError {
  field: string
  message: string
}

export interface ApiErrorPayload {
  code: string
  message: string
  statusCode?: number
  details?: ValidationFieldError[]
  requiredPlan?: PlanTier
  latestCard?: unknown
}

export interface ApiSuccessEnvelope<TData> {
  ok: true
  data: TData
}

export interface ApiErrorEnvelope {
  ok: false
  error: ApiErrorPayload
}

export interface AuthSliceState {
  user: UserProfile | null
  providers: AuthProvidersState
  providersLoaded: boolean
  providersLoading: boolean
  initialized: boolean
  loading: boolean
  submitting: boolean
  error: string | null
}

export interface GoogleCredentialResponse {
  credential?: string
}

export interface GooglePromptMomentNotification {
  isNotDisplayed: () => boolean
  isSkippedMoment: () => boolean
  isDismissedMoment: () => boolean
}

export interface GoogleAccountsIdApi {
  initialize: (options: {
    client_id: string
    callback: (response: GoogleCredentialResponse) => void
  }) => void
  prompt: (momentListener?: (notification: GooglePromptMomentNotification) => void) => void
  renderButton: (
    parent: HTMLElement,
    options: {
      theme?: 'outline' | 'filled_blue' | 'filled_black'
      size?: 'large' | 'medium' | 'small'
      width?: number
      text?: 'signin_with' | 'signup_with' | 'continue_with'
      locale?: string
    }
  ) => void
}

export interface GoogleWindow extends Window {
  google?: {
    accounts?: {
      id?: GoogleAccountsIdApi
    }
  }
}
