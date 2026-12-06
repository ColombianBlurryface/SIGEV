/**
 * Reglas de las bebidas individuales (RF-22, RN-15). Deben coincidir con backend/src/config/reglasBebidas.js.
 *
 * Las unidades por persona de una bebida individual (cerveza, gaseosa, agua...) son un número ENTERO
 * de 1 a 10: no se sirven 1,4 gaseosas por persona. Se valida al registrar las bebidas del evento y
 * al guardar un producto del catálogo. Las bebidas compartidas (por botella) no usan esta regla.
 * También está aquí el valor unitario que se le escribe a una bebida dentro de un evento (QA-04).
 */
import { calcularProducto } from './calculos'
import { formatearMoneda, formatearNumero } from './formato'
import { PRECIO_MAX } from './limites'
import type { ProductoCatalogo } from '@/types/catalogo'

export const UNIDADES_POR_PERSONA_MIN = 1
export const UNIDADES_POR_PERSONA_MAX = 10

export const MENSAJE_UNIDADES_POR_PERSONA = `Las unidades por persona deben ser un número entero de ${UNIDADES_POR_PERSONA_MIN} a ${UNIDADES_POR_PERSONA_MAX}.`

// Se revisa el texto tal como se escribió: «1,4», «1.4» o «2.0» no son enteros y se rechazan (un «+» o un «-» tampoco)
export function esUnidadesPorPersonaValida(texto: string): boolean {
  const limpio = texto.trim()
  if (!/^\d+$/.test(limpio)) return false
  const numero = Number(limpio)
  return numero >= UNIDADES_POR_PERSONA_MIN && numero <= UNIDADES_POR_PERSONA_MAX
}

// El valor unitario de una bebida en un evento es opcional: vacío cuenta como 0 («sin valor»)
export const leerPrecioEvento = (texto: string) => (texto.trim() === '' ? 0 : Number(texto))

export function errorPrecioEvento(texto: string): string | undefined {
  const precio = leerPrecioEvento(texto)
  if (Number.isFinite(precio) && precio >= 0 && precio <= PRECIO_MAX) return undefined
  return precio > PRECIO_MAX ? `El valor no puede pasar de $${formatearNumero(PRECIO_MAX)}.` : 'El valor unitario debe ser 0 o más.'
}

/** Resumen del cálculo de una bebida. `porcion` son las unidades por persona o, en una compartida, la porción del catálogo. */
export function describirCalculoBebida(producto: ProductoCatalogo, porcion: number, asistentes: number): string {
  const calculo = calcularProducto(producto, porcion, asistentes)
  const base =
    producto.tipo_calculo === 'botella_compartida'
      ? `${formatearNumero(Number(producto.volumen_botella_ml) / Number(producto.tamano_porcion_ml))} porciones por botella → ${formatearNumero(calculo.neto)} botellas netas`
      : `${formatearNumero(asistentes)} asistentes × ${formatearNumero(porcion)} = ${formatearNumero(calculo.neto)} und netas`
  const costo = Number(producto.precio_unitario) > 0 ? formatearMoneda(calculo.costo) : 'sin valor unitario'
  return `${base} · ${formatearNumero(calculo.conMargen)} ${calculo.unidad} con margen · ${costo}`
}
