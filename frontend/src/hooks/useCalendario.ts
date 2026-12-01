/**
 * Carga los eventos de un rango de fechas para el calendario (HU-36 · RF-45). Mientras llega un rango nuevo se sigue
 * mostrando el anterior, para que la pantalla no parpadee al cambiar de mes.
 */
import { useCallback, useEffect, useState } from 'react'
import { aEventoCalendario } from '@/lib/calendario'
import { ApiError } from '@/services/api'
import { eventosService } from '@/services/eventosService'
import type { EventoCalendario } from '@/types/evento'

interface Resultado {
  clave: string
  eventos: EventoCalendario[]
  error: string | null
}

export function useCalendario(desde: string, hasta: string) {
  const [intento, setIntento] = useState(0)
  const [resultado, setResultado] = useState<Resultado | null>(null)
  const clave = `${desde}|${hasta}|${intento}`

  useEffect(() => {
    let activo = true // una respuesta de un rango que ya no se está viendo se descarta
    const claveActual = `${desde}|${hasta}|${intento}`

    eventosService
      .calendario(desde, hasta)
      .then((respuesta) => {
        if (activo) setResultado({ clave: claveActual, eventos: respuesta.map(aEventoCalendario), error: null })
      })
      .catch((err: unknown) => {
        if (!activo) return
        const error = err instanceof ApiError ? err.message : 'No fue posible cargar el calendario.'
        setResultado((anterior) => ({ clave: claveActual, eventos: anterior?.eventos ?? [], error }))
      })

    return () => {
      activo = false
    }
  }, [desde, hasta, intento])

  const recargar = useCallback(() => setIntento((n) => n + 1), [])
  const cargando = resultado?.clave !== clave

  return {
    eventos: resultado?.eventos ?? [],
    cargando,
    primeraCarga: resultado === null,
    error: cargando ? null : (resultado?.error ?? null),
    recargar,
  }
}
