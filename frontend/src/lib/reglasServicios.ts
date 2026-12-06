/**
 * Reglas de los servicios adicionales (HU-05, RF-06, RN-18). Deben coincidir con backend/src/config/reglasEvento.js.
 *
 * Cada servicio (DJ, música en vivo, sonido, iluminación...) admite de 1 a 5 unidades y sus horas no pueden
 * superar la duración del evento: no hay «DJ ilimitados» ni 300 horas de DJ en un evento de 3 horas.
 * Las horas van en horas completas o medias horas.
 *
 * RN-18: cada servicio admite de 1 a 5 unidades y sus horas van desde 1 hora hasta la duración completa del evento (máximo 8 h).
 * Las unidades se cuentan por tipo en todo el evento, sumando todas sus líneas (COR-06, DEF-04): 5 DJs, no seis líneas de DJ.
 */
import { formatearNumero } from './formato'
import type { ServicioAgregado } from '@/types/registro'

export const UNIDADES_SERVICIO_MIN = 1
export const UNIDADES_SERVICIO_MAX = 5

export const HORAS_SERVICIO_MIN = 1
export const HORAS_SERVICIO_MAX = 8

/** Horas máximas de un servicio: la duración del evento (de 1 a 8 h). */
export const maximoHoras = (duracionHoras: number) =>
  Number.isFinite(duracionHoras) ? duracionHoras : HORAS_SERVICIO_MAX

/** Unidades que todavía se pueden agregar de un tipo (según lo ya agregado al evento). */
export function unidadesDisponibles(tipo: string, servicios: { tipo: string; cantidad: number }[]): number {
  const usadas = servicios.filter((s) => s.tipo === tipo).reduce((suma, s) => suma + s.cantidad, 0)
  return Math.max(0, UNIDADES_SERVICIO_MAX - usadas)
}

/**
 * Error de las unidades escritas frente al tope del tipo en el evento; undefined si caben.
 * Al editar, `servicios` no incluye la línea que se cambia y el mensaje dice hasta cuánto puede quedar ella.
 */
export function errorUnidadesPorTipo(
  tipo: string,
  texto: string,
  servicios: { tipo: string; cantidad: number }[],
  etiqueta: string,
  editando = false,
): string | undefined {
  if (!tipo || !esUnidadesServicioValida(texto)) return undefined
  const disponibles = unidadesDisponibles(tipo, servicios)
  if (Number(texto.trim()) <= disponibles) return undefined
  if (editando) {
    return disponibles === 0
      ? `Las otras líneas ya suman el máximo de «${etiqueta}» para un evento (${UNIDADES_SERVICIO_MAX}).`
      : `Un evento admite máximo ${UNIDADES_SERVICIO_MAX} de «${etiqueta}»: con las otras líneas, esta puede tener hasta ${disponibles}.`
  }
  return disponibles === 0
    ? `Ya agregaste el máximo de «${etiqueta}» para un evento (${UNIDADES_SERVICIO_MAX}).`
    : `Un evento admite máximo ${UNIDADES_SERVICIO_MAX} de «${etiqueta}»: solo puedes agregar ${disponibles} más.`
}

export const MENSAJE_UNIDADES_SERVICIO = `Las unidades deben ser un número entero de ${UNIDADES_SERVICIO_MIN} a ${UNIDADES_SERVICIO_MAX}.`

// Se revisa el texto tal como se escribió: «2,5», «0» o «6» no son válidos
export function esUnidadesServicioValida(texto: string): boolean {
  const limpio = texto.trim()
  if (!/^\d+$/.test(limpio)) return false
  const numero = Number(limpio)
  return numero >= UNIDADES_SERVICIO_MIN && numero <= UNIDADES_SERVICIO_MAX
}

// Lee las horas escritas (acepta coma o punto decimal). Devuelve null si no es un número mayor a 0 en medias horas.
export function leerHoras(texto: string): number | null {
  const limpio = texto.trim().replace(',', '.')
  if (!/^\d+(\.\d+)?$/.test(limpio)) return null
  const numero = Number(limpio)
  return numero > 0 && Number.isInteger(numero * 2) ? numero : null
}

