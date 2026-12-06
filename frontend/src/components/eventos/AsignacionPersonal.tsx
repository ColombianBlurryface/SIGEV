/**
 * Personal de un rol asignado a un evento: meseros (HU-28 · RF-35) o cocineros (HU-56 · RF-63). Muestra cuántos hay
 * frente a los que el evento requiere (1 mesero por cada 20 asistentes, HU-21; 2 cocineros por cada 25, HU-22), quiénes
 * son, y el selector para cambiar la asignación. Guardar sincroniza la lista completa de ese rol: los que se desmarcan se
 * quitan y los marcados se agregan; el otro rol no se toca.
 *
 * HU-29 (RF-36) y HU-56: cada persona asignada tiene un estado (por confirmar, confirmado o no puede) que se cambia aquí mismo.
 * Quien «no puede» sigue en la lista pero no cuenta para el estándar: el «X de Y» y las alertas solo suman a los demás.
 * Además queda no disponible para los demás eventos de esa fecha (en el selector sale «No disponible ese día»); en otras fechas sigue disponible.
 */
import { ChefHat, LoaderCircle, Search, UserCheck, UserRound } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { formatearNumero, normalizar } from '@/lib/formato'
import { relacionCocineros, relacionMeseros } from '@/lib/reglasPersonal'
import { cn } from '@/lib/utils'
import { ApiError } from '@/services/api'
import { eventosService } from '@/services/eventosService'
import type { AsignacionPersonal as Asignacion, CandidatoPersonal, EstadoEvento, EstadoPersonaAsignada } from '@/types/evento'
import type { RolPersonal } from '@/types/personal'

// Lo que cambia entre meseros y cocineros: cómo se llaman, la regla que se muestra y los identificadores de la pantalla
const ROLES: Record<RolPersonal, { uno: string; varios: string; Varios: string; regla: string; idBuscador: string }> = {
  mesero: { uno: 'mesero', varios: 'meseros', Varios: 'Meseros', regla: relacionMeseros, idBuscador: 'buscar-asignacion' },
  cocinero: { uno: 'cocinero', varios: 'cocineros', Varios: 'Cocineros', regla: relacionCocineros, idBuscador: 'buscar-asignacion-cocineros' },
}

// Lo que se le dice a la persona después de guardar. Vive en el componente padre porque al guardar el detalle se
// vuelve a cargar y este componente se vuelve a montar: si el mensaje viviera aquí, se perdería.
export interface MensajeAsignacion {
  exito: string
}

interface AsignacionPersonalProps {
  rol: RolPersonal
  eventoId: number
  estadoEvento: EstadoEvento
  asignacion: Asignacion
  mensaje: MensajeAsignacion | null
  onMensaje: (mensaje: MensajeAsignacion | null) => void
  // Se llama después de guardar para que el detalle se vuelva a cargar
  onCambio: () => void
}

const ETIQUETA_ESTADO: Record<EstadoPersonaAsignada, string> = {
  por_confirmar: 'Por confirmar',
  confirmado: 'Confirmado',
  no_puede: 'No puede',
}

const ESTILO_PERSONA: Record<EstadoPersonaAsignada, string> = {
  por_confirmar: 'border-border bg-muted text-muted-foreground',
  confirmado: 'border-transparent bg-success-soft text-success-foreground',
  no_puede: 'border-transparent bg-warning-soft text-warning-foreground',
}

const ESTILO_ESTADO = {
  completo: 'bg-success-soft text-success-foreground',
  deficit: 'bg-warning-soft text-warning-foreground',
  excedente: 'bg-accent text-accent-foreground',
} as const

function etiquetaEstado(a: Asignacion) {
  if (a.estado === 'completo') return 'Completo'
  if (a.estado === 'deficit') return `Faltan ${formatearNumero(a.deficit)}`
  return `Sobran ${formatearNumero(a.excedente)}`
}

