/**
 * Vistas de Semana y Día: una columna por día con las horas a la izquierda. Cada evento ocupa el alto de lo que dura, así se
 * ve de un vistazo cuáles se cruzan. Al pasar el cursor por un espacio libre se marca la hora en la que se crearía el evento.
 */
import { Plus } from 'lucide-react'
import { useEffect, useState, type CSSProperties, type MouseEvent } from 'react'
import { Link } from 'react-router-dom'
import { BuffetBadge, EstadoBadge } from '@/components/eventos/EstadoBadge'
import { buttonVariants } from '@/components/ui/button-variants'
import { Card } from '@/components/ui/card'
import {
  describirEvento, diaCorto, diaLleno, enlaceNuevoEvento, fechaLarga, hora12, horaBreve, horaPermitida, minutoDeInicio, minutoFin, motivoSinCupo, numeroDeDia,
  horaYaPaso, rangoHorario, repartirEnColumnas,
} from '@/lib/calendario'
import { ESTADOS_EVENTO } from '@/lib/estadosEvento'
import { capitalizar, formatearNumero, hoyIso } from '@/lib/formato'
import { cn } from '@/lib/utils'
import type { EventoCalendario } from '@/types/evento'
import type { Ancla } from './Emergente'
import { EtiquetaEvento, EtiquetaLleno, type AbrirEvento } from './FilaEvento'

const ALTO_HORA = 48 // píxeles por hora
const PASO = 30 // minutos: precisión al tocar un espacio libre

interface VistaHorasProps {
  fechas: string[]
  porFecha: Map<string, EventoCalendario[]>
  activos: Map<string, number>
  resaltado: number | null
  onAbrirEvento: AbrirEvento
  onTocarLibre: (fecha: string, hora: string | null, ancla: Ancla) => void
  onVerDia: (fecha: string) => void
}

/** Minutos desde la medianoche, actualizados cada minuto (para la línea de «ahora»). */
function useMinutoActual() {
  const leer = () => new Date().getHours() * 60 + new Date().getMinutes()
  const [minuto, setMinuto] = useState(leer)
  useEffect(() => {
    const reloj = window.setInterval(() => setMinuto(leer()), 60_000)
    return () => window.clearInterval(reloj)
  }, [])
  return minuto
}

const etiquetaHora = (hora: number) =>
  `${horaBreve(`${String(hora % 24).padStart(2, '0')}:00`)}${hora >= 24 ? ' +1' : ''}`

