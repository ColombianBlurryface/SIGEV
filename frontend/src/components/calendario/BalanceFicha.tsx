/**
 * Estado del balance logístico dentro de la ficha del calendario (HU-37 · RF-46): si está todo cubierto, cuántos recursos
 * faltan y el avance. El color siempre va acompañado de un icono y un texto.
 */
import { Ban, CircleCheck, CircleDashed, RotateCw, TriangleAlert, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import type { EstadoLogistico, ResumenCalendarioEvento } from '@/types/evento'

const ESTADOS: Record<EstadoLogistico, { icono: LucideIcon; texto: string; barra: string }> = {
  COMPLETED: { icono: CircleCheck, texto: 'text-success-foreground', barra: 'bg-success-foreground' },
  PENDING_RESOURCES: { icono: TriangleAlert, texto: 'text-warning-foreground', barra: 'bg-warning-foreground' },
  NOT_STARTED: { icono: CircleDashed, texto: 'text-subtle', barra: 'bg-subtle' },
  NOT_APPLICABLE: { icono: Ban, texto: 'text-subtle', barra: 'bg-subtle' },
}

function describir({ logistics_status, total_resources, missing_resources }: ResumenCalendarioEvento) {
  const total = total_resources ?? 0
  const faltan = missing_resources ?? 0
  const recursos = total === 1 ? 'recurso' : 'recursos'
  switch (logistics_status) {
    case 'COMPLETED':
      return { titulo: 'Todo cubierto', nota: `${total} de ${total} ${recursos} disponibles` }
    case 'PENDING_RESOURCES':
      return { titulo: `${faltan === 1 ? 'Falta' : 'Faltan'} ${faltan} de ${total} ${recursos}`, nota: null }
    case 'NOT_STARTED':
      return { titulo: 'Sin configurar', nota: 'Aún no tiene requerimientos ni personal asignado.' }
    case 'NOT_APPLICABLE':
      return { titulo: 'No aplica', nota: 'El evento está cancelado.' }
  }
}

interface BalanceFichaProps {
  resumen: ResumenCalendarioEvento | null
  cargando: boolean
  error: string | null
  onReintentar: () => void
}

export function BalanceFicha({ resumen, cargando, error, onReintentar }: BalanceFichaProps) {
  let contenido: ReactNode

  if (cargando) {
    contenido = (
      <div className="flex flex-col gap-2.5 py-0.5">
        <span className="sr-only">Consultando el balance…</span>
        <Skeleton className="h-4 w-3/4" />
        <Skeleton className="h-2 w-full" />
      </div>
    )
  } else if (error || !resumen) {
    contenido = (
      <div className="flex flex-col items-start gap-1.5">
        <p className="text-[13px] text-destructive-foreground">{error}</p>
        <button
          type="button"
          onClick={onReintentar}
          className="flex cursor-pointer items-center gap-1.5 rounded-md text-[13px] font-bold text-primary outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring"
        >
          <RotateCw aria-hidden="true" className="size-3.5" />
          Reintentar
        </button>
      </div>
    )
  } else {
    const { icono: Icono, texto, barra } = ESTADOS[resumen.logistics_status]
    const { titulo, nota } = describir(resumen)
    // La barra solo tiene sentido cuando hay un avance que medir
    const conBarra = resumen.logistics_status === 'COMPLETED' || resumen.logistics_status === 'PENDING_RESOURCES'
    const avance = resumen.completion_percentage ?? 0
    contenido = (
      <div className="flex flex-col gap-1.5">
        <p className={cn('flex items-center gap-2 text-sm font-bold', texto)}>
          <Icono aria-hidden="true" className="size-4 shrink-0" />
          {titulo}
        </p>
        {conBarra && (
          <div className="flex items-center gap-2.5">
            <div
              role="progressbar"
              aria-label="Recursos disponibles"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={avance}
              className="h-2 flex-1 overflow-hidden rounded-full bg-chip"
            >
              <div className={cn('h-full rounded-full transition-[width] duration-500', barra)} style={{ width: `${avance}%` }} />
            </div>
            <span className="text-[12.5px] font-bold text-subtle">{avance} %</span>
          </div>
        )}
        {nota && <p className="text-[12.5px] text-muted-foreground">{nota}</p>}
      </div>
    )
  }

  return (
    <section
      aria-label="Balance logístico"
      aria-live="polite"
      className="flex min-h-[86px] flex-col gap-2 rounded-[12px] border border-border bg-muted px-3 py-2.5"
    >
      <h3 className="text-[11px] font-bold tracking-[0.06em] text-muted-foreground uppercase">Balance logístico</h3>
      {contenido}
    </section>
  )
}