export function AsignacionPersonal({ rol, eventoId, estadoEvento, asignacion, mensaje, onMensaje, onCambio }: AsignacionPersonalProps) {
  const { uno, varios, Varios, regla } = ROLES[rol]
  const Icono = rol === 'cocinero' ? ChefHat : UserCheck
  const IconoPersona = rol === 'cocinero' ? ChefHat : UserRound
  const [editando, setEditando] = useState(false)
  // HU-29: la persona cuyo estado se está guardando, y el error del último intento
  const [cambiandoId, setCambiandoId] = useState<number | null>(null)
  const [errorEstado, setErrorEstado] = useState<string | null>(null)
  // A un evento realizado o cancelado ya no se le asigna personal
  const cerrado = estadoEvento === 'realizado' || estadoEvento === 'cancelado'

  async function cambiarEstado(id: number, nombre: string, estado: EstadoPersonaAsignada) {
    setCambiandoId(id)
    setErrorEstado(null)
    onMensaje(null)
    try {
      await eventosService.cambiarEstadoAsignacion(eventoId, rol, id, estado)
      onMensaje({ exito: `${nombre} quedó como «${ETIQUETA_ESTADO[estado]}».` })
      onCambio()
    } catch (err) {
      setErrorEstado(err instanceof ApiError ? err.message : 'No fue posible cambiar el estado.')
    } finally {
      setCambiandoId(null)
    }
  }

  return (
    <section aria-label={`${Varios} asignados`} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <span aria-hidden="true" className="flex size-[26px] items-center justify-center rounded-[7px] bg-accent text-accent-foreground">
          <Icono className="size-[15px]" />
        </span>
        <span className="text-[13.5px] font-bold">{Varios} asignados</span>
        <span aria-label={`${Varios} asignados frente a los requeridos`} className="ml-auto text-[13px] font-bold">
          {formatearNumero(asignacion.total_utiles)} de {formatearNumero(asignacion.requeridos)}
        </span>
        <span className={cn('rounded-full px-2.5 py-0.5 text-xs font-bold', ESTILO_ESTADO[asignacion.estado])}>{etiquetaEstado(asignacion)}</span>
      </div>

      {/* HU-25 (RF-32): Alerta visual explícita de desviación frente al estándar requerido */}
      {asignacion.estado === 'deficit' && (
        <Alert variant="warning">
          <span className="font-semibold">Alerta de personal: </span>
          {asignacion.alerta_personal?.mensaje ||
            `Faltan ${formatearNumero(asignacion.deficit)} ${asignacion.deficit === 1 ? uno : varios} para cumplir con el estándar requerido para este evento (${regla}).`}
        </Alert>
      )}

      {asignacion.estado === 'completo' && (
        <Alert variant="success">
          <span className="font-semibold">Dotación completa: </span>
          {asignacion.alerta_personal?.mensaje ||
            `La asignación de ${varios} cumple con el estándar requerido (${regla}).`}
        </Alert>
      )}

      {asignacion.estado === 'excedente' && (
        <Alert variant="info">
          <span className="font-semibold">Excedente de personal: </span>
          {asignacion.alerta_personal?.mensaje ||
            `Hay ${formatearNumero(asignacion.excedente)} ${asignacion.excedente === 1 ? `${uno} adicional asignado` : `${varios} adicionales asignados`} por encima del estándar requerido.`}
        </Alert>
      )}

      {mensaje && <Alert variant="success">{mensaje.exito}</Alert>}

      {asignacion.asignados.length === 0 ? (
        <p className="rounded-[10px] bg-background px-3 py-3 text-[13.5px] text-subtle">Todavía no hay {varios} asignados a este evento.</p>
      ) : (
        <>
          <p className="text-xs text-muted-foreground" aria-label={rol === 'cocinero' ? 'Resumen de estados de cocineros' : 'Resumen de estados'}>
            {formatearNumero(asignacion.confirmados)} {asignacion.confirmados === 1 ? 'confirmado' : 'confirmados'} ·{' '}
            {formatearNumero(asignacion.por_confirmar)} por confirmar · {formatearNumero(asignacion.no_pueden)} {asignacion.no_pueden === 1 ? 'no puede' : 'no pueden'}
          </p>
          <ul aria-label={`${Varios} asignados al evento`} className="flex flex-col gap-1.5">
            {asignacion.asignados.map((m) => (
              <li key={m.id} className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-[13px]">
                <IconoPersona aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
                <span className={cn('truncate font-semibold', m.estado === 'no_puede' && 'line-through opacity-70')} title={m.nombre_completo}>
                  {m.nombre_completo}
                </span>
                <span className="truncate text-xs text-muted-foreground" title={m.contacto}>
                  {m.contacto}
                </span>
                <span className="ml-auto flex items-center gap-2">
                  <span className={cn('rounded-full border px-2 py-0.5 text-xs font-bold', ESTILO_PERSONA[m.estado])}>{ETIQUETA_ESTADO[m.estado]}</span>
                  {!cerrado && (
                    <select
                      aria-label={`Estado de ${m.nombre_completo}`}
                      value={m.estado}
                      disabled={cambiandoId === m.id}
                      onChange={(e) => cambiarEstado(m.id, m.nombre_completo, e.target.value as EstadoPersonaAsignada)}
                      className="h-8 rounded-[8px] border border-border bg-card px-2 text-xs"
                    >
                      {(Object.keys(ETIQUETA_ESTADO) as EstadoPersonaAsignada[]).map((estado) => (
                        <option key={estado} value={estado}>
                          {ETIQUETA_ESTADO[estado]}
                        </option>
                      ))}
                    </select>
                  )}
                </span>
              </li>
            ))}
          </ul>
          {errorEstado && <Alert variant="error">{errorEstado}</Alert>}
        </>
      )}

      {cerrado ? (
        <p className="text-xs text-muted-foreground">Este evento está {estadoEvento}: ya no se le asigna personal.</p>
      ) : editando ? (
        <EditorAsignacion
          rol={rol}
          eventoId={eventoId}
          requeridos={asignacion.requeridos}
          inicial={asignacion.asignados.map((m) => m.id)}
          onCancelar={() => setEditando(false)}
          onGuardado={(resultado) => {
            setEditando(false)
            onMensaje({
              exito: `Asignación guardada: ${formatearNumero(resultado.total_utiles)} de ${formatearNumero(resultado.requeridos)} ${varios}.`,
            })
            onCambio()
          }}
        />
      ) : (
        <div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => {
              onMensaje(null)
              setEditando(true)
            }}
          >
            {asignacion.asignados.length === 0 ? `Asignar ${varios}` : 'Cambiar asignación'}
          </Button>
        </div>
      )}
    </section>
  )
}

