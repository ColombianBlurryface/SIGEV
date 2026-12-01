/**
 * Llamadas a la API de eventos: listar, ver el detalle y registrar.
 */
import type { AsignacionPersonal, EventoDeCalendarioApi, CambioEstadoAsignacion, ComprasCocteles, ComprasIngredientes, EstadoEvento, EstadoPersonaAsignada, CrearEventoResponse, EventStaffDeviationResponse, PersonalDisponible, EventoDetalle, EventoListado, NuevoEvento, ResumenCalendarioEvento } from '@/types/evento'
import type { RolPersonal } from '@/types/personal'
import { apiRequest } from './api'

export const eventosService = {
  listar() {
    return apiRequest<EventoListado[]>('/eventos')
  },

  // HU-36 (RF-45): los eventos de un rango de fechas, con solo los datos para pintarlos en el calendario
  calendario(desde: string, hasta: string) {
    return apiRequest<EventoDeCalendarioApi[]>(`/eventos/calendar?start_date=${desde}&end_date=${hasta}`)
  },

  obtener(id: number) {
    return apiRequest<EventoDetalle>(`/eventos/${id}`)
  },

  // HU-37 (RF-46): tipo, asistentes y estado del balance logístico de un evento, para la ficha del calendario
  resumen(id: number) {
    return apiRequest<ResumenCalendarioEvento>(`/eventos/${id}/summary`)
  },

  // HU-47: ingredientes a comprar de unos platos y unos asistentes, antes de guardar el evento
  calcularCompras(asistentes: number, productos: number[]) {
    return apiRequest<ComprasIngredientes>('/eventos/calcular-compras', { method: 'POST', body: { asistentes, productos } })
  },

  // HU-45: botellas de licor para coctelería a comprar de unos cócteles y unos asistentes, antes de guardar el evento
  calcularComprasCocteles(asistentes: number, productos: { producto_id?: number; coctel_id?: number; porcion_por_persona?: number }[]) {
    return apiRequest<ComprasCocteles>('/eventos/calcular-compras-cocteles', { method: 'POST', body: { asistentes, productos } })
  },

  // HU-28 y HU-56: el personal registrado de un rol frente a un evento (quién ya está asignado y quién está ocupado en otro)
  personalDisponible(eventoId: number, rol: RolPersonal) {
    return apiRequest<PersonalDisponible>(`/eventos/${eventoId}/${rol}s/disponibles`)
  },

  // HU-29 y HU-56: cambia el estado de UNA asignación (por confirmar, confirmado o no puede)
  cambiarEstadoAsignacion(eventoId: number, rol: RolPersonal, personalId: number, estado: EstadoPersonaAsignada) {
    return apiRequest<CambioEstadoAsignacion>(`/eventos/${eventoId}/${rol}s/${personalId}/estado`, { method: 'PATCH', body: { estado } })
  },

  // HU-28 y HU-56: sincroniza el personal de ese rol con la lista enviada (quita a los que no vienen, agrega a los nuevos)
  asignarPersonal(eventoId: number, rol: RolPersonal, personalIds: number[]) {
    return apiRequest<AsignacionPersonal>(`/eventos/${eventoId}/${rol}s`, { method: 'PUT', body: { personal_ids: personalIds } })
  },

  // HU-25 (RF-32): alerta y balance de desviaciones de personal frente al estándar calculado
  desviacionesPersonal(eventoId: number) {
    return apiRequest<EventStaffDeviationResponse>(`/eventos/${eventoId}/desviaciones-personal`)
  },

  crear(evento: NuevoEvento) {
    return apiRequest<CrearEventoResponse>('/eventos', {
      method: 'POST',
      body: { productos: [], servicios_adicionales: [], ...evento },
    })
  },

  actualizar(id: number, evento: NuevoEvento) {
    return apiRequest<CrearEventoResponse>(`/eventos/${id}`, {
      method: 'PUT',
      body: { productos: [], servicios_adicionales: [], ...evento },
    })
  },

  editar(id: number, evento: NuevoEvento) {
    return this.actualizar(id, evento)
  },

  // HU-51 (RF-58): cambiar el estado de un evento (Planificación, Confirmado, Realizado, Cancelado)
  cambiarEstado(id: number, estado: EstadoEvento) {
    return apiRequest<{ mensaje: string; evento: EventoListado }>(`/eventos/${id}/estado`, {
      method: 'PATCH',
      body: { estado },
    })
  },
}
