import { useEffect, useId, useRef } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { FiX } from 'react-icons/fi'
import type { ModalProps } from '@/types/components'

export const Modal = ({
  open,
  onClose,
  title,
  description,
  size = 'md',
  children,
  footer,
  closeLabel = 'Cerrar'
}: ModalProps) => {
  const titleId = useId()
  const descriptionId = useId()
  const dialogRef = useRef<HTMLDivElement | null>(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose
  const prefersReducedMotion = useReducedMotion()

  useEffect(() => {
    if (!open) {
      return
    }

    const previousActiveElement = document.activeElement as HTMLElement | null
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    dialogRef.current?.focus()

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        onCloseRef.current()
      }
    }

    window.addEventListener('keydown', handleKeyDown)

    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      document.body.style.overflow = previousOverflow
      previousActiveElement?.focus()
    }
  }, [open])

  const transitionDuration = prefersReducedMotion ? 0 : 0.18

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="tk-modal-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: transitionDuration }}
          onClick={event => {
            if (event.target === event.currentTarget) {
              onClose()
            }
          }}
        >
          <motion.div
            ref={dialogRef}
            className={`tk-modal tk-modal--${size}`}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            aria-describedby={description ? descriptionId : undefined}
            tabIndex={-1}
            initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 10, scale: 0.98 }}
            animate={prefersReducedMotion ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.98 }}
            transition={{ duration: transitionDuration, ease: [0.2, 0, 0, 1] }}
          >
            <header className="tk-modal__header">
              <div className="tk-modal__heading">
                <h2 id={titleId} className="tk-modal__title">
                  {title}
                </h2>
                {description && (
                  <p id={descriptionId} className="tk-modal__description">
                    {description}
                  </p>
                )}
              </div>

              <button
                type="button"
                className="tk-modal__close"
                onClick={onClose}
                aria-label={closeLabel}
              >
                <FiX aria-hidden="true" />
              </button>
            </header>

            <div className="tk-modal__body">{children}</div>

            {footer && <footer className="tk-modal__footer">{footer}</footer>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
