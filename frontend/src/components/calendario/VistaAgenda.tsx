/**
 * Vista de agenda: los eventos del mes en una lista agrupada por fecha.
 */
import { CalendarX2 } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { diaCorto, diaLleno, fechaLarga, mesCorto, mesLargo, mismoMes, numeroDeDia } from '@/lib/calendario'
import { hoyIso } from '@/lib/formato'
import { cn } from '@/lib/utils'
import type { EventoCalendario } from '@/types/evento'
import { EtiquetaLleno, FilaEvento, type AbrirEvento } from './FilaEvento'

interface VistaAgendaProps {
  foco: string
  porFecha: Map<string, EventoCalendario[]>
  activos: Map<string, number>
  resaltado: number | null
  onAbrirEvento: AbrirEvento
  onVerDia: (fecha: string) => void
}

export function VistaAgenda({ foco, porFecha, activos, resaltado, onAbrirEvento, onVerDia }: VistaAgendaProps) {
  const hoy = hoyIso()
  const fechas = [...porFecha.keys()].filter((fecha) => mismoMes(fecha, foco))

  if (fechas.length === 0) {
    return (
      <Card className="flex flex-col items-center gap-3 rounded-[14px] px-6 py-14 text-center">
        <span className="flex size-12 items-center justify-center rounded-xl bg-accent text-accent-foreground">
          <CalendarX2 aria-hidden="true" className="size-6" />
        </span>
        <h2 className="text-lg font-bold">No hay eventos en {mesLargo(foco)}</h2>
        <p className="max-w-md text-sm text-muted-foreground">Prueba con otro mes o revisa los filtros.</p>
      </Card>
    )
  }

  return (
    <ol className="flex flex-col gap-3">
      {fechas.map((fecha) => (
        <li key={fecha} className="flex flex-col gap-2 sm:flex-row sm:gap-4">
          <button
            type="button"
            aria-label={`Ver el ${fechaLarga(fecha).toLowerCase()}`}
            aria-current={fecha === hoy ? 'date' : undefined}
            onClick={() => onVerDia(fecha)}
            className={cn(
              'flex shrink-0 cursor-pointer items-center gap-2 rounded-[14px] border px-3 py-2 outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring sm:w-24 sm:flex-col sm:justify-center sm:gap-0',
              fecha === hoy ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card hover:bg-muted',
              fecha < hoy && 'text-muted-foreground',
            )}
          >
            <span className="text-[11px] font-bold tracking-[0.06em] uppercase">{diaCorto(fecha)}</span>
            <span className="font-display text-2xl leading-none font-extrabold sm:my-1">{numeroDeDia(fecha)}</span>
            <span className="text-[11px] font-bold uppercase">{mesCorto(fecha)}</span>
            {diaLleno(activos.get(fecha) ?? 0) && <EtiquetaLleno className="max-sm:ml-auto sm:mt-1.5" />}
          </button>
          <Card className="min-w-0 flex-1 overflow-hidden rounded-[14px]">
            <ul>
              {porFecha.get(fecha)!.map((evento) => (
                <li key={evento.id} className="border-b border-border last:border-b-0">
                  <FilaEvento evento={evento} resaltado={evento.id === resaltado} onAbrir={onAbrirEvento} />
                </li>
              ))}
            </ul>
          </Card>
        </li>
      ))}
    </ol>
  )
}
