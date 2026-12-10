import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from 'react'
import type { PlanTier } from '@/types/ui'

export type BtnVariant = 'primary' | 'secondary' | 'ghost' | 'danger'

export type BtnSize = 'sm' | 'md' | 'lg'

export interface BtnProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  children: ReactNode
  variant?: BtnVariant
  size?: BtnSize
  loading?: boolean
  fullWidth?: boolean
  leftIcon?: ReactNode
  rightIcon?: ReactNode
}

export type ModalSize = 'sm' | 'md' | 'lg'

export interface ModalProps {
  open: boolean
  onClose: () => void
  title: string
  description?: string
  size?: ModalSize
  children: ReactNode
  footer?: ReactNode
  closeLabel?: string
}

export type LoaderSize = 'sm' | 'md' | 'lg'

export interface LoaderProps {
  size?: LoaderSize
  fullScreen?: boolean
  label?: string
  className?: string
}

export type CardPadding = 'none' | 'sm' | 'md' | 'lg'

export interface CardProps {
  children: ReactNode
  padding?: CardPadding
  elevated?: boolean
  interactive?: boolean
  className?: string
  ariaLabel?: string
}

export interface InputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size'> {
  id: string
  label: string
  helperText?: string
  error?: string
  leftIcon?: ReactNode
  showPasswordToggle?: boolean
  showPasswordLabel?: string
  hidePasswordLabel?: string
}

export type DropdownAlign = 'left' | 'right'

export interface DropdownItem {
  id: string
  label: string
  icon?: ReactNode
  danger?: boolean
  disabled?: boolean
  onSelect: () => void
}

export interface DropdownProps {
  trigger: ReactNode
  triggerAriaLabel: string
  items: DropdownItem[]
  align?: DropdownAlign
  className?: string
}

export type BadgeTone =
  'neutral' | 'brand' | 'success' | 'warning' | 'danger' | 'info' | 'violet' | 'orange'

export type BadgeSize = 'sm' | 'md'

export interface BadgeProps {
  children: ReactNode
  tone?: BadgeTone
  size?: BadgeSize
  className?: string
}

export interface PlanBadgeProps {
  tier: PlanTier
  showUpgradeHint?: boolean
  onUpgradeClick?: () => void
  className?: string
}

export interface EmptyStateProps {
  icon?: ReactNode
  title: string
  description: string
  action?: ReactNode
  className?: string
}

export type ConfirmDialogTone = 'primary' | 'danger'

export interface ConfirmDialogProps {
  open: boolean
  title: string
  description: string
  confirmLabel: string
  cancelLabel: string
  closeLabel?: string
  tone?: ConfirmDialogTone
  loading?: boolean
  onConfirm: () => void
  onCancel: () => void
}

export interface VersionProps {
  className?: string
  prefix?: string
}

export interface RouteGuardProps {
  children: ReactNode
}

export interface AuthShellProps {
  title: string
  subtitle: string
  children: ReactNode
  footer?: ReactNode
}

export interface PasswordRulesProps {
  password: string
}

export interface GoogleAuthButtonProps {
  disabled?: boolean
  onSuccess?: () => void
}
