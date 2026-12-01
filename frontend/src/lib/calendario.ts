/**
 * Cálculos del calendario de eventos (HU-36 · RF-45): fechas, rejillas de mes y semana, horarios y cupo por día.
 * Las fechas se manejan como texto «AAAA-MM-DD» (así las envía la API); solo se convierten a Date al mediodía local para
 * sumar días, de modo que un evento nunca «salta» de día por la zona horaria.
 */
import { ESTADOS_EVENTO } from './estadosEvento'
import { capitalizar, hoyIso } from './formato'
import {
  calcularFin, de24Horas, ETIQUETA_PERIODO, HORA_INICIO_MAX, HORA_INICIO_MAX_TXT, HORA_INICIO_MIN, HORA_VALIDA, horaActual,
} from './horario'
import { BUFFET_DESDE, fechaMaxima, MAX_EVENTOS_POR_FECHA } from './reglasEvento'
import type { EventoCalendario, EventoDeCalendarioApi } from '@/types/evento'

export type VistaCalendario = 'mes' | 'semana' | 'dia' | 'agenda'

export const VISTAS: { valor: VistaCalendario; etiqueta: string }[] = [
  { valor: 'mes', etiqueta: 'Mes' },
  { valor: 'semana', etiqueta: 'Semana' },
  { valor: 'dia', etiqueta: 'Día' },
  { valor: 'agenda', etiqueta: 'Agenda' },
]

// La semana empieza en lunes
export const DIAS_CORTOS = ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom']

const dos = (n: number) => String(n).padStart(2, '0')

export const aDate = (iso: string) => new Date(`${iso.slice(0, 10)}T12:00:00`)
export const aIso = (fecha: Date) => `${fecha.getFullYear()}-${dos(fecha.getMonth() + 1)}-${dos(fecha.getDate())}`
export const fechaDe = (evento: EventoCalendario) => evento.fecha_evento.slice(0, 10)
export const numeroDeDia = (iso: string) => Number(iso.slice(8, 10))
export const mismoMes = (a: string, b: string) => a.slice(0, 7) === b.slice(0, 7)
export const esFinDeSemana = (iso: string) => [0, 6].includes(aDate(iso).getDay())

export function sumarDias(iso: string, dias: number) {
  const fecha = aDate(iso)
  fecha.setDate(fecha.getDate() + dias)
  return aIso(fecha)
}

/** Mismo día en otro mes; si ese mes es más corto (31 → febrero), queda en su último día. */
export function sumarMeses(iso: string, meses: number) {
  const fecha = aDate(iso)
  const dia = fecha.getDate()
  fecha.setDate(1)
  fecha.setMonth(fecha.getMonth() + meses)
  const ultimo = new Date(fecha.getFullYear(), fecha.getMonth() + 1, 0).getDate()
  fecha.setDate(Math.min(dia, ultimo))
  return aIso(fecha)
}

export const inicioDeSemana = (iso: string) => sumarDias(iso, -((aDate(iso).getDay() + 6) % 7))

export function diasDeSemana(iso: string) {
  const lunes = inicioDeSemana(iso)
  return Array.from({ length: 7 }, (_, i) => sumarDias(lunes, i))
}

/** Las semanas (lunes a domingo) que cubren el mes de la fecha, incluidos los días vecinos que completan la rejilla. */
export function semanasDelMes(iso: string) {
  const mes = iso.slice(0, 7)
  const semanas: string[][] = []
  let lunes = inicioDeSemana(`${mes}-01`)
  do {
    semanas.push(diasDeSemana(lunes))
    lunes = sumarDias(lunes, 7)
  } while (lunes.slice(0, 7) === mes)
  return semanas
}

/** Mueve la fecha un periodo hacia atrás o adelante según la vista: un mes, una semana o un día. */
export function moverPeriodo(iso: string, vista: VistaCalendario, pasos: number) {
  if (vista === 'semana') return sumarDias(iso, pasos * 7)
  if (vista === 'dia') return sumarDias(iso, pasos)
  return sumarMeses(iso, pasos)
}

export function estaEnPeriodo(fecha: string, foco: string, vista: VistaCalendario) {
  if (vista === 'dia') return fecha === foco
  if (vista === 'semana') return inicioDeSemana(fecha) === inicioDeSemana(foco)
  return mismoMes(fecha, foco)
}

// ---------------------------------------------------------------------------------------------------------------------
// Datos del servidor
// ---------------------------------------------------------------------------------------------------------------------

/** Del formato del endpoint al que usan las vistas. La fecha y la hora se toman del texto, sin convertir zonas horarias. */
export const aEventoCalendario = (evento: EventoDeCalendarioApi): EventoCalendario => ({
  id: Number(evento.id),
  nombre_evento: evento.title,
  fecha_evento: evento.start.slice(0, 10),
  hora_inicio: evento.all_day ? null : evento.start.slice(11, 16),
  duracion_horas: String(evento.duration_hours),
  tipo_evento: evento.event_type,
  estado: evento.status,
  asistentes: evento.guest_count,
  es_modalidad_buffet: evento.guest_count >= BUFFET_DESDE,
})

