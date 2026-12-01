/**
 * Vista de mes. En pantallas medianas y grandes es la cuadrícula con los eventos dentro de cada casilla; en el celular es un
 * mes compacto con puntos de color y, debajo, la lista del día que se toque.
 */
import { Plus } from 'lucide-react'
import { Link } from 'react-router-dom'
import { buttonVariants } from '@/components/ui/button-variants'
import { Card } from '@/components/ui/card'
import {
  compararEventos, DIAS_CORTOS, diaLleno, enlaceNuevoEvento, esFinDeSemana, fechaLarga, mismoMes, motivoSinCupo, numeroDeDia, semanasDelMes,
} from '@/lib/calendario'
import { ESTADOS_EVENTO } from '@/lib/estadosEvento'
import { hoyIso } from '@/lib/formato'
import { cn } from '@/lib/utils'
import type { EventoCalendario } from '@/types/evento'
import type { Ancla } from './Emergente'
import { EtiquetaEvento, EtiquetaLleno, FilaEvento, type AbrirEvento } from './FilaEvento'

// Un día admite 3 eventos activos; solo con cancelados a la vista puede haber más, y esos se resumen en «+N más»
const VISIBLES_POR_CASILLA = 3

/** Los eventos que se dibujan en la casilla: si no caben todos, los activos tienen prioridad sobre los cancelados. */
function visiblesEnCasilla(eventos: EventoCalendario[]) {
  const activosPrimero = [...eventos].sort((a, b) => Number(a.estado === 'cancelado') - Number(b.estado === 'cancelado'))
  return activosPrimero.slice(0, VISIBLES_POR_CASILLA).sort(compararEventos)
}

interface VistaMesProps {
  foco: string
  porFecha: Map<string, EventoCalendario[]>
  activos: Map<string, number>
  resaltado: number | null
  onAbrirEvento: AbrirEvento
  onTocarLibre: (fecha: string, hora: string | null, ancla: Ancla) => void
  onVerDia: (fecha: string) => void
  onElegirDia: (fecha: string) => void
}

export function VistaMes(props: VistaMesProps) {
  return (
    <>
      <div className="hidden md:block">
        <Cuadricula {...props} />
      </div>
      <div className="flex flex-col gap-4 md:hidden">
        <MesCompacto {...props} />
      </div>
    </>
  )
}

