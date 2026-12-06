/**
 * Una columna de rueda, como la de poner una alarma: se desliza (dedo o rueda del ratón) y queda elegido lo que está en el
 * centro. También se elige con un clic o con las flechas del teclado.
 */
import { useLayoutEffect, useRef, type KeyboardEvent } from 'react'
import { cn } from '@/lib/utils'

// Alto de cada opción en píxeles (h-10). Se ven cinco y la del medio es la elegida.
const ALTO_OPCION = 40

interface RuedaProps {
  id: string
  etiqueta: string
  opciones: { valor: string; texto: string }[]
  valor: string
  onElegir: (valor: string) => void
}

export function Rueda({ id, etiqueta, opciones, valor, onElegir }: RuedaProps) {
  const lista = useRef<HTMLDivElement>(null)
  const indice = Math.max(0, opciones.findIndex((o) => o.valor === valor))

  // El cambio de valor que viene de deslizar no mueve la rueda: se interrumpiría el impulso del dedo
  const alDeslizar = useRef(false)

  // Si el valor cambia por un clic, el teclado o porque cambiaron las opciones, la rueda se acomoda
  useLayoutEffect(() => {
    if (alDeslizar.current) {
      alDeslizar.current = false
      return
    }
    const columna = lista.current
    if (columna && Math.round(columna.scrollTop / ALTO_OPCION) !== indice) columna.scrollTop = indice * ALTO_OPCION
  }, [indice, opciones.length])

  const opcionEn = (posicion: number) => opciones[Math.min(Math.max(posicion, 0), opciones.length - 1)]

  function elegir(posicion: number) {
    const opcion = opcionEn(posicion)
    if (opcion && opcion.valor !== valor) onElegir(opcion.valor)
  }

  function deslizar(posicion: number) {
    if (opcionEn(posicion)?.valor === valor) return
    alDeslizar.current = true
    elegir(posicion)
  }

  function alTeclear(evento: KeyboardEvent<HTMLDivElement>) {
    const destino = { ArrowUp: indice - 1, ArrowDown: indice + 1, Home: 0, End: opciones.length - 1 }[evento.key]
    if (destino === undefined) return
    evento.preventDefault()
    elegir(destino)
  }

  return (
    <div
      ref={lista}
      role="listbox"
      tabIndex={0}
      aria-label={etiqueta}
      aria-activedescendant={`${id}-${valor}`}
      onScroll={(e) => deslizar(Math.round(e.currentTarget.scrollTop / ALTO_OPCION))}
      onKeyDown={alTeclear}
      className="relative h-[200px] flex-1 snap-y snap-mandatory overflow-y-auto overscroll-contain rounded-lg py-20 outline-none [scrollbar-width:none] focus-visible:ring-[3px] focus-visible:ring-ring [&::-webkit-scrollbar]:hidden"
    >
      {opciones.map((opcion) => {
        const elegida = opcion.valor === valor
        return (
          <div
            key={opcion.valor}
            id={`${id}-${opcion.valor}`}
            role="option"
            aria-selected={elegida}
            onClick={() => onElegir(opcion.valor)}
            className={cn(
              'flex h-10 cursor-pointer snap-center items-center justify-center select-none',
              elegida ? 'text-xl font-bold text-accent-foreground' : 'text-base text-muted-foreground',
            )}
          >
            {opcion.texto}
          </div>
        )
      })}
    </div>
  )
}
