/**
 * Horario de un evento (HU-28): la hora de inicio y lo que dura dan la hora en que termina. Se usa para mostrar «18:00 – 22:00»
 * y, en el servidor, para saber si dos eventos se cruzan (si uno termina justo cuando empieza el otro, no).
 */
export const HORA_VALIDA = /^([01]\d|2[0-3]):[0-5]\d$/

/** La hora de este momento en formato de 24 horas («HH:MM»). */
export const horaActual = () => new Date().toTimeString().slice(0, 5)

/** Hora en que termina un evento («18:00» + 4 h → «22:00»), y si cae al día siguiente. null si la hora no es válida. */
export function calcularFin(horaInicio: string, duracionHoras: number): { hora: string; diaSiguiente: boolean } | null {
  if (!HORA_VALIDA.test(horaInicio) || !Number.isFinite(duracionHoras) || duracionHoras <= 0) return null
  const [h, m] = horaInicio.split(':').map(Number)
  const total = h * 60 + m + Math.round(duracionHoras * 60)
  const minutos = total % 1440
  const hora = `${String(Math.floor(minutos / 60)).padStart(2, '0')}:${String(minutos % 60).padStart(2, '0')}`
  return { hora, diaSiguiente: total >= 1440 }
}

/** «18:00 – 22:00», «22:00 – 02:00 (día siguiente)» o null si falta la hora. */
export function describirHorario(horaInicio: string | null | undefined, duracionHoras: number): string | null {
  if (!horaInicio) return null
  const fin = calcularFin(horaInicio, duracionHoras)
  if (!fin) return null
  return `${horaInicio} – ${fin.hora}${fin.diaSiguiente ? ' (día siguiente)' : ''}`
}

// ---------------------------------------------------------------------------------------------------------------------
// Hora en formato de 12 horas (HU-52 · RF-59): «7:30» + «p. m.». La hora se sigue guardando y enviando en formato de
// 24 horas («19:30»), igual que antes: la API y la base de datos no cambian, solo la forma de elegirla.
// ---------------------------------------------------------------------------------------------------------------------

/** a. m. o p. m. ('' = todavía sin elegir) */
export type PeriodoHora = 'am' | 'pm' | ''

export const ETIQUETA_PERIODO: Record<'am' | 'pm', string> = { am: 'a. m.', pm: 'p. m.' }

// RN-23 / RF-61: Horario permitido para el inicio de eventos (8:00 a. m. a 9:00 p. m.)
export const HORA_INICIO_MIN = '08:00'
export const HORA_INICIO_MAX = '21:00'
export const HORA_INICIO_MIN_TXT = '8:00 a. m.'
export const HORA_INICIO_MAX_TXT = '9:00 p. m.'
export const MENSAJE_HORA_INICIO_PERMITIDA = `La hora de inicio debe estar entre las ${HORA_INICIO_MIN_TXT} y las ${HORA_INICIO_MAX_TXT}.`
export const MENSAJE_HORA_PASADA = 'Esa hora ya pasó: para un evento de hoy elige una más tarde.'

/**
 * Valida la hora de inicio del campo. Devuelve la hora en formato de 24 horas si todo está bien,
 * o el mensaje para mostrar junto al campo. 12:00 p. m. es mediodía (12:00) y 12:00 a. m. es medianoche (00:00).
 * RN-23 (RF-61): Solo se aceptan horas de inicio entre las 8:00 a. m. y las 9:00 p. m.
 */
export function validarHora12(texto: string, periodo: PeriodoHora): { hora24: string | null; error: string | null } {
  const t = texto.trim()
  if (!t) return { hora24: null, error: 'Elige la hora de inicio.' }
  const partes = /^(\d{1,2}):(\d{2})$/.exec(t)
  if (!partes) return { hora24: null, error: 'La hora no es válida: escríbela con horas y minutos, por ejemplo 7:30.' }
  const horas = Number(partes[1])
  const minutos = Number(partes[2])
  if (horas < 1 || horas > 12) {
    return { hora24: null, error: 'La hora no es válida: en formato de 12 horas van de 1 a 12 (por ejemplo 7:30, no 13:00).' }
  }
  if (minutos > 59) return { hora24: null, error: 'La hora no es válida: los minutos van de 00 a 59 (por ejemplo 7:30, no 7:75).' }
  if (periodo !== 'am' && periodo !== 'pm') return { hora24: null, error: 'Elige a. m. o p. m.' }
  const h24 = (horas % 12) + (periodo === 'pm' ? 12 : 0)
  const hora24 = `${String(h24).padStart(2, '0')}:${String(minutos).padStart(2, '0')}`

  if (hora24 < HORA_INICIO_MIN || hora24 > HORA_INICIO_MAX) {
    return { hora24: null, error: MENSAJE_HORA_INICIO_PERMITIDA }
  }

  return { hora24, error: null }
}