/** Las fechas que se piden al servidor: la rejilla completa del mes, que incluye cualquiera de sus semanas y días. */
export function rangoDelMes(foco: string) {
  const semanas = semanasDelMes(foco)
  return { desde: semanas[0][0], hasta: semanas[semanas.length - 1][6] }
}

// ---------------------------------------------------------------------------------------------------------------------
// Textos de fechas
// ---------------------------------------------------------------------------------------------------------------------

const formato = (opciones: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('es-CO', opciones)
const nombreMes = formato({ month: 'long' })
const nombreMesCorto = formato({ month: 'short' })
const nombreDia = formato({ weekday: 'long' })
const nombreDiaCorto = formato({ weekday: 'short' })

const sinPunto = (texto: string) => texto.replace(/\./g, '')

export const mesLargo = (iso: string) => nombreMes.format(aDate(iso))
export const mesCorto = (iso: string) => sinPunto(nombreMesCorto.format(aDate(iso)))
export const diaCorto = (iso: string) => sinPunto(nombreDiaCorto.format(aDate(iso)))

/** «Sábado 12 de diciembre» */
export const fechaLarga = (iso: string) => `${capitalizar(nombreDia.format(aDate(iso)))} ${numeroDeDia(iso)} de ${mesLargo(iso)}`

/** Título del periodo que se está viendo: «Diciembre 2026», «30 nov – 6 dic 2026», «Sábado 12 de diciembre de 2026». */
export function tituloDePeriodo(foco: string, vista: VistaCalendario) {
  if (vista === 'dia') return `${fechaLarga(foco)} de ${foco.slice(0, 4)}`
  if (vista === 'semana') {
    const dias = diasDeSemana(foco)
    const [primero, ultimo] = [dias[0], dias[6]]
    const inicio = mismoMes(primero, ultimo) ? `${numeroDeDia(primero)}` : `${numeroDeDia(primero)} ${mesCorto(primero)}`
    const anio = primero.slice(0, 4) === ultimo.slice(0, 4) ? '' : ` ${primero.slice(0, 4)}`
    return `${inicio}${anio} – ${numeroDeDia(ultimo)} ${mesCorto(ultimo)} ${ultimo.slice(0, 4)}`
  }
  return `${capitalizar(mesLargo(foco))} ${foco.slice(0, 4)}`
}

// ---------------------------------------------------------------------------------------------------------------------
// Horarios (la hora se guarda en 24 horas y se muestra en a. m./p. m., igual que en el resto del software)
// ---------------------------------------------------------------------------------------------------------------------

/** «19:00» → «7:00 p. m.» */
export function hora12(hora24: string) {
  const { texto, periodo } = de24Horas(hora24)
  return periodo ? `${texto} ${ETIQUETA_PERIODO[periodo]}` : ''
}

/** Versión corta para las casillas del mes: «7 p. m.», «7:30 p. m.» o «Sin hora». */
export const horaBreve = (hora24: string | null) => (hora24 ? hora12(hora24).replace(':00 ', ' ') : 'Sin hora')

/** «7:00 – 11:00 p. m.», «11:00 a. m. – 2:00 p. m.», con «(+1 día)» si termina al día siguiente. */
export function rangoHorario(evento: EventoCalendario) {
  if (!evento.hora_inicio) return 'Sin hora de inicio'
  const fin = calcularFin(evento.hora_inicio, Number(evento.duracion_horas))
  if (!fin) return hora12(evento.hora_inicio)
  const desde = de24Horas(evento.hora_inicio)
  const hasta = de24Horas(fin.hora)
  const inicio = desde.periodo === hasta.periodo && !fin.diaSiguiente ? desde.texto : hora12(evento.hora_inicio)
  return `${inicio} – ${hora12(fin.hora)}${fin.diaSiguiente ? ' (+1 día)' : ''}`
}

/** Minutos desde la medianoche en que empieza el evento, o null si no tiene hora (eventos antiguos). */
export function minutoDeInicio(evento: EventoCalendario) {
  const hora = evento.hora_inicio?.slice(0, 5)
  if (!hora || !HORA_VALIDA.test(hora)) return null
  const [h, m] = hora.split(':').map(Number)
  return h * 60 + m
}

export const minutoFin = (evento: EventoCalendario) => (minutoDeInicio(evento) ?? 0) + Math.round(Number(evento.duracion_horas) * 60)

/** Una hora del día (en minutos) sirve como hora de inicio de un evento nuevo (RN-23): de 8:00 a. m. a 9:00 p. m. */
export function horaPermitida(minutos: number) {
  const hora = `${dos(Math.floor(minutos / 60))}:${dos(minutos % 60)}`
  return minutos < 1440 && hora >= HORA_INICIO_MIN && hora <= HORA_INICIO_MAX ? hora : null
}

// ---------------------------------------------------------------------------------------------------------------------
// Eventos por día y cupo
// ---------------------------------------------------------------------------------------------------------------------

/** Orden dentro del calendario: por fecha y por hora; los que no tienen hora van primero. */
export const compararEventos = (a: EventoCalendario, b: EventoCalendario) =>
  fechaDe(a).localeCompare(fechaDe(b)) || (minutoDeInicio(a) ?? -1) - (minutoDeInicio(b) ?? -1) || a.id - b.id

export function agruparPorFecha(eventos: EventoCalendario[]) {
  const grupos = new Map<string, EventoCalendario[]>()
  for (const evento of [...eventos].sort(compararEventos)) {
    const fecha = fechaDe(evento)
    grupos.set(fecha, [...(grupos.get(fecha) ?? []), evento])
  }
  return grupos
}

/** Cuántos eventos activos (no cancelados) hay en cada fecha. Se calcula con todos los eventos, sin importar los filtros. */
export function contarActivos(eventos: EventoCalendario[]) {
  const conteo = new Map<string, number>()
  for (const evento of eventos) {
    if (evento.estado !== 'cancelado') conteo.set(fechaDe(evento), (conteo.get(fechaDe(evento)) ?? 0) + 1)
  }
  return conteo
}

export const diaLleno = (activos: number) => activos >= MAX_EVENTOS_POR_FECHA

/** Por qué no se puede crear un evento en esa fecha (null si sí se puede). */
export function motivoSinCupo(fecha: string, activos: number) {
  if (fecha < hoyIso()) return 'Esa fecha ya pasó: no se registran eventos en el pasado.'
  if (fecha > fechaMaxima()) return 'Solo se registran eventos hasta 5 años adelante.'
  if (diaLleno(activos)) return `Día lleno: ya tiene ${MAX_EVENTOS_POR_FECHA} eventos activos.`
  if (fecha === hoyIso() && horaActual() > HORA_INICIO_MAX) {
    return `Hoy ya no quedan horas para empezar un evento: se registran hasta las ${HORA_INICIO_MAX_TXT}`
  }
  return null
}

/** Solo puede pasar con la fecha de hoy: la hora elegida ya quedó atrás. */
export const horaYaPaso = (fecha: string, hora: string) => fecha === hoyIso() && hora < horaActual()

/**
 * Reparte en columnas los eventos de un día que se cruzan en el horario, para que en Semana y Día se vean lado a lado.
 * Devuelve, para cada evento, su columna y cuántas columnas tiene el grupo que se cruza.
 */
export function repartirEnColumnas(eventos: EventoCalendario[]) {
  const resultado: { evento: EventoCalendario; columna: number; columnas: number }[] = []
  let grupo: { evento: EventoCalendario; columna: number }[] = []
  let finDeColumnas: number[] = []
  let finDelGrupo = -1

  const cerrarGrupo = () => {
    for (const item of grupo) resultado.push({ ...item, columnas: finDeColumnas.length })
    grupo = []
    finDeColumnas = []
  }

  for (const evento of [...eventos].sort(compararEventos)) {
    const inicio = minutoDeInicio(evento)
    if (inicio === null) continue
    if (inicio >= finDelGrupo) cerrarGrupo()
    const libre = finDeColumnas.findIndex((fin) => fin <= inicio)
    const columna = libre === -1 ? finDeColumnas.length : libre
    finDeColumnas[columna] = minutoFin(evento)
    finDelGrupo = Math.max(finDelGrupo, minutoFin(evento))
    grupo.push({ evento, columna })
  }
  cerrarGrupo()
  return resultado
}

// ---------------------------------------------------------------------------------------------------------------------
// Textos y enlaces
// ---------------------------------------------------------------------------------------------------------------------

/** Nombre completo del evento para los lectores de pantalla y como ayuda al pasar el cursor. */
export const describirEvento = (evento: EventoCalendario) =>
  `${evento.nombre_evento}, ${rangoHorario(evento)}, ${ESTADOS_EVENTO[evento.estado]?.etiqueta ?? evento.estado}`

/**
 * Registro de un evento empezado desde el calendario, con la fecha y la hora ya puestas si se eligieron. El enlace recuerda
 * desde qué vista se salió para volver a ella al guardar o cancelar.
 */
export function enlaceNuevoEvento(vista: VistaCalendario, fecha?: string, hora?: string | null) {
  const parametros = new URLSearchParams({ origen: 'calendario', vista })
  if (fecha) parametros.set('fecha', fecha)
  if (hora) parametros.set('hora', hora)
  return `/eventos/nuevo?${parametros}`
}

/** Con lo que se vuelve al calendario desde «Nuevo evento»: la vista y la fecha a mostrar y, si se guardó, cuál evento. */
export interface RegresoAlCalendario {
  vista: VistaCalendario
  fecha?: string
  eventoId?: number
  aviso?: string
}
