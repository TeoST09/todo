import { Btn } from '@/components/General/Btn'
import { Modal } from '@/components/General/Modal'
import type { ConfirmDialogProps } from '@/types/components'

export const ConfirmDialog = ({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel,
  closeLabel,
  tone = 'primary',
  loading = false,
  onConfirm,
  onCancel
}: ConfirmDialogProps) => {
  return (
    <Modal
      open={open}
      onClose={onCancel}
      title={title}
      size="sm"
      closeLabel={closeLabel}
      footer={
        <div className="tk-confirm-dialog__actions">
          <Btn variant="secondary" onClick={onCancel} disabled={loading}>
            {cancelLabel}
          </Btn>
          <Btn
            variant={tone === 'danger' ? 'danger' : 'primary'}
            onClick={onConfirm}
            loading={loading}
          >
            {confirmLabel}
          </Btn>
        </div>
      }
    >
      <p className="tk-confirm-dialog__description">{description}</p>
    </Modal>
  )
}