/** Mensaje de error de las horas escritas frente a la duración del evento; undefined si están bien. */
export function errorHoras(
  horas: string | number | undefined | null,
  duracionHoras: number,
  tipoCobro?: string
): string | undefined {
  // Si la modalidad es por_servicio (tarifa fija), no se requieren horas ni hay error
  if (tipoCobro === 'por_servicio') return undefined
  if (tipoCobro === 'por_hora' && (horas === undefined || horas === null || String(horas).trim() === '')) {
    return 'Indica las horas del servicio.'
  }

  // Si no hay horas (ej. campo vacío o servicio fijo), NO hay error
  if (horas === undefined || horas === null) return undefined
  const cadena = String(horas).trim()
  if (cadena === '') return undefined

  const num = leerHoras(cadena)
  if (num === null || num <= 0) {
    return 'Las horas deben ser un número mayor a 0, en horas completas o medias horas.'
  }
  if (num < HORAS_SERVICIO_MIN) {
    return `Las horas de un servicio deben ser de al menos ${HORAS_SERVICIO_MIN} hora.`
  }
  if (Number.isFinite(duracionHoras) && num > duracionHoras) {
    return `Las horas no pueden superar la duración del evento (${formatearNumero(duracionHoras)} h).`
  }
  return undefined
}
export const describirHoras = (horas: number) => `${formatearNumero(horas)} ${horas === 1 ? 'hora' : 'horas'}`

export interface ServicioConHoras {
  horas?: number | null
}

/** Servicios cuyas horas superan la duración del evento (por ejemplo, porque se acortó el evento después). */
export function serviciosFueraDeDuracion<T extends { tipo_cobro?: string; horas?: number | null }>(
  servicios: T[],
  duracionHoras: number
): T[] {
  if (!Number.isFinite(duracionHoras)) return []
  // FILTRO CLAVE: Solo se evalúan los servicios que se cobran 'por_hora'
  return servicios.filter(
    (s) =>
      s.tipo_cobro === 'por_hora' &&
      typeof s.horas === 'number' &&
      Number.isFinite(s.horas) &&
      s.horas > duracionHoras
  )
}
export type TipoCobro = 'por_servicio' | 'por_hora'

/** Lo escrito en los campos de un servicio, al agregarlo o al editarlo. */
export interface BorradorServicio {
  descripcion: string
  tipoCobro: TipoCobro
  valorUnitario: string
  unidades: string
  horas: string
  notas: string
}

export const BORRADOR_SERVICIO: BorradorServicio = {
  descripcion: '',
  tipoCobro: 'por_servicio',
  valorUnitario: '',
  unidades: '1',
  horas: '',
  notas: '',
}

export const borradorDeServicio = (s: ServicioAgregado): BorradorServicio => ({
  descripcion: s.descripcion,
  tipoCobro: s.tipo_cobro ?? 'por_servicio',
  valorUnitario: s.valor_unitario ? String(s.valor_unitario) : '',
  unidades: String(s.cantidad),
  horas: s.horas ? String(s.horas).replace('.', ',') : '',
  notas: s.notas ?? '',
})

/** Por hora se cobra tarifa × horas; fijo, tarifa × unidades (HU-48). */
export const costoServicio = (tipoCobro: TipoCobro, valor: number, horas: number, unidades: number) =>
  Number((valor * (tipoCobro === 'por_hora' ? horas : unidades)).toFixed(2))

/**
 * Primer problema de un servicio antes de agregarlo o guardarlo; undefined si está bien.
 * `otros` son los demás servicios del evento: al editar no se incluye la línea que se está cambiando.
 */
export function errorServicio(
  tipo: string,
  borrador: BorradorServicio,
  otros: { tipo: string; cantidad: number }[],
  duracionHoras: number,
  etiqueta: string,
  editando = false,
): string | undefined {
  if (!tipo) return 'Selecciona el tipo de servicio.'
  if (!borrador.descripcion.trim()) return 'Escribe una descripción del servicio.'
  // Tarifa obligatoria > 0 (HU-48 / RN-18)
  const valor = Number(borrador.valorUnitario)
  if (!borrador.valorUnitario.trim() || !Number.isFinite(valor) || valor <= 0) {
    return 'La tarifa o valor unitario es obligatoria y debe ser mayor a 0.'
  }
  if (!esUnidadesServicioValida(borrador.unidades)) return MENSAJE_UNIDADES_SERVICIO
  const mensajeUnidades = errorUnidadesPorTipo(tipo, borrador.unidades, otros, etiqueta, editando)
  if (mensajeUnidades) return mensajeUnidades
  return borrador.tipoCobro === 'por_hora' ? errorHoras(borrador.horas, duracionHoras, borrador.tipoCobro) : undefined
}

/** Arma el servicio a partir de un borrador ya validado. */
export function servicioDesdeBorrador(id: string, tipo: string, borrador: BorradorServicio): ServicioAgregado {
  const valor = Number(borrador.valorUnitario)
  const unidades = Number(borrador.unidades)
  const horas = borrador.tipoCobro === 'por_hora' ? (leerHoras(borrador.horas) ?? undefined) : undefined
  return {
    id,
    tipo,
    descripcion: borrador.descripcion.trim(),
    tipo_cobro: borrador.tipoCobro,
    valor_unitario: valor,
    cantidad: unidades,
    horas,
    costo_total: costoServicio(borrador.tipoCobro, valor, horas ?? 0, unidades),
    notas: borrador.notas.trim(),
  }
}
