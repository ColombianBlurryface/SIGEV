/**
 * Reglas de una línea de mobiliario de un evento (HU-04, RN-17): la cantidad es un entero y no pasa del máximo por
 * elemento. Las usan por igual el formulario de agregar y la edición de una línea ya agregada.
 */
import { formatearNumero } from './formato'
import { MAXIMO_POR_CATEGORIA } from './inventario'

export const MAXIMO_MOBILIARIO = MAXIMO_POR_CATEGORIA.Mobiliario

export const MENSAJE_DESCRIBE_ELEMENTO = 'Describe el elemento que no está en el inventario.'

export function errorCantidadMobiliario(texto: string): string | undefined {
  const cantidad = Number(texto)
  if (!Number.isInteger(cantidad) || cantidad < 1) return 'La cantidad debe ser un número entero mayor a 0.'
  // RN-17: lo que se pide (y por tanto lo que se podría alquilar) no pasa del máximo por elemento de mobiliario
  if (cantidad > MAXIMO_MOBILIARIO) {
    return `La cantidad máxima por elemento de mobiliario es ${formatearNumero(MAXIMO_MOBILIARIO)} unidades.`
  }
  return undefined
}
