/**
 * Tipos de los eventos: lo que se envía al registrarlos y lo que devuelve la API al consultarlos.
 * Los valores numéricos de PostgreSQL (NUMERIC) llegan como texto, por eso varios campos son string.
 */
import type { UnidadReceta } from './recetas'

export const TIPOS_EVENTO = ['Boda', 'Corporativo', 'Quinceañero', 'Gala', 'Cumpleaños', 'Otro'] as const

export type TipoEvento = (typeof TIPOS_EVENTO)[number]

export type EstadoEvento = 'planificacion' | 'confirmado' | 'realizado' | 'cancelado'

export interface Evento {
  id: number
  nombre_evento: string
  fecha_evento: string
  tipo_evento: string
  duracion_horas: string
  // Hora de inicio «HH:MM»; los eventos anteriores a la HU-28 no la tienen (ocupan todo el día)
  hora_inicio: string | null
  asistentes: number
  estado: EstadoEvento
  observaciones_generales: string | null
  creado_en: string
}

export interface ProductoEventoPayload {
  producto_id: number
  porcion_por_persona: number
  componentes_menu?: string
  // Valor unitario escrito en el evento (bebidas). Si no se envía, se usa el del catálogo.
  precio_unitario?: number
}

export interface RequerimientoAdicionalPayload {
  tipo: string
  descripcion: string
  cantidad?: number
  notas?: string
  // Solo para mobiliario: elemento del inventario con el que se relaciona (HU-12)
  producto_id?: number
}

export interface NuevoEvento {
  nombre_evento: string
  fecha_evento: string
  tipo_evento: string
  duracion_horas: number
  hora_inicio?: string
  asistentes: number
  observaciones_generales?: string
  estado?: EstadoEvento
  productos?: ProductoEventoPayload[]
  servicios_adicionales?: RequerimientoAdicionalPayload[]
}

export interface CrearEventoResponse {
  mensaje: string
  evento: Evento
}

export interface EventoListado extends Evento {
  es_modalidad_buffet: boolean
  // Más de 200 asistentes: se avisa que probablemente haya que alquilar mobiliario (RN-03)
  aviso_alquiler: boolean
}

export type ClasificacionProducto = 'alimento' | 'bebida_general' | 'bar_cocteleria' | 'mobiliario'

export interface ProductoCalculado {
  id: number
  producto_id?: number
  nombre: string
  clasificacion: ClasificacionProducto
  porcion_por_persona: string
  cantidad_neta: string
  cantidad_con_margen: string
  unidad_entrega: string
  precio_unitario: string
  costo_estimado: string
  componentes_menu: string | null
}

export interface ServicioAdicional {
  id: number
  tipo: string
  descripcion: string
  cantidad: number | null
  // Horas del servicio (RN-18). El mobiliario y los servicios guardados antes de esta regla no la tienen.
  horas: string | number | null
  tipo_cobro?: 'por_servicio' | 'por_hora' | null
  valor_unitario?: string | number | null
  costo_total?: string | number | null
  notas: string | null
  creado_en: string
  // HU-12: solo en el mobiliario. Se comparan con el stock actual del inventario.
  producto_id: number | null
  disponible_inventario: number | null
  inventario_es_propio: boolean | null
  unidades_propias: number | null
  unidades_alquilar: number | null
}

// RN-03 (HU-12): estado de alquiler que calcula el backend con el umbral de asistentes (P-05)
export interface EstadoAlquiler {
  requiere_alquiler: boolean
  umbral_superado: boolean
  umbral: number
  // El mobiliario pedido no alcanza con el stock propio (aunque no se supere el umbral)
  inventario_insuficiente: boolean
  unidades_alquilar: number
  motivo: string
}

