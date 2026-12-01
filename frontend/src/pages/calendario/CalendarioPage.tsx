/**
 * Calendario de eventos (HU-36 · RF-45): los eventos según su fecha, en vistas de Mes, Semana, Día y Agenda.
 * Al tocar un evento se abre su ficha, con tipo, asistentes y estado del balance logístico (HU-37 · RF-46), y desde ella el
 * balance o el detalle completo; al tocar un espacio libre se ofrece crear un evento en esa fecha.
 */
import { CalendarDays, ChevronLeft, ChevronRight, Plus, RotateCw } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { BuscadorEventos } from '@/components/calendario/BuscadorEventos'
import type { Ancla } from '@/components/calendario/Emergente'
import { FichaEvento } from '@/components/calendario/FichaEvento'
import { FiltrosCalendario } from '@/components/calendario/FiltrosCalendario'
import { NuevoEnFecha } from '@/components/calendario/NuevoEnFecha'
import { ResumenMes } from '@/components/calendario/ResumenMes'
import { VistaAgenda } from '@/components/calendario/VistaAgenda'
import { VistaHoras } from '@/components/calendario/VistaHoras'
import { VistaMes } from '@/components/calendario/VistaMes'
import { DetalleEvento } from '@/components/eventos/DetalleEvento'
import type { FiltroEstado } from '@/components/eventos/FiltrosEventos'
import { ModalBalanceLogistico } from '@/components/eventos/ModalBalanceLogistico'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { buttonVariants } from '@/components/ui/button-variants'
import { Skeleton } from '@/components/ui/skeleton'
import { useCalendario } from '@/hooks/useCalendario'
import { useEventos } from '@/hooks/useEventos'
import {
  agruparPorFecha, contarActivos, diasDeSemana, enlaceNuevoEvento, estaEnPeriodo, fechaDe, moverPeriodo, rangoDelMes,
  tituloDePeriodo, VISTAS, type RegresoAlCalendario, type VistaCalendario,
} from '@/lib/calendario'
import { hoyIso } from '@/lib/formato'
import { cn } from '@/lib/utils'
import type { EventoCalendario } from '@/types/evento'

/** Lo que está abierto encima del calendario: la ficha de un evento o la oferta de crear uno */
type Ventanita =
  | { tipo: 'ficha'; id: number; ancla: Ancla }
  | { tipo: 'nuevo'; fecha: string; hora: string | null; ancla: Ancla }

const NOMBRE_PERIODO: Record<VistaCalendario, string> = { mes: 'Mes', semana: 'Semana', dia: 'Día', agenda: 'Mes' }

