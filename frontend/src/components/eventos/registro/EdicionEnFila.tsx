/**
 * Piezas para editar en la misma fila un elemento ya agregado al evento: los botones de la fila (lápiz y caneca) y el
 * formulario que la reemplaza mientras se edita, con «Guardar» y «Cancelar» (la tecla Esc también cancela).
 */
import { Calculator, Check, Pencil, Trash2 } from 'lucide-react'
import type { FormEvent, ReactNode } from 'react'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

interface AccionesFilaProps {
  // Nombre del elemento, para que cada botón se distinga en lectores de pantalla
  nombre: string
  onEditar: () => void
  onQuitar: () => void
  className?: string
}

export function AccionesFila({ nombre, onEditar, onQuitar, className }: AccionesFilaProps) {
  return (
    <span className={cn('flex justify-end gap-1', className)}>
      <Button variant="ghost" size="icon" onClick={onEditar} aria-label={`Editar ${nombre}`} className="size-8 text-muted-foreground">
        <Pencil className="!size-4" />
      </Button>
      <Button variant="ghost" size="icon" onClick={onQuitar} aria-label={`Quitar ${nombre}`} className="size-8 text-muted-foreground">
        <Trash2 className="!size-4" />
      </Button>
    </span>
  )
}

interface EditorEnFilaProps {
  nombre: string
  error: string | null
  // Resultado recalculado con lo que se está escribiendo
  calculo?: ReactNode
  claseCalculo?: string
  onGuardar: () => void
  onCancelar: () => void
  children: ReactNode
}

export function EditorEnFila({ nombre, error, calculo, claseCalculo, onGuardar, onCancelar, children }: EditorEnFilaProps) {
  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault()
    onGuardar()
  }

  return (
    <form
      onSubmit={enviar}
      onKeyDown={(e) => e.key === 'Escape' && onCancelar()}
      noValidate
      aria-label={`Editar ${nombre}`}
      className="flex flex-col gap-3.5 border-l-4 border-primary px-[18px] py-4 text-left"
    >
      <p className="text-sm font-bold break-words">Editando · {nombre}</p>
      <div className="grid items-start gap-3.5 md:grid-cols-4">{children}</div>
      {error && <Alert variant="error">{error}</Alert>}
      {calculo && (
        <div aria-live="polite" className={cn('flex items-center gap-2.5 rounded-[10px] px-3.5 py-2.5 text-[13.5px] font-semibold', claseCalculo)}>
          <Calculator aria-hidden="true" className="size-[17px] shrink-0" />
          {calculo}
        </div>
      )}
      <div className="flex justify-end gap-2">
        <Button variant="secondary" size="sm" onClick={onCancelar}>
          Cancelar
        </Button>
        <Button type="submit" size="sm">
          <Check aria-hidden="true" />
          Guardar
        </Button>
      </div>
    </form>
  )
}
