/**
 * Campos de un requerimiento que comparten el formulario de agregar y la edición en la fila, para que ambos pidan lo mismo
 * y avisen igual: porción de un alimento, unidades por persona de una bebida y valor de una bebida en el evento.
 */
import { FormField } from '@/components/ui/form-field'
import { Input } from '@/components/ui/input'
import { errorPorcionAlimento } from '@/lib/reglasAlimentos'
import { errorPrecioEvento, esUnidadesPorPersonaValida, MENSAJE_UNIDADES_POR_PERSONA } from '@/lib/reglasBebidas'
import { GRAMOS_POR_PERSONA_MAX, PRECIO_MAX } from '@/lib/limites'

interface CampoProps {
  id: string
  valor: string
  onCambio: (valor: string) => void
  disabled?: boolean
  autoFocus?: boolean
}

export function CampoPorcionAlimento({ id, valor, onCambio, unidad, ...resto }: CampoProps & { unidad: string }) {
  const error = errorPorcionAlimento(valor)
  return (
    <FormField id={id} label="Porción por persona" error={error}>
      <div className="relative">
        <Input
          id={id}
          type="number"
          min={1}
          max={GRAMOS_POR_PERSONA_MAX}
          aria-invalid={Boolean(error)}
          step="any"
          inputMode="decimal"
          value={valor}
          onChange={(e) => onCambio(e.target.value)}
          className="pr-14"
          {...resto}
        />
        <span aria-hidden="true" className="pointer-events-none absolute top-3.5 right-3.5 text-sm text-muted-foreground">
          {unidad}
        </span>
      </div>
    </FormField>
  )
}

export function CampoUnidadesPersona({ id, valor, onCambio, etiqueta, ...resto }: CampoProps & { etiqueta: string }) {
  const invalido = valor.trim() !== '' && !esUnidadesPorPersonaValida(valor)
  return (
    <FormField id={id} label={etiqueta} hint="Número entero de 1 a 10" error={invalido ? MENSAJE_UNIDADES_POR_PERSONA : undefined}>
      <Input
        id={id}
        type="text"
        inputMode="numeric"
        maxLength={3}
        value={valor}
        onChange={(e) => onCambio(e.target.value)}
        aria-invalid={invalido}
        aria-describedby={invalido ? `${id}-error` : undefined}
        {...resto}
      />
    </FormField>
  )
}

export function CampoPrecioBebida({ id, valor, onCambio, etiqueta, ...resto }: CampoProps & { etiqueta: string }) {
  const error = errorPrecioEvento(valor)
  return (
    <FormField id={id} label={etiqueta} error={error}>
      <div className="relative">
        <span aria-hidden="true" className="pointer-events-none absolute top-3.5 left-3.5 text-sm text-muted-foreground">
          $
        </span>
        <Input
          id={id}
          type="number"
          min={0}
          max={PRECIO_MAX}
          step="any"
          inputMode="decimal"
          aria-invalid={Boolean(error)}
          value={valor}
          onChange={(e) => onCambio(e.target.value)}
          placeholder="Opcional"
          className="pl-8"
          {...resto}
        />
      </div>
    </FormField>
  )
}

/** Botella y porción de una bebida compartida: vienen del catálogo y no se escriben. */
export function DatoBotella({ volumen, porcion }: { volumen?: string; porcion?: string }) {
  return (
    <div className="flex flex-col gap-2">
      <span className="text-sm font-semibold">Botella / porción</span>
      <span className="flex h-12 items-center rounded-[10px] bg-muted px-3.5 text-[15px] font-semibold text-subtle">
        {volumen && porcion ? `${volumen} ml / ${porcion} ml` : '—'}
      </span>
    </div>
  )
}
