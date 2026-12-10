import { type KeyboardEvent as ReactKeyboardEvent, useEffect, useId, useRef, useState } from 'react'
import type { DropdownProps } from '@/types/components'

export const Dropdown = ({
  trigger,
  triggerAriaLabel,
  items,
  align = 'right',
  className = ''
}: DropdownProps) => {
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement | null>(null)
  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([])
  const menuId = useId()

  useEffect(() => {
    if (!open) {
      return
    }

    const handlePointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false)
      }
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false)
        triggerRef.current?.focus()
      }
    }

    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)

    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open])

  const focusItemAt = (index: number) => {
    const enabledIndices = items
      .map((item, idx) => (item.disabled ? -1 : idx))
      .filter(idx => idx >= 0)

    if (enabledIndices.length === 0) {
      return
    }

    const safeIndex = enabledIndices[(index + enabledIndices.length) % enabledIndices.length]
    itemRefs.current[safeIndex]?.focus()
  }

  const handleMenuKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const currentIndex = itemRefs.current.findIndex(el => el === document.activeElement)
    const enabledIndices = items
      .map((item, idx) => (item.disabled ? -1 : idx))
      .filter(idx => idx >= 0)
    const activeEnabledPos = enabledIndices.indexOf(currentIndex)

    if (event.key === 'ArrowDown') {
      event.preventDefault()
      focusItemAt(activeEnabledPos + 1)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      focusItemAt(activeEnabledPos <= 0 ? enabledIndices.length - 1 : activeEnabledPos - 1)
    } else if (event.key === 'Home') {
      event.preventDefault()
      focusItemAt(0)
    } else if (event.key === 'End') {
      event.preventDefault()
      focusItemAt(enabledIndices.length - 1)
    }
  }

  return (
    <div ref={containerRef} className={['tk-dropdown', className].filter(Boolean).join(' ')}>
      <button
        ref={triggerRef}
        type="button"
        className="tk-dropdown__trigger"
        aria-label={triggerAriaLabel}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen(prev => !prev)}
      >
        {trigger}
      </button>

      {open && (
        <div
          id={menuId}
          role="menu"
          className={`tk-dropdown__menu tk-dropdown__menu--${align}`}
          onKeyDown={handleMenuKeyDown}
        >
          {items.map((item, index) => (
            <button
              key={item.id}
              ref={element => {
                itemRefs.current[index] = element
              }}
              type="button"
              role="menuitem"
              disabled={item.disabled}
              className={['tk-dropdown__item', item.danger ? 'tk-dropdown__item--danger' : '']
                .filter(Boolean)
                .join(' ')}
              onClick={() => {
                setOpen(false)
                item.onSelect()
              }}
            >
              {item.icon && (
                <span className="tk-dropdown__item-icon" aria-hidden="true">
                  {item.icon}
                </span>
              )}
              <span>{item.label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