// HU-21 (RF-28, RN-04, RN-12): personal de servicio. Se calcula al consultar el evento, no se guarda.
export interface LogisticaEvento {
  meseros_requeridos: number
  asistentes_por_mesero: number
  relacion_meseros: string
  // HU-22 (RF-29, RN-05): cocineros, una sola regla para todos los eventos (2 por cada 25 asistentes)
  cocineros_requeridos: number
  asistentes_por_grupo_cocina: number
  cocineros_por_grupo: number
  relacion_cocineros: string
}

// HU-47 (RF-55, RN-09, RN-20): ingredientes a comprar, calculados con las recetas de los platos del evento
export interface ItemCompraIngrediente {
  ingrediente_id: number
  ingrediente: string
  // Entero, redondeado hacia arriba, en la unidad de compra del ingrediente
  cantidad_a_comprar: number
  unidad_compra: UnidadReceta
  // Lo mismo sin redondear (1,65 libras) y en gramos, para que el cálculo se pueda comprobar
  cantidad_exacta: number
  gramos_base: number
  gramos_con_margen: number
  // Platos del evento que usan el ingrediente (si son varios, ya viene sumado en un solo total)
  platos: string[]
}

export interface ComprasIngredientes {
  margen_porcentaje: number
  asistentes: number
  items: ItemCompraIngrediente[]
  platos_con_receta: number
  // Platos del evento sin receta: no aportan ingredientes y se avisa
  platos_sin_receta: { producto_id: number; nombre: string }[]
}

// HU-45 (RF-53, RN-09, RN-15, RN-19): Botellas de licor a comprar para cócteles
export interface CompraLicorItem {
  licor_id: number
  nombre_licor: string
  ml_netos: number
  ml_con_margen: number
  volumen_botella_ml: number
  botellas_requeridas: number
  precio_unitario: number
  costo_estimado: number
  cocteles: string[]
}

export interface ComprasCocteles {
  margen_porcentaje: number
  asistentes: number
  items: CompraLicorItem[]
  total_botellas: number
  costo_total_licores: number
  cocteles_con_receta: number
  cocteles_sin_receta: { producto_id?: number; nombre: string }[]
}

export interface ResumenPresupuesto {
  costo_alimentos_bebidas: number
  costo_servicios: number
  costo_total_estimado: number
}

// HU-28 (RF-35) y HU-56 (RF-63): el personal de un rol (meseros o cocineros) asignado al evento
export interface PersonaAsignada {
  id: number
  nombre_completo: string
  contacto: string
  // HU-29 (RF-36): estado de la asignación de esta persona al evento
  estado: EstadoPersonaAsignada
}

export type EstadoPersonaAsignada = 'por_confirmar' | 'confirmado' | 'no_puede'

export type EstadoAsignacion = 'completo' | 'deficit' | 'excedente'

// HU-25 (RF-32): Desviaciones y alertas de personal frente al estándar calculado
export type EstadoDesviacion = 'DEFICIT' | 'OK' | 'SURPLUS'
export type EstadoGlobalDesviacion = 'COMPLIANT' | 'DEFICIT' | 'SURPLUS'

export interface DesviacionRol {
  role: 'WAITERS' | 'COOKS'
  rol: 'mesero' | 'cocinero'
  nombre_rol: string
  required_count: number
  assigned_count: number
  difference: number
  deficit: number
  excedente: number
  status: EstadoDesviacion
  message: string
}

export interface ResumenDesviaciones {
  total_required: number
  total_assigned: number
  total_missing: number
}

export interface AlertaPersonal {
  activa: boolean
  tipo: string
  diferencia: number
  deficit: number
  mensaje: string
}

export interface EventStaffDeviationResponse {
  event_id: number | string
  evento_id: number
  has_deviations: boolean
  overall_status: EstadoGlobalDesviacion
  summary: ResumenDesviaciones
  roles_breakdown: DesviacionRol[]
  alerta_meseros?: AlertaPersonal
}