export function CalendarioPage() {
  const location = useLocation()
  const navigate = useNavigate()
  // Si se vuelve de «Nuevo evento», se abre la misma vista en la fecha del evento. Se lee una sola vez...
  const [regreso] = useState(() => location.state as RegresoAlCalendario | null)
  const [vista, setVista] = useState<VistaCalendario>(regreso?.vista ?? 'mes')
  const [foco, setFoco] = useState(() => regreso?.fecha ?? hoyIso()) // día de referencia: define el mes, la semana o el día que se ve
  // Del servidor se piden solo las fechas del mes que se está viendo (HU-36 · RF-45)
  const { desde, hasta } = rangoDelMes(foco)
  const { eventos, cargando, primeraCarga, error: errorCalendario, recargar: recargarCalendario } = useCalendario(desde, hasta)
  const [estado, setEstado] = useState<FiltroEstado>('todos')
  const [verCancelados, setVerCancelados] = useState(false)
  const [emergente, setEmergente] = useState<Ventanita | null>(null)
  const [idDetalle, setIdDetalle] = useState<number | null>(null)
  // La lista completa solo hace falta para buscar en cualquier fecha y para la ventana de detalle: se pide cuando se usan
  const [necesitaLista, setNecesitaLista] = useState(false)
  const lista = useEventos(necesitaLista)
  const error = errorCalendario ?? lista.error
  const recargar = () => {
    recargarCalendario()
    if (necesitaLista) lista.recargar()
  }
  const [balance, setBalance] = useState<{ id: number; soloFaltantes: boolean } | null>(null)
  const cerrarBalance = useCallback(() => setBalance(null), [])
  const [resaltado, setResaltado] = useState<number | null>(regreso?.eventoId ?? null)

  // ...y se borra del historial del navegador para que el aviso no vuelva a salir al recargar la página
  useEffect(() => {
    if (regreso) navigate(location.pathname, { replace: true, state: null })
  }, [regreso, location.pathname, navigate])

  const activos = useMemo(() => contarActivos(eventos), [eventos])
  const porFecha = useMemo(
    () =>
      agruparPorFecha(
        eventos.filter((e) => (verCancelados || e.estado !== 'cancelado') && (estado === 'todos' || e.estado === estado)),
      ),
    [eventos, estado, verCancelados],
  )
  const delPeriodo = eventos.filter((e) => estaEnPeriodo(fechaDe(e), foco, vista))

  const eventoDeFicha = emergente?.tipo === 'ficha' ? eventos.find((e) => e.id === emergente.id) : undefined
  const eventoDeDetalle = lista.eventos.find((e) => e.id === idDetalle)

  // El evento recién guardado o encontrado con el buscador se resalta unos segundos y se trae a la vista
  useEffect(() => {
    if (resaltado === null || cargando) return
    const elementos = document.querySelectorAll<HTMLElement>(`[data-evento="${resaltado}"]`)
    ;[...elementos].find((el) => el.offsetParent !== null)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    const reloj = window.setTimeout(() => setResaltado(null), 4000)
    return () => window.clearTimeout(reloj)
  }, [resaltado, cargando])

  const cerrarEmergente = useCallback(() => setEmergente(null), [])
  const abrirEvento = (evento: EventoCalendario, ancla: Ancla) => setEmergente({ tipo: 'ficha', id: evento.id, ancla })
  const tocarLibre = (fecha: string, hora: string | null, ancla: Ancla) => setEmergente({ tipo: 'nuevo', fecha, hora, ancla })
  const verDia = (fecha: string) => {
    setFoco(fecha)
    setVista('dia')
  }

  function irAEvento(evento: EventoCalendario) {
    // Si los filtros lo estaban ocultando, se ajustan para que se vea
    if (evento.estado === 'cancelado') setVerCancelados(true)
    if (estado !== 'todos' && estado !== evento.estado) setEstado('todos')
    setFoco(fechaDe(evento))
    setResaltado(evento.id)
  }

  function cambiarCancelados(ver: boolean) {
    setVerCancelados(ver)
    if (!ver && estado === 'cancelado') setEstado('todos')
  }

  const comunes = { porFecha, activos, resaltado, onAbrirEvento: abrirEvento, onVerDia: verDia }

  return (
    <div className="flex flex-col gap-5">
      {/* En el celular el buscador pasa a una fila propia, debajo del título y el botón */}
      <header className="flex flex-wrap items-center gap-3 sm:items-end">
        <div className="flex flex-1 flex-col gap-1.5">
          <h1 className="font-display text-3xl font-extrabold tracking-tight sm:text-4xl">Calendario</h1>
          <p className="text-[15px] text-subtle max-sm:hidden">Tus eventos según su fecha</p>
        </div>
        <div className="max-sm:order-last max-sm:w-full sm:w-80">
          <BuscadorEventos
            eventos={lista.eventos}
            cargando={lista.cargando}
            onActivar={() => setNecesitaLista(true)}
            onElegir={irAEvento}
          />
        </div>
        <Link to={enlaceNuevoEvento(vista)} className={buttonVariants()}>
          <Plus aria-hidden="true" />
          Nuevo evento
        </Link>
      </header>

      {regreso?.aviso && <Alert variant="success">{regreso.aviso}</Alert>}

      {error && (
        <div className="flex flex-col items-start gap-3">
          <Alert variant="error">{error}</Alert>
          <Button variant="secondary" onClick={recargar}>
            <RotateCw aria-hidden="true" />
            Reintentar
          </Button>
        </div>
      )}

      {primeraCarga ? (
        <div className="flex flex-col gap-4" aria-label="Cargando calendario">
          <div className="grid grid-cols-3 gap-2 sm:gap-4">
            <Skeleton className="h-[104px] rounded-[14px]" />
            <Skeleton className="h-[104px] rounded-[14px]" />
            <Skeleton className="h-[104px] rounded-[14px]" />
          </div>
          <Skeleton className="h-11" />
          <Skeleton className="h-[520px] rounded-[14px]" />
        </div>
      ) : (
        <>
          {/* En el celular el calendario va primero y el resumen al final */}
          <div className="max-md:order-last">
            <ResumenMes eventos={eventos} activos={activos} foco={foco} />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex gap-1">
                <Button
                  variant="secondary"
                  size="icon"
                  aria-label={`${NOMBRE_PERIODO[vista]} anterior`}
                  onClick={() => setFoco(moverPeriodo(foco, vista, -1))}
                >
                  <ChevronLeft aria-hidden="true" />
                </Button>
                <Button
                  variant="secondary"
                  size="icon"
                  aria-label={`${NOMBRE_PERIODO[vista]} siguiente`}
                  onClick={() => setFoco(moverPeriodo(foco, vista, 1))}
                >
                  <ChevronRight aria-hidden="true" />
                </Button>
              </div>
              <Button variant="secondary" className="h-10 max-sm:px-3" onClick={() => setFoco(hoyIso())}>
                <CalendarDays aria-hidden="true" className="max-sm:hidden" />
                Hoy
              </Button>
              <h2 aria-live="polite" className="font-display text-lg font-bold sm:ml-1 sm:text-2xl">
                {tituloDePeriodo(foco, vista)}
              </h2>
            </div>

            <div role="group" aria-label="Vista del calendario" className="flex gap-1 rounded-[12px] border border-border bg-card p-1 max-sm:w-full">
              {VISTAS.map(({ valor, etiqueta }) => (
                <button
                  key={valor}
                  type="button"
                  aria-pressed={vista === valor}
                  onClick={() => setVista(valor)}
                  className={cn(
                    'h-9 cursor-pointer rounded-[9px] px-4 text-[13.5px] font-bold outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring max-sm:flex-1 max-sm:px-2',
                    vista === valor ? 'bg-primary text-primary-foreground' : 'text-subtle hover:bg-muted',
                  )}
                >
                  {etiqueta}
                </button>
              ))}
            </div>
          </div>

          <FiltrosCalendario
            eventosDelPeriodo={delPeriodo}
            estado={estado}
            onEstado={setEstado}
            verCancelados={verCancelados}
            onVerCancelados={cambiarCancelados}
          />

          {/* La clave hace que cada cambio de vista o de periodo entre con una transición suave */}
          <div
            key={`${vista}-${vista === 'dia' ? foco : vista === 'semana' ? diasDeSemana(foco)[0] : foco.slice(0, 7)}`}
            aria-busy={cargando}
            className={cn('min-w-0 transition-opacity motion-safe:animate-aparecer', cargando && 'opacity-60')}
          >
            {vista === 'mes' && <VistaMes {...comunes} foco={foco} onTocarLibre={tocarLibre} onElegirDia={setFoco} />}
            {vista === 'semana' && <VistaHoras {...comunes} fechas={diasDeSemana(foco)} onTocarLibre={tocarLibre} />}
            {vista === 'dia' && <VistaHoras {...comunes} fechas={[foco]} onTocarLibre={tocarLibre} />}
            {vista === 'agenda' && <VistaAgenda {...comunes} foco={foco} />}
          </div>
        </>
      )}

      {emergente?.tipo === 'ficha' && eventoDeFicha && (
        <FichaEvento
          key={eventoDeFicha.id}
          evento={eventoDeFicha}
          ancla={emergente.ancla}
          onCerrar={cerrarEmergente}
          onVerDetalle={() => {
            setNecesitaLista(true)
            setIdDetalle(eventoDeFicha.id)
            setEmergente(null)
          }}
          onVerBalance={(soloFaltantes) => {
            setBalance({ id: eventoDeFicha.id, soloFaltantes })
            setEmergente(null)
          }}
        />
      )}
      {emergente?.tipo === 'nuevo' && (
        <NuevoEnFecha
          vista={vista}
          fecha={emergente.fecha}
          hora={emergente.hora}
          activos={activos.get(emergente.fecha) ?? 0}
          ancla={emergente.ancla}
          onCerrar={cerrarEmergente}
        />
      )}
      {/* Fuera de la página para que desplazarse sobre la ventana no mueva el calendario */}
      {balance &&
        createPortal(
          <ModalBalanceLogistico abierto eventoId={balance.id} soloFaltantesInicial={balance.soloFaltantes} onCerrar={cerrarBalance} />,
          document.body,
        )}
      {eventoDeDetalle && (
        <DetalleEvento key={eventoDeDetalle.id} evento={eventoDeDetalle} onCerrar={() => setIdDetalle(null)} onCambio={recargar} />
      )}
    </div>
  )
}