function Cuadricula({ foco, porFecha, activos, resaltado, onAbrirEvento, onTocarLibre, onVerDia }: VistaMesProps) {
  const hoy = hoyIso()
  return (
    <Card className="overflow-hidden rounded-[14px]">
      <div className="grid grid-cols-7 border-b border-border bg-muted">
        {DIAS_CORTOS.map((dia) => (
          <span key={dia} className="px-2.5 py-2.5 text-xs font-bold tracking-[0.04em] text-muted-foreground uppercase">
            {dia}
          </span>
        ))}
      </div>

      {semanasDelMes(foco).map((semana) => (
        <div key={semana[0]} className="grid grid-cols-7 border-b border-border last:border-b-0">
          {semana.map((fecha) => {
            const eventos = porFecha.get(fecha) ?? []
            const cantidad = activos.get(fecha) ?? 0
            const delMes = mismoMes(fecha, foco)
            const esHoy = fecha === hoy
            const libre = motivoSinCupo(fecha, cantidad) === null
            const ocultos = eventos.length - VISIBLES_POR_CASILLA
            return (
              <div
                key={fecha}
                data-fecha={fecha}
                // El clic en el espacio libre ofrece crear; con teclado se llega por el número del día o por «Nuevo evento»
                onClick={(e) => onTocarLibre(fecha, null, { top: e.clientY, bottom: e.clientY, left: e.clientX })}
                className={cn(
                  'group relative flex min-h-[116px] min-w-0 cursor-pointer flex-col gap-1 border-r border-border p-1.5 transition-colors last:border-r-0',
                  !delMes ? 'bg-muted/70' : esHoy ? 'bg-accent/40' : esFinDeSemana(fecha) ? 'bg-muted/40' : '',
                  libre ? 'hover:bg-accent/50' : 'hover:bg-muted',
                )}
              >
                <div className="flex items-center justify-between gap-1">
                  <button
                    type="button"
                    aria-label={`Ver el ${fechaLarga(fecha).toLowerCase()}`}
                    aria-current={esHoy ? 'date' : undefined}
                    onClick={(e) => {
                      e.stopPropagation()
                      onVerDia(fecha)
                    }}
                    className={cn(
                      'flex size-7 cursor-pointer items-center justify-center rounded-full text-[13px] font-bold outline-none focus-visible:ring-[3px] focus-visible:ring-ring',
                      esHoy
                        ? 'bg-primary text-primary-foreground'
                        : cn('hover:bg-chip', !delMes ? 'text-faint' : fecha < hoy ? 'text-muted-foreground' : 'text-foreground'),
                    )}
                  >
                    {numeroDeDia(fecha)}
                  </button>
                  {diaLleno(cantidad) ? (
                    <EtiquetaLleno />
                  ) : (
                    libre && (
                      <Plus
                        aria-hidden="true"
                        className="mr-1 size-4 text-primary opacity-0 transition-opacity group-hover:opacity-100"
                      />
                    )
                  )}
                </div>

                <div className={cn('flex min-w-0 flex-col gap-1', !delMes && 'opacity-55')}>
                  {visiblesEnCasilla(eventos).map((evento) => (
                    <EtiquetaEvento
                      key={evento.id}
                      evento={evento}
                      resaltado={evento.id === resaltado}
                      onAbrir={onAbrirEvento}
                    />
                  ))}
                  {ocultos > 0 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        onVerDia(fecha)
                      }}
                      className="cursor-pointer rounded-md px-1.5 text-left text-xs font-bold text-primary outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring"
                    >
                      +{ocultos} más
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      ))}
    </Card>
  )
}

function MesCompacto({ foco, porFecha, activos, resaltado, onAbrirEvento, onElegirDia }: VistaMesProps) {
  const hoy = hoyIso()
  const delDia = porFecha.get(foco) ?? []
  const cantidad = activos.get(foco) ?? 0

  return (
    <>
      <Card className="rounded-[14px] p-2">
        <div className="grid grid-cols-7">
          {DIAS_CORTOS.map((dia) => (
            <span key={dia} className="py-1.5 text-center text-[11px] font-bold text-muted-foreground uppercase">
              {dia}
            </span>
          ))}
          {semanasDelMes(foco)
            .flat()
            .map((fecha) => {
              const eventos = porFecha.get(fecha) ?? []
              const elegido = fecha === foco
              return (
                <button
                  key={fecha}
                  type="button"
                  aria-pressed={elegido}
                  aria-current={fecha === hoy ? 'date' : undefined}
                  aria-label={`${fechaLarga(fecha)}, ${eventos.length} ${eventos.length === 1 ? 'evento' : 'eventos'}`}
                  onClick={() => onElegirDia(fecha)}
                  className="flex h-12 cursor-pointer flex-col items-center gap-1 rounded-[10px] pt-1 outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
                >
                  <span
                    className={cn(
                      'flex size-7 items-center justify-center rounded-full text-[13px] font-bold',
                      elegido
                        ? 'bg-primary text-primary-foreground'
                        : fecha === hoy
                          ? 'bg-accent text-accent-foreground'
                          : !mismoMes(fecha, foco)
                            ? 'text-faint'
                            : fecha < hoy
                              ? 'text-muted-foreground'
                              : 'text-foreground',
                      diaLleno(activos.get(fecha) ?? 0) && !elegido && 'ring-2 ring-warning-foreground/60',
                    )}
                  >
                    {numeroDeDia(fecha)}
                  </span>
                  <span aria-hidden="true" className="flex h-1.5 gap-0.5">
                    {eventos.slice(0, 4).map((e) => (
                      <span key={e.id} className={cn('size-1.5 rounded-full', ESTADOS_EVENTO[e.estado]?.punto)} />
                    ))}
                  </span>
                </button>
              )
            })}
        </div>
      </Card>

      <section aria-label={`Eventos del ${fechaLarga(foco).toLowerCase()}`} className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-display text-lg font-bold">{fechaLarga(foco)}</h2>
          {diaLleno(cantidad) && <EtiquetaLleno />}
        </div>
        <Card className="overflow-hidden rounded-[14px]">
          {delDia.length === 0 ? (
            <p className="px-4 py-7 text-center text-sm text-subtle">No hay eventos este día.</p>
          ) : (
            <ul>
              {delDia.map((evento) => (
                <li key={evento.id} className="border-b border-border last:border-b-0">
                  <FilaEvento evento={evento} resaltado={evento.id === resaltado} onAbrir={onAbrirEvento} />
                </li>
              ))}
            </ul>
          )}
        </Card>
        {motivoSinCupo(foco, cantidad) === null && (
          <Link to={enlaceNuevoEvento('mes', foco)} className={buttonVariants({ variant: 'secondary' })}>
            <Plus aria-hidden="true" />
            Nuevo evento este día
          </Link>
        )}
      </section>
    </>
  )
}