/** Lo del campo (hora de 12 horas + a. m./p. m.) → «HH:MM» de 24 horas, o '' si todavía no es una hora válida. */
export function a24Horas(texto: string, periodo: PeriodoHora): string {
  return validarHora12(texto, periodo).hora24 ?? ''
}

/** «19:30» (o «19:30:00») → { texto: '7:30', periodo: 'pm' } para mostrarla en el campo. Vacío si no hay una hora válida. */
export function de24Horas(hora24: string | null | undefined): { texto: string; periodo: PeriodoHora } {
  const partes = /^([01]\d|2[0-3]):([0-5]\d)/.exec(hora24 ?? '')
  if (!partes) return { texto: '', periodo: '' }
  const h24 = Number(partes[1])
  return { texto: `${h24 % 12 || 12}:${partes[2]}`, periodo: h24 >= 12 ? 'pm' : 'am' }
}

// ---------------------------------------------------------------------------------------------------------------------
// Rueda para elegir la hora, como al poner una alarma: solo ofrece horas dentro del horario permitido (HU-54 · RN-23).
// ---------------------------------------------------------------------------------------------------------------------

export interface HoraElegida {
  hora: number // de 1 a 12
  minuto: number
  periodo: 'am' | 'pm'
}

export const MINUTOS_SELECTOR = [0, 15, 30, 45]

/** Hora en la que abre la rueda cuando el campo todavía está vacío. */
export const HORA_SUGERIDA: HoraElegida = { hora: 12, minuto: 0, periodo: 'pm' }

export const textoDeHora = ({ hora, minuto }: Pick<HoraElegida, 'hora' | 'minuto'>) => `${hora}:${String(minuto).padStart(2, '0')}`

function dentroDelHorario({ hora, minuto, periodo }: HoraElegida): boolean {
  const h24 = (hora % 12) + (periodo === 'pm' ? 12 : 0)
  const hora24 = `${String(h24).padStart(2, '0')}:${String(minuto).padStart(2, '0')}`
  return hora24 >= HORA_INICIO_MIN && hora24 <= HORA_INICIO_MAX
}

/** Horas que se pueden elegir en la mañana (8 a 11) o en la tarde (12 a 9). */
export const horasDisponibles = (periodo: 'am' | 'pm') =>
  [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].filter((hora) => dentroDelHorario({ hora, minuto: 0, periodo }))

/** Minutos de 15 en 15 (a las 9 p. m. solo :00). `guardado` conserva el minuto de un evento que ya tenía otro, por ejemplo 7:20. */
export function minutosDisponibles(hora: number, periodo: 'am' | 'pm', guardado?: number): number[] {
  const todos = new Set(guardado === undefined ? MINUTOS_SELECTOR : [...MINUTOS_SELECTOR, guardado])
  return [...todos].sort((a, b) => a - b).filter((minuto) => dentroDelHorario({ hora, minuto, periodo }))
}

/** La hora permitida más cercana: al pasar a p. m. con las 10 elegidas quedan las 9; al pasar a a. m. con las 3, las 8. */
export function ajustarAlHorario({ hora, minuto, periodo }: HoraElegida): HoraElegida {
  const horas = horasDisponibles(periodo)
  const horaPermitida = horas.includes(hora) ? hora : periodo === 'am' ? horas[0] : horas[horas.length - 1]
  return { hora: horaPermitida, periodo, minuto: dentroDelHorario({ hora: horaPermitida, minuto, periodo }) ? minuto : 0 }
}

/** Lo que muestra el campo → la posición inicial de la rueda. */
export function horaDesdeCampo(texto: string, periodo: PeriodoHora): HoraElegida {
  const partes = /^(\d{1,2}):(\d{2})$/.exec(texto.trim())
  if (!partes || !periodo) return HORA_SUGERIDA
  return { hora: Number(partes[1]), minuto: Number(partes[2]), periodo }
}
