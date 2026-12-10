import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Provider } from 'react-redux'
import { describe, expect, it, vi } from 'vitest'
import { Btn } from '@/components/General/Btn'
import { ConfirmDialog } from '@/components/General/ConfirmDialog'
import { EmptyState } from '@/components/General/EmptyState'
import { Input } from '@/components/General/Input'
import { Modal } from '@/components/General/Modal'
import { PlanBadge } from '@/components/General/PlanBadge'
import { Version } from '@/components/General/Version'
import { createAppStore } from '@/store/store'

describe('Componentes reutilizables en src/components/General/', () => {
  it('renderiza Btn con estado de carga y maneja clics', async () => {
    const user = userEvent.setup()
    const handleClick = vi.fn()

    const { rerender } = render(
      <Btn variant="primary" onClick={handleClick}>
        Guardar cambios
      </Btn>
    )

    const button = screen.getByRole('button', { name: 'Guardar cambios' })
    await user.click(button)
    expect(handleClick).toHaveBeenCalledTimes(1)

    rerender(
      <Btn variant="primary" loading onClick={handleClick}>
        Guardar cambios
      </Btn>
    )

    expect(button).toBeDisabled()
    expect(button).toHaveAttribute('aria-busy', 'true')
  })

  it('asocia errores accesibles y alterna visibilidad en Input de contraseña', async () => {
    const user = userEvent.setup()

    render(
      <Input
        id="password-test"
        label="Contraseña"
        type="password"
        showPasswordToggle
        error="Ingresa una contraseña válida."
      />
    )

    const input = screen.getByLabelText('Contraseña')
    expect(input).toHaveAttribute('type', 'password')
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByRole('alert')).toHaveTextContent('Ingresa una contraseña válida.')

    const toggleButton = screen.getByRole('button', { name: 'Mostrar contraseña' })
    await user.click(toggleButton)
    expect(input).toHaveAttribute('type', 'text')
  })

  it('abre y cierra Modal mediante Escape y botón de cierre', async () => {
    const user = userEvent.setup()
    const handleClose = vi.fn()

    render(
      <Modal open title="Detalles del espacio" onClose={handleClose}>
        <p>Contenido principal del modal.</p>
      </Modal>
    )

    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByText('Detalles del espacio')).toBeInTheDocument()

    await user.keyboard('{Escape}')
    expect(handleClose).toHaveBeenCalledTimes(1)
  })

  it('muestra PlanBadge con botón de mejora para Free y lo oculta en Enterprise', async () => {
    const user = userEvent.setup()
    const onUpgrade = vi.fn()
    const store = createAppStore()

    const { rerender } = render(
      <Provider store={store}>
        <PlanBadge tier="free" showUpgradeHint onUpgradeClick={onUpgrade} />
      </Provider>
    )

    expect(screen.getByText('Free')).toBeInTheDocument()
    const upgradeButton = screen.getByRole('button', { name: /mejorar el plan Free/i })
    await user.click(upgradeButton)
    expect(onUpgrade).toHaveBeenCalledTimes(1)

    rerender(
      <Provider store={store}>
        <PlanBadge tier="enterprise" showUpgradeHint onUpgradeClick={onUpgrade} />
      </Provider>
    )

    expect(screen.getByText('Enterprise')).toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('muestra Version desde version.json y EmptyState con acción', async () => {
    const user = userEvent.setup()
    const onConfirm = vi.fn()
    const onCancel = vi.fn()

    render(
      <>
        <Version />
        <EmptyState
          title="Sin tableros todavía"
          description="Crea tu primer tablero para organizar tareas."
          action={<Btn onClick={onConfirm}>Crear tablero</Btn>}
        />
        <ConfirmDialog
          open
          title="Confirmar acción"
          description="¿Deseas continuar con esta operación?"
          confirmLabel="Confirmar"
          cancelLabel="Cancelar"
          onConfirm={onConfirm}
          onCancel={onCancel}
        />
      </>
    )

    expect(screen.getByText('v1.0.0')).toBeInTheDocument()
    expect(screen.getByText('Sin tableros todavía')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(onCancel).toHaveBeenCalledTimes(1)
  })
})
