/**
 * Ventanita flotante del calendario: en pantallas grandes aparece junto a lo que se tocó y en el celular sube desde abajo.
 * Se cierra con Esc, tocando fuera o con su propio botón, y al cerrarse devuelve el foco a donde estaba.
 */
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

/** Punto o elemento junto al que se abre la ventanita (coordenadas de la pantalla). */
export interface Ancla {
  top: number
  bottom: number
  left: number
}

const MARGEN = 12
const ANCHO = 320

interface EmergenteProps {
  ancla: Ancla
  etiqueta: string
  onCerrar: () => void
  children: ReactNode
}

export function Emergente({ ancla, etiqueta, onCerrar, children }: EmergenteProps) {
  const ref = useRef<HTMLDivElement>(null)
  const [posicion, setPosicion] = useState<{ top: number; left: number } | null>(null)

  // Se mide la ventanita ya dibujada para que no se salga de la pantalla: debajo del ancla o, si no cabe, encima.
  // Se vuelve a ubicar si cambia de tamaño (por ejemplo, cuando llega el balance del evento).
  useLayoutEffect(() => {
    const ventana = ref.current
    if (!ventana) return
    const ubicar = () => {
      const alto = ventana.offsetHeight
      const debajo = ancla.bottom + 6
      const top =
        debajo + alto + MARGEN <= window.innerHeight
          ? debajo
          : Math.max(MARGEN, Math.min(ancla.top - alto - 6, window.innerHeight - alto - MARGEN))
      const left = Math.max(MARGEN, Math.min(ancla.left, window.innerWidth - ANCHO - MARGEN))
      setPosicion({ top, left })
    }
    ubicar()
    const observador = new ResizeObserver(ubicar)
    observador.observe(ventana)
    return () => observador.disconnect()
  }, [ancla])

  // El foco entra cuando la ventanita ya es visible (antes de ubicarla no lo puede recibir)
  const ubicada = posicion !== null
  useEffect(() => {
    if (!ubicada) return
    const anterior = document.activeElement as HTMLElement | null
    ref.current?.focus({ preventScroll: true })
    return () => anterior?.focus({ preventScroll: true })
  }, [ubicada])

  useEffect(() => {
    const alPresionar = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCerrar()
    }
    window.addEventListener('keydown', alPresionar)
    window.addEventListener('resize', onCerrar)
    return () => {
      window.removeEventListener('keydown', alPresionar)
      window.removeEventListener('resize', onCerrar)
    }
  }, [onCerrar])

  return createPortal(
    <>
      <div aria-hidden="true" onClick={onCerrar} className="fixed inset-0 z-50 bg-black/45 sm:bg-transparent" />
      <div
        ref={ref}
        role="dialog"
        aria-label={etiqueta}
        tabIndex={-1}
        style={
          {
            '--emergente-top': `${posicion?.top ?? 0}px`,
            '--emergente-left': `${posicion?.left ?? 0}px`,
            '--emergente-ancho': `${ANCHO}px`,
            visibility: posicion ? 'visible' : 'hidden',
          } as CSSProperties
        }
        className="fixed inset-x-0 bottom-0 z-50 max-h-[calc(100dvh-24px)] overflow-y-auto rounded-t-[18px] border border-border bg-card text-foreground shadow-2xl outline-none motion-safe:animate-aparecer sm:inset-x-auto sm:bottom-auto sm:top-(--emergente-top) sm:left-(--emergente-left) sm:w-(--emergente-ancho) sm:rounded-[14px]"
      >
        {children}
      </div>
    </>,
    document.body,
  )
}
