/**
 * Reglas de los alimentos de un evento (HU-02): un alimento va de 1 a 1.000 g por persona (el servidor también lo exige).
 * Las usan por igual el formulario de agregar y la edición de un alimento ya agregado.
 */
import { calcularProducto } from './calculos'
import { formatearMoneda, formatearNumero } from './formato'
import { GRAMOS_POR_PERSONA_MAX } from './limites'
import type { ProductoCatalogo } from '@/types/catalogo'

export const MENSAJE_PORCION_ALIMENTO = `La porción por persona debe ser de 1 a ${formatearNumero(GRAMOS_POR_PERSONA_MAX)} g.`

export function esPorcionAlimentoValida(texto: string): boolean {
  const numero = Number(texto)
  return texto.trim() !== '' && Number.isFinite(numero) && numero >= 1 && numero <= GRAMOS_POR_PERSONA_MAX
}

/** Error que se muestra mientras se escribe; undefined si está vacío o es válida. */
export function errorPorcionAlimento(texto: string): string | undefined {
  if (texto.trim() === '' || esPorcionAlimentoValida(texto)) return undefined
  const numero = Number(texto)
  return numero > GRAMOS_POR_PERSONA_MAX
    ? `Máximo ${formatearNumero(GRAMOS_POR_PERSONA_MAX)} g por persona: un alimento no pasa de 1 kg (escribiste ${formatearNumero(numero)}).`
    : 'La porción debe ser de al menos 1 g.'
}

export function describirCalculoAlimento(producto: ProductoCatalogo, porcion: number, asistentes: number): string {
  const { neto, conMargen, unidad, costo } = calcularProducto(producto, porcion, asistentes)
  return `Para ${formatearNumero(asistentes)} asistentes: ${formatearNumero(neto)} ${unidad} netos → ${formatearNumero(conMargen)} ${unidad} con margen · ${formatearMoneda(costo)}`
}
