/**
 * Ficha de un evento del calendario: tipo, fecha, horario y asistentes (HU-36), el estado de su balance logístico (HU-37) y
 * los accesos al balance y a la ventana de detalle.
 */
import { CalendarDays, Clock, Layers, Tag, Users, X } from 'lucide-react'
import { BuffetBadge, EstadoBadge } from '@/components/eventos/EstadoBadge'
import { Button } from '@/components/ui/button'
import { useResumenEvento } from '@/hooks/useResumenEvento'
import { fechaDe, fechaLarga, rangoHorario } from '@/lib/calendario'
import { ESTADOS_EVENTO } from '@/lib/estadosEvento'
import { capitalizar, formatearNumero } from '@/lib/formato'
import { cn } from '@/lib/utils'
import type { EventoCalendario } from '@/types/evento'
import { BalanceFicha } from './BalanceFicha'
import { Emergente, type Ancla } from './Emergente'

interface FichaEventoProps {
  evento: EventoCalendario
  ancla: Ancla
  onCerrar: () => void
  onVerDetalle: () => void
  /** Abre la ventana del balance logístico; `soloFaltantes` la abre filtrada en lo que falta */
  onVerBalance: (soloFaltantes: boolean) => void
}

export function FichaEvento({ evento, ancla, onCerrar, onVerDetalle, onVerBalance }: FichaEventoProps) {
  const { resumen, cargando, error, recargar } = useResumenEvento(evento.id)
  const cancelado = evento.estado === 'cancelado'

  return (
    <Emergente ancla={ancla} etiqueta={`Ficha de ${evento.nombre_evento}`} onCerrar={onCerrar}>
      <div aria-hidden="true" className={cn('h-1.5', ESTADOS_EVENTO[evento.estado]?.punto)} />
      <div className="flex flex-col gap-3.5 p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 flex-col items-start gap-2">
            <EstadoBadge estado={evento.estado} />
            <h2 className="font-display text-lg leading-snug font-bold break-words">{evento.nombre_evento}</h2>
          </div>
          <button
            type="button"
            onClick={onCerrar}
            aria-label="Cerrar ficha"
            className="flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-[10px] text-subtle outline-none hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring"
          >
            <X aria-hidden="true" className="size-[18px]" />
          </button>
        </div>

        <ul className="flex flex-col gap-2 text-sm text-subtle [&_svg]:mt-0.5 [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-muted-foreground">
          <li className="flex gap-2.5">
            <CalendarDays aria-hidden="true" />
            {fechaLarga(fechaDe(evento))}
          </li>
          <li className="flex gap-2.5">
            <Clock aria-hidden="true" />
            <span>
              {rangoHorario(evento)} · {formatearNumero(evento.duracion_horas)} h
            </span>
          </li>
          <li className="flex gap-2.5">
            <Tag aria-hidden="true" />
            {capitalizar(evento.tipo_evento)}
          </li>
          <li className="flex items-center gap-2.5">
            <Users aria-hidden="true" />
            {formatearNumero(evento.asistentes)} asistentes
            {evento.es_modalidad_buffet && <BuffetBadge />}
          </li>
        </ul>

        <BalanceFicha resumen={resumen} cargando={cargando} error={error} onReintentar={recargar} />

        <div className="flex gap-2">
          <Button onClick={onVerDetalle} className="flex-1 px-3">
            Ver detalle
          </Button>
          {/* En un evento cancelado el balance no aplica */}
          {!cancelado && (
            <Button
              variant="secondary"
              className="flex-1 px-3"
              disabled={cargando}
              onClick={() => onVerBalance(resumen?.logistics_status === 'PENDING_RESOURCES')}
            >
              <Layers aria-hidden="true" />
              Ver balance
            </Button>
          )}
        </div>
      </div>
    </Emergente>
  )
}
