import { Modal } from '@/components/General/Modal'
import { useTranslate } from '@/store/hooks'
import type { ShortcutsModalProps } from '@/types/workspace'
import { keyboardShortcutsList } from '@/utils/backgrounds'

export const ShortcutsModal = ({ open, onClose }: ShortcutsModalProps) => {
  const { t } = useTranslate()

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('shortcuts.title')}
      description={t('shortcuts.description')}
      closeLabel={t('common.close')}
      size="sm"
    >
      <ul className="tk-shortcuts-list">
        {keyboardShortcutsList.map(shortcut => (
          <li key={shortcut.descriptionKey} className="tk-shortcuts-list__row">
            <span className="tk-shortcuts-list__label">{t(shortcut.descriptionKey)}</span>
            <span className="tk-shortcuts-list__keys">
              {shortcut.keys.map(keyLabel => (
                <kbd key={keyLabel} className="tk-kbd">
                  {keyLabel}
                </kbd>
              ))}
            </span>
          </li>
        ))}
      </ul>
    </Modal>
  )
}