interface EditorProps {
  rol: RolPersonal
  eventoId: number
  requeridos: number
  inicial: number[]
  onCancelar: () => void
  onGuardado: (resultado: Asignacion) => void
}

// Lista del personal de ese rol registrado y activo, con casillas. Quienes ya están en otro evento que se cruza con este
// van bloqueados («Ocupado en…»), y al llegar al número que el evento requiere no se pueden marcar más. Se monta solo al
// abrir la edición.
function EditorAsignacion({ rol, eventoId, requeridos, inicial, onCancelar, onGuardado }: EditorProps) {
  const { uno, varios, Varios, regla, idBuscador } = ROLES[rol]
  const [candidatos, setCandidatos] = useState<CandidatoPersonal[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [marcados, setMarcados] = useState<Set<number>>(() => new Set(inicial))
  const [busqueda, setBusqueda] = useState('')
  const [guardando, setGuardando] = useState(false)
  const [errorServidor, setErrorServidor] = useState<string | null>(null)

  useEffect(() => {
    let activo = true
    eventosService
      .personalDisponible(eventoId, rol)
      .then((r) => {
        if (activo) setCandidatos(r.candidatos)
      })
      .catch((err: unknown) => {
        if (activo) setError(err instanceof ApiError ? err.message : `No fue posible cargar los ${varios}.`)
      })
    return () => {
      activo = false
    }
  }, [eventoId, rol, varios])

  if (error) return <Alert variant="error">{error}</Alert>
  if (candidatos === null) return <p className="text-[13px] text-subtle">Cargando los {varios} registrados…</p>
  if (candidatos.length === 0) {
    return (
      <p className="rounded-[10px] bg-background px-3 py-3 text-[13.5px] text-subtle">
        No hay {varios} registrados. <Link to="/personal" className="font-semibold text-primary underline">Regístralos en Personal</Link> para poder asignarlos.
      </p>
    )
  }

  const termino = normalizar(busqueda.trim())
  const visibles = candidatos.filter((p) => termino === '' || normalizar(`${p.nombre_completo} ${p.contacto}`).includes(termino))
  // Quien está asignado como «no puede» no cuenta para el tope ni para el estándar (HU-29)
  const seleccionados = candidatos.filter((p) => marcados.has(p.id) && p.estado !== 'no_puede').length
  const topeAlcanzado = seleccionados >= requeridos

  function alternar(id: number) {
    setErrorServidor(null)
    setMarcados((prev) => {
      const siguiente = new Set(prev)
      if (siguiente.has(id)) siguiente.delete(id)
      else siguiente.add(id)
      return siguiente
    })
  }

  async function guardar() {
    setGuardando(true)
    setErrorServidor(null)
    try {
      const ids = (candidatos ?? []).filter((p) => marcados.has(p.id)).map((p) => p.id)
      onGuardado(await eventosService.asignarPersonal(eventoId, rol, ids))
    } catch (err) {
      setErrorServidor(err instanceof ApiError ? err.message : 'No fue posible guardar la asignación.')
    } finally {
      setGuardando(false)
    }
  }

  return (
    <div className="flex flex-col gap-3 rounded-[12px] border border-border bg-background p-3">
      <div className="relative">
        <label htmlFor={idBuscador} className="sr-only">
          Buscar {uno} para asignar
        </label>
        <Search aria-hidden="true" className="pointer-events-none absolute top-2.5 left-3 size-4 text-muted-foreground" />
        <Input id={idBuscador} type="search" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder={`Buscar ${uno}`} className="h-10 pl-9 text-[13.5px]" />
      </div>

      <ul aria-label={`${Varios} disponibles para asignar`} className="flex max-h-80 flex-col gap-1 overflow-y-auto pr-1">
        {visibles.length === 0 && <li className="px-1 py-2 text-[13px] text-subtle">Ningún {uno} coincide con la búsqueda.</li>}
        {visibles.map((p) => {
          const marcado = marcados.has(p.id)
          const ocupado = !marcado && p.ocupado_en.length > 0
          const sinCupo = !marcado && topeAlcanzado
          const noPuede = marcado && p.estado === 'no_puede'
          const bloqueado = ocupado || sinCupo
          // Dos motivos para estar bloqueado: se cruza con otro evento, o marcó «No puede» en otro evento de esta misma fecha
          const porCruce = p.ocupado_en.filter((o) => o.motivo !== 'no_puede')
          const porNoPuede = p.ocupado_en.filter((o) => o.motivo === 'no_puede')
          return (
            <li key={p.id}>
              <label className={cn('flex items-center gap-3 rounded-[8px] px-2 py-2', bloqueado ? 'cursor-not-allowed opacity-60' : 'cursor-pointer hover:bg-muted')}>
                <input
                  type="checkbox"
                  checked={marcado}
                  onChange={() => alternar(p.id)}
                  disabled={guardando || bloqueado}
                  className="size-4 accent-[var(--color-primary)]"
                />
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-[13.5px] font-semibold">{p.nombre_completo}</span>
                  <span className="truncate text-xs text-muted-foreground">{p.contacto}</span>
                  {noPuede && <span className="text-xs font-semibold text-warning-foreground">Marcado como «No puede»: no cuenta para el estándar</span>}
                  {ocupado && porNoPuede.length > 0 && (
                    <span className="text-xs font-semibold text-warning-foreground">
                      No disponible ese día: marcado «No puede» en {porNoPuede.map((o) => `«${o.nombre_evento}»`).join(', ')}
                    </span>
                  )}
                  {ocupado && porCruce.length > 0 && (
                    <span className="text-xs font-semibold text-warning-foreground">
                      Ocupado en {porCruce.map((o) => `«${o.nombre_evento}» (${o.horario})`).join(', ')}
                    </span>
                  )}
                </span>
              </label>
            </li>
          )
        })}
      </ul>

      {seleccionados < requeridos ? (
        <Alert variant="warning" className="py-2 text-xs">
          <span className="font-semibold">Insuficiencia de personal: </span>
          Faltan {formatearNumero(requeridos - seleccionados)} {requeridos - seleccionados === 1 ? uno : varios} para cumplir con el estándar ({formatearNumero(seleccionados)} de {formatearNumero(requeridos)} seleccionados).
        </Alert>
      ) : seleccionados === requeridos ? (
        <Alert variant="success" className="py-2 text-xs">
          <span className="font-semibold">Dotación completa: </span>
          Se han seleccionado los {formatearNumero(requeridos)} {varios} requeridos ({regla}).
        </Alert>
      ) : (
        <Alert variant="info" className="py-2 text-xs">
          <span className="font-semibold">Sobrecupo: </span>
          Hay {formatearNumero(seleccionados - requeridos)} {seleccionados - requeridos === 1 ? `${uno} adicional seleccionado` : `${varios} adicionales seleccionados`}.
        </Alert>
      )}

      {errorServidor && <Alert variant="error">{errorServidor}</Alert>}

      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" onClick={guardar} disabled={guardando}>
          {guardando && <LoaderCircle aria-hidden="true" className="animate-spin" />}
          Guardar asignación
        </Button>
        <Button type="button" variant="secondary" size="sm" onClick={onCancelar} disabled={guardando}>
          Cancelar
        </Button>
      </div>
    </div>
  )
}
