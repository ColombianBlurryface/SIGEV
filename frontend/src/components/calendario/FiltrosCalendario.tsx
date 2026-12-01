/**
 * Filtro por estado (con la misma forma que en Eventos; los puntos de color sirven de leyenda) y el interruptor para ver los
 * eventos cancelados, que al entrar están ocultos. Las cantidades corresponden al periodo que se está viendo.
 */
import { ESTADOS_EVENTO, ORDEN_ESTADOS } from '@/lib/estadosEvento'
import { cn } from '@/lib/utils'
import type { EventoCalendario } from '@/types/evento'
import type { FiltroEstado } from '@/components/eventos/FiltrosEventos'

interface FiltrosCalendarioProps {
  eventosDelPeriodo: EventoCalendario[]
  estado: FiltroEstado
  onEstado: (estado: FiltroEstado) => void
  verCancelados: boolean
  onVerCancelados: (ver: boolean) => void
}

export function FiltrosCalendario({ eventosDelPeriodo, estado, onEstado, verCancelados, onVerCancelados }: FiltrosCalendarioProps) {
  const contar = (valor: string) => eventosDelPeriodo.filter((e) => e.estado === valor).length
  const cancelados = contar('cancelado')
  const opciones: { valor: FiltroEstado; etiqueta: string; cantidad: number }[] = [
    { valor: 'todos', etiqueta: 'Todos', cantidad: eventosDelPeriodo.length - (verCancelados ? 0 : cancelados) },
    ...ORDEN_ESTADOS.filter((e) => e !== 'cancelado' || verCancelados).map((e) => ({
      valor: e,
      etiqueta: ESTADOS_EVENTO[e].etiqueta,
      cantidad: contar(e),
    })),
  ]

  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      {/* En el celular los estados van en una sola fila que se desliza */}
      <div role="group" aria-label="Filtrar por estado" className="flex gap-2 max-sm:w-full max-sm:overflow-x-auto max-sm:p-0.5 max-sm:[scrollbar-width:none] sm:flex-wrap">
        {opciones.map(({ valor, etiqueta, cantidad }) => {
          const activo = valor === estado
          return (
            <button
              key={valor}
              type="button"
              aria-pressed={activo}
              onClick={() => onEstado(valor)}
              className={cn(
                'flex h-[34px] shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-semibold outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring',
                activo
                  ? 'border-foreground bg-foreground text-background dark:border-primary dark:bg-primary dark:text-primary-foreground'
                  : 'border-border bg-card text-subtle hover:bg-muted',
              )}
            >
              {valor !== 'todos' && (
                <span aria-hidden="true" className={cn('size-2 rounded-full ring-1 ring-card', ESTADOS_EVENTO[valor].punto)} />
              )}
              {etiqueta} · {cantidad}
            </button>
          )
        })}
      </div>

      <button
        type="button"
        role="switch"
        aria-checked={verCancelados}
        onClick={() => onVerCancelados(!verCancelados)}
        className="flex cursor-pointer items-center gap-2.5 rounded-full py-1 pr-1 text-[13px] font-semibold text-subtle outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
      >
        <span
          aria-hidden="true"
          className={cn('flex h-5 w-9 items-center rounded-full p-0.5 transition-colors', verCancelados ? 'bg-primary' : 'bg-input')}
        >
          <span className={cn('size-4 rounded-full bg-card shadow transition-transform', verCancelados && 'translate-x-4')} />
        </span>
        Mostrar cancelados ({cancelados})
      </button>
    </div>
  )
}
