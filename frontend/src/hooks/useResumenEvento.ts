/**
 * Carga el resumen de un evento para la ficha del calendario (HU-37): se pide al abrir la ficha, así siempre está al día.
 */
import { useCallback, useEffect, useState } from 'react'
import { ApiError } from '@/services/api'
import { eventosService } from '@/services/eventosService'
import type { ResumenCalendarioEvento } from '@/types/evento'

interface Resultado {
  clave: string
  resumen: ResumenCalendarioEvento | null
  error: string | null
}

export function useResumenEvento(id: number) {
  const [intento, setIntento] = useState(0)
  const [resultado, setResultado] = useState<Resultado | null>(null)
  const clave = `${id}-${intento}`

  useEffect(() => {
    let activo = true
    const claveActual = `${id}-${intento}`

    eventosService
      .resumen(id)
      .then((resumen) => {
        if (activo) setResultado({ clave: claveActual, resumen, error: null })
      })
      .catch((err: unknown) => {
        if (!activo) return
        const error = err instanceof ApiError ? err.message : 'No fue posible consultar el balance del evento.'
        setResultado({ clave: claveActual, resumen: null, error })
      })

    return () => {
      activo = false
    }
  }, [id, intento])

  const recargar = useCallback(() => setIntento((n) => n + 1), [])
  const listo = resultado?.clave === clave

  return {
    resumen: listo ? resultado.resumen : null,
    cargando: !listo,
    error: listo ? resultado.error : null,
    recargar,
  }
}