export function VistaHoras({ fechas, porFecha, activos, resaltado, onAbrirEvento, onTocarLibre, onVerDia }: VistaHorasProps) {
  const hoy = hoyIso()
  const ahora = useMinutoActual()
  const [bajoCursor, setBajoCursor] = useState<{ fecha: string; minuto: number } | null>(null)
  const unSoloDia = fechas.length === 1

  const visibles = fechas.flatMap((fecha) => porFecha.get(fecha) ?? [])
  const conHora = visibles.filter((e) => minutoDeInicio(e) !== null)
  // Normalmente de 8 a. m. a medianoche; se alarga solo si algún evento empieza antes o termina al día siguiente
  const desde = Math.min(8, ...conHora.map((e) => Math.floor(minutoDeInicio(e)! / 60)))
  const hasta = Math.max(24, ...conHora.map((e) => Math.ceil(minutoFin(e) / 60)))
  const horas = Array.from({ length: hasta - desde }, (_, i) => desde + i)
  const alto = horas.length * ALTO_HORA
  const posicion = (minuto: number) => ((minuto - desde * 60) / 60) * ALTO_HORA

  const columnas = { gridTemplateColumns: `64px repeat(${fechas.length}, minmax(0, 1fr))` }
  const haySinHora = visibles.length > conHora.length

  const minutoEn = (e: MouseEvent<HTMLDivElement>) => {
    const y = e.clientY - e.currentTarget.getBoundingClientRect().top
    return desde * 60 + Math.max(0, Math.floor((y / ALTO_HORA) * (60 / PASO)) * PASO)
  }

  return (
    <Card className="overflow-hidden rounded-[14px]">
      <div className="overflow-x-auto">
        <div className={cn(!unSoloDia && 'min-w-[760px]')}>
          {/* Encabezado con los días */}
          <div className="grid border-b border-border bg-muted" style={columnas}>
            <span />
            {fechas.map((fecha) => (
              <div key={fecha} className="flex min-w-0 items-center justify-center gap-2 border-l border-border px-1 py-2">
                {unSoloDia ? (
                  <ResumenDelDia fecha={fecha} activos={activos.get(fecha) ?? 0} />
                ) : (
                  <button
                    type="button"
                    aria-label={`Ver el ${fechaLarga(fecha).toLowerCase()}`}
                    aria-current={fecha === hoy ? 'date' : undefined}
                    onClick={() => onVerDia(fecha)}
                    className="flex cursor-pointer items-center gap-1.5 rounded-lg px-1.5 py-0.5 outline-none hover:bg-chip focus-visible:ring-[3px] focus-visible:ring-ring"
                  >
                    <span className="text-xs font-bold text-muted-foreground uppercase">{diaCorto(fecha)}</span>
                    <span
                      className={cn(
                        'flex size-7 items-center justify-center rounded-full font-display text-base font-bold',
                        fecha === hoy && 'bg-primary text-primary-foreground',
                      )}
                    >
                      {numeroDeDia(fecha)}
                    </span>
                  </button>
                )}
                {diaLleno(activos.get(fecha) ?? 0) && <EtiquetaLleno />}
              </div>
            ))}
          </div>

          {/* Eventos antiguos que se guardaron sin hora de inicio */}
          {haySinHora && (
            <div className="grid border-b border-border" style={columnas}>
              <span className="px-2 py-2 text-right text-[11px] font-bold text-muted-foreground">Sin hora</span>
              {fechas.map((fecha) => (
                <div key={fecha} className="flex min-w-0 flex-col gap-1 border-l border-border p-1">
                  {(porFecha.get(fecha) ?? [])
                    .filter((e) => minutoDeInicio(e) === null)
                    .map((evento) => (
                      <EtiquetaEvento
                        key={evento.id}
                        evento={evento}
                        resaltado={evento.id === resaltado}
                        onAbrir={onAbrirEvento}
                      />
                    ))}
                </div>
              ))}
            </div>
          )}

          {/* Rejilla de horas */}
          <div className="grid" style={columnas}>
            <div aria-hidden="true" className="relative" style={{ height: alto }}>
              {horas.map((hora, i) => (
                <span
                  key={hora}
                  className="absolute right-2 text-[11px] font-semibold whitespace-nowrap text-muted-foreground"
                  style={{ top: i * ALTO_HORA + 4 }}
                >
                  {etiquetaHora(hora)}
                </span>
              ))}
            </div>

            {fechas.map((fecha) => {
              const cantidad = activos.get(fecha) ?? 0
              const libre = motivoSinCupo(fecha, cantidad) === null
              const bajo = libre && bajoCursor?.fecha === fecha ? horaPermitida(bajoCursor.minuto) : null
              const guia = bajo && !horaYaPaso(fecha, bajo) ? bajo : null
              return (
                <div
                  key={fecha}
                  data-fecha={fecha}
                  onClick={(e) =>
                    onTocarLibre(fecha, horaPermitida(minutoEn(e)), { top: e.clientY, bottom: e.clientY, left: e.clientX })
                  }
                  // Sobre un evento no se muestra la guía de «crear a esta hora»
                  onMouseMove={(e) =>
                    setBajoCursor((e.target as HTMLElement).closest('button') ? null : { fecha, minuto: minutoEn(e) })
                  }
                  onMouseLeave={() => setBajoCursor(null)}
                  className={cn(
                    'relative min-w-0 cursor-pointer border-l border-border',
                    fecha === hoy && 'bg-accent/25',
                    !libre && 'bg-muted/50',
                  )}
                  style={{
                    height: alto,
                    backgroundImage: `repeating-linear-gradient(to bottom, transparent 0, transparent ${ALTO_HORA - 1}px, var(--border) ${ALTO_HORA - 1}px, var(--border) ${ALTO_HORA}px)`,
                  }}
                >
                  {guia && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-1 flex items-center gap-1 rounded-md border border-dashed border-primary bg-accent px-1.5 text-[11.5px] font-bold text-accent-foreground"
                      style={{ top: posicion(bajoCursor!.minuto), height: ALTO_HORA / 2 }}
                    >
                      <Plus className="size-3.5 shrink-0" />
                      <span className="truncate">{hora12(guia)}</span>
                    </div>
                  )}

                  {repartirEnColumnas(porFecha.get(fecha) ?? []).map(({ evento, columna, columnas: total }) => (
                    <BloqueEvento
                      key={evento.id}
                      evento={evento}
                      amplio={unSoloDia}
                      // En Semana, dos eventos que se cruzan comparten la columna: ahí solo caben el nombre y la hora de inicio
                      estrecho={!unSoloDia && total > 1}
                      resaltado={evento.id === resaltado}
                      onAbrir={onAbrirEvento}
                      estilo={{
                        top: posicion(minutoDeInicio(evento)!) + 1,
                        height: posicion(minutoFin(evento)) - posicion(minutoDeInicio(evento)!) - 3,
                        left: `calc(${(columna * 100) / total}% + 3px)`,
                        width: `calc(${100 / total}% - 6px)`,
                      }}
                    />
                  ))}

                  {fecha === hoy && ahora >= desde * 60 && ahora < hasta * 60 && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 z-10 h-0.5 bg-destructive"
                      style={{ top: posicion(ahora) }}
                    >
                      <span className="absolute -top-[3px] -left-1 size-2 rounded-full bg-destructive" />
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </Card>
  )
}

/** Encabezado de la vista Día: cuántos eventos hay y, si queda cupo, el acceso para crear otro. */
function ResumenDelDia({ fecha, activos }: { fecha: string; activos: number }) {
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-3">
      <span className="text-sm font-bold">
        {activos === 0 ? 'Sin eventos activos' : `${activos} ${activos === 1 ? 'evento activo' : 'eventos activos'}`}
      </span>
      {motivoSinCupo(fecha, activos) === null && (
        <Link to={enlaceNuevoEvento('dia', fecha)} className={buttonVariants({ variant: 'ghost', size: 'sm' })}>
          <Plus aria-hidden="true" />
          Nuevo evento este día
        </Link>
      )}
    </div>
  )
}

interface BloqueProps {
  evento: EventoCalendario
  amplio: boolean
  estrecho: boolean
  resaltado: boolean
  onAbrir: AbrirEvento
  estilo: CSSProperties
}

function BloqueEvento({ evento, amplio, estrecho, resaltado, onAbrir, estilo }: BloqueProps) {
  const estado = ESTADOS_EVENTO[evento.estado] ?? ESTADOS_EVENTO.planificacion
  return (
    <button
      type="button"
      data-evento={evento.id}
      title={describirEvento(evento)}
      aria-label={describirEvento(evento)}
      onClick={(e) => {
        e.stopPropagation()
        // La ficha se abre a la altura del clic: el bloque puede ser más alto que la pantalla
        const caja = e.currentTarget.getBoundingClientRect()
        const y = e.clientY || caja.top
        onAbrir(evento, { top: y, bottom: y, left: e.clientX || caja.left })
      }}
      style={estilo}
      className={cn(
        'absolute flex cursor-pointer items-stretch overflow-hidden rounded-[9px] border border-card text-left shadow-xs outline-none transition-[filter,box-shadow] hover:z-[5] hover:shadow-md hover:brightness-95 focus-visible:ring-[3px] focus-visible:ring-ring dark:hover:brightness-125',
        estrecho ? 'gap-1 p-1' : 'gap-1.5 p-1.5',
        estado.clases,
        resaltado && 'z-[5] ring-2 ring-primary motion-safe:animate-pulse',
      )}
    >
      <span aria-hidden="true" className={cn('w-[3px] shrink-0 rounded-full', estado.punto)} />
      <span className="flex min-w-0 flex-col gap-0.5">
        <span
          className={cn(
            'font-bold break-words',
            estrecho ? 'line-clamp-4 text-[11.5px] leading-tight hyphens-auto' : 'line-clamp-2',
            !estrecho && (amplio ? 'text-[15px]' : 'text-[12.5px] leading-tight'),
            evento.estado === 'cancelado' && 'line-through',
          )}
        >
          {evento.nombre_evento}
        </span>
        <span className={cn('font-semibold opacity-85', amplio ? 'text-[13px]' : 'text-[11px] leading-tight')}>
          {estrecho ? horaBreve(evento.hora_inicio) : rangoHorario(evento)}
        </span>
        {!estrecho && (
          <span className={cn('flex flex-wrap items-center gap-1 opacity-85', amplio ? 'text-[13px]' : 'text-[11px] leading-tight')}>
            {amplio && `${capitalizar(evento.tipo_evento)} · `}
            {formatearNumero(evento.asistentes)} asist.
            {amplio && evento.es_modalidad_buffet && <BuffetBadge />}
          </span>
        )}
        {amplio && <EstadoBadge estado={evento.estado} className="mt-1 self-start border border-border bg-card" />}
      </span>
    </button>
  )
}
