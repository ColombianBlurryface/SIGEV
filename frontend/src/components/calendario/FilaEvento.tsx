/**
 * Piezas con las que el calendario dibuja un evento: la etiqueta compacta de las casillas del mes y la fila ancha que usan
 * la Agenda y la lista del día en el celular. El color siempre indica el estado, igual que en la página de Eventos.
 */
import { ChevronRight } from 'lucide-react'
import { BuffetBadge, EstadoBadge } from '@/components/eventos/EstadoBadge'
import { describirEvento, horaBreve, rangoHorario } from '@/lib/calendario'
import { ESTADOS_EVENTO } from '@/lib/estadosEvento'
import { capitalizar, formatearNumero } from '@/lib/formato'
import { cn } from '@/lib/utils'
import type { EventoCalendario } from '@/types/evento'
import type { Ancla } from './Emergente'

export type AbrirEvento = (evento: EventoCalendario, ancla: Ancla) => void

interface PiezaProps {
  evento: EventoCalendario
  resaltado: boolean
  onAbrir: AbrirEvento
}

export function EtiquetaEvento({ evento, resaltado, onAbrir }: PiezaProps) {
  const estado = ESTADOS_EVENTO[evento.estado] ?? ESTADOS_EVENTO.planificacion
  return (
    <button
      type="button"
      data-evento={evento.id}
      title={describirEvento(evento)}
      aria-label={describirEvento(evento)}
      onClick={(e) => {
        e.stopPropagation()
        onAbrir(evento, e.currentTarget.getBoundingClientRect())
      }}
      className={cn(
        'flex w-full min-w-0 cursor-pointer items-stretch gap-1.5 rounded-[7px] py-1 pr-1.5 pl-1 text-left outline-none transition-[filter,transform] hover:brightness-95 focus-visible:ring-[3px] focus-visible:ring-ring motion-safe:hover:-translate-y-px dark:hover:brightness-125',
        estado.clases,
        resaltado && 'ring-2 ring-primary ring-offset-2 ring-offset-card motion-safe:animate-pulse',
      )}
    >
      <span aria-hidden="true" className={cn('w-[3px] shrink-0 rounded-full', estado.punto)} />
      <span className="flex min-w-0 flex-col leading-tight">
        <span className={cn('truncate text-[12.5px] font-bold', evento.estado === 'cancelado' && 'line-through')}>
          {evento.nombre_evento}
        </span>
        <span className="truncate text-[11px] font-semibold opacity-80">{horaBreve(evento.hora_inicio)}</span>
      </span>
    </button>
  )
}

export function FilaEvento({ evento, resaltado, onAbrir }: PiezaProps) {
  const estado = ESTADOS_EVENTO[evento.estado] ?? ESTADOS_EVENTO.planificacion
  return (
    <button
      type="button"
      data-evento={evento.id}
      aria-label={describirEvento(evento)}
      onClick={(e) => onAbrir(evento, e.currentTarget.getBoundingClientRect())}
      className={cn(
        'group flex w-full cursor-pointer items-center gap-3 px-3.5 py-3 text-left outline-none transition-colors hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:ring-inset sm:px-[18px]',
        resaltado && 'bg-accent/60',
      )}
    >
      <span aria-hidden="true" className={cn('w-1 shrink-0 self-stretch rounded-full', estado.punto)} />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className={cn('truncate text-[14.5px] font-bold', evento.estado === 'cancelado' && 'text-muted-foreground line-through')}>
          {evento.nombre_evento}
        </span>
        <span className="text-[12.5px] font-semibold text-subtle">{rangoHorario(evento)}</span>
        <span className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[12.5px] text-muted-foreground">
          {capitalizar(evento.tipo_evento)} · {formatearNumero(evento.asistentes)} asistentes
          {evento.es_modalidad_buffet && <BuffetBadge />}
        </span>
      </span>
      <EstadoBadge estado={evento.estado} className="max-sm:hidden" />
      <ChevronRight
        aria-hidden="true"
        className="size-[18px] shrink-0 text-faint transition-transform motion-safe:group-hover:translate-x-0.5"
      />
    </button>
  )
}

export function EtiquetaLleno({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        'rounded-md bg-warning-soft px-1.5 py-0.5 text-[10.5px] font-bold tracking-wide text-warning-foreground uppercase',
        className,
      )}
    >
      Lleno
    </span>
  )
}