// Asignación de un rol: cuántos faltan o sobran frente a los requeridos (1 mesero por cada 20; 2 cocineros por cada 25)
export interface AsignacionPersonal {
  evento_id: number
  rol: 'mesero' | 'cocinero'
  // Todos los asignados (incluye a quienes «no pueden»); total_utiles es el que cuenta para el estándar (HU-25)
  total_asignados: number
  total_utiles: number
  por_confirmar: number
  confirmados: number
  no_pueden: number
  requeridos: number
  diferencia: number
  deficit: number
  excedente: number
  estado: EstadoAsignacion
  alerta_personal?: AlertaPersonal
  desviaciones_personal?: EventStaffDeviationResponse
  asignados: PersonaAsignada[]
}

// Una persona registrada frente a UN evento: si ya está asignada y si está ocupada en otro evento que se cruza (HU-28, HU-56)
export interface CandidatoPersonal extends Omit<PersonaAsignada, 'estado'> {
  asignado: boolean
  estado: EstadoPersonaAsignada | null
  // Por qué no se puede asignar a este evento: «cruce» (está en otro evento que se pisa en el tiempo) o «no_puede» (marcó «no puede»
  // en otro evento de esta misma fecha: ese día no está disponible; en las demás fechas sí)
  ocupado_en: { evento_id: number; nombre_evento: string; fecha: string; horario: string; motivo: 'cruce' | 'no_puede' }[]
}

// HU-29 y HU-56: respuesta de cambiar el estado de una asignación
export interface CambioEstadoAsignacion {
  evento_id: number
  personal_id: number
  nombre_completo: string
  rol: 'mesero' | 'cocinero'
  estado: EstadoPersonaAsignada
  asignacion: AsignacionPersonal
}

export interface PersonalDisponible {
  evento_id: number
  requeridos: number
  candidatos: CandidatoPersonal[]
}

export interface EventoDetalle extends EventoListado {
  estado_alquiler: EstadoAlquiler
  resumen_presupuesto?: ResumenPresupuesto
  // HU-21: personal de servicio calculado por el backend al consultar el evento
  logistica: LogisticaEvento
  // HU-47: ingredientes a comprar, calculados por el backend al consultar el evento
  compras_ingredientes: ComprasIngredientes
  compras_cocteles?: ComprasCocteles
  asignacion_meseros: AsignacionPersonal
  asignacion_cocineros: AsignacionPersonal
  desviaciones_personal?: EventStaffDeviationResponse
  productos_calculados: ProductoCalculado[]
  servicios_adicionales: ServicioAdicional[]
}


// Re-exportar tipos del Balance Logístico (Épica 6 · HU-31 a HU-35)
export type * from './balance'

/** Estado del balance logístico en el resumen de un evento (HU-37 · RF-46). */
export type EstadoLogistico = 'COMPLETED' | 'PENDING_RESOURCES' | 'NOT_STARTED' | 'NOT_APPLICABLE'

export interface ResumenCalendarioEvento {
  event_id: string
  title: string
  event_type: string
  guest_count: number
  logistics_status: EstadoLogistico
  // Sin valor cuando el balance no aplica (evento cancelado)
  total_resources: number | null
  missing_resources: number | null
  completion_percentage: number | null
}

/** Un evento tal como lo entrega GET /api/eventos/calendar (HU-36 · RF-45): solo lo necesario para pintarlo. */
export interface EventoDeCalendarioApi {
  id: string
  title: string
  // ISO 8601 con el desfase de Colombia; solo la fecha en los eventos antiguos sin hora de inicio
  start: string
  end: string | null
  all_day: boolean
  status: EstadoEvento
  event_type: string
  guest_count: number
  duration_hours: number
}

/** Los datos de un evento que usan las vistas del calendario (la lista completa de eventos también los trae). */
export type EventoCalendario = Pick<
  EventoListado,
  'id' | 'nombre_evento' | 'fecha_evento' | 'hora_inicio' | 'duracion_horas' | 'tipo_evento' | 'estado' | 'asistentes' | 'es_modalidad_buffet'
>
