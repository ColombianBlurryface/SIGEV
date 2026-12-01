/**
 * Buscador del calendario: al elegir un resultado, el calendario salta a la fecha de ese evento y lo resalta.
 * Se maneja con el cursor o con las flechas, Enter y Esc.
 */
import { Search } from 'lucide-react'
import { useId, useState, type KeyboardEvent } from 'react'
import { EstadoBadge } from '@/components/eventos/EstadoBadge'
import { Input } from '@/components/ui/input'
import { compararEventos, fechaDe } from '@/lib/calendario'
import { formatearFecha, normalizar } from '@/lib/formato'
import { cn } from '@/lib/utils'
import type { EventoCalendario } from '@/types/evento'

const MAXIMO = 6

interface BuscadorEventosProps {
  eventos: EventoCalendario[]
  cargando: boolean
  /** Se llama al entrar al campo: la lista completa de eventos se pide solo cuando se va a buscar */
  onActivar: () => void
  onElegir: (evento: EventoCalendario) => void
}

export function BuscadorEventos({ eventos, cargando, onActivar, onElegir }: BuscadorEventosProps) {
  const idLista = useId()
  const [texto, setTexto] = useState('')
  const [abierto, setAbierto] = useState(false)
  const [activo, setActivo] = useState(0)

  const termino = normalizar(texto.trim())
  const encontrados = termino
    ? eventos.filter((e) => normalizar(e.nombre_evento).includes(termino)).sort(compararEventos)
    : []
  const resultados = encontrados.slice(0, MAXIMO)
  const visible = abierto && termino !== ''

  function elegir(evento: EventoCalendario) {
    setAbierto(false)
    setTexto(evento.nombre_evento)
    onElegir(evento)
  }

  function alPresionar(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Escape') setAbierto(false)
    if (!visible || resultados.length === 0) return
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      const paso = e.key === 'ArrowDown' ? 1 : -1
      setActivo((i) => (i + paso + resultados.length) % resultados.length)
    }
    if (e.key === 'Enter') {
      e.preventDefault()
      elegir(resultados[activo] ?? resultados[0])
    }
  }

  return (
    <div className="relative">
      <label htmlFor="buscar-en-calendario" className="sr-only">
        Buscar evento en el calendario
      </label>
      <Search aria-hidden="true" className="pointer-events-none absolute top-3 left-3.5 size-[18px] text-muted-foreground" />
      <Input
        id="buscar-en-calendario"
        type="search"
        role="combobox"
        aria-expanded={visible}
        aria-controls={idLista}
        aria-activedescendant={visible && resultados[activo] ? `${idLista}-${resultados[activo].id}` : undefined}
        autoComplete="off"
        value={texto}
        onChange={(e) => {
          setTexto(e.target.value)
          setActivo(0)
          setAbierto(true)
        }}
        onFocus={() => {
          onActivar()
          setAbierto(true)
        }}
        onBlur={() => setAbierto(false)}
        onKeyDown={alPresionar}
        placeholder="Buscar un evento por nombre"
        className="h-11 pl-10 text-[14.5px]"
      />
      {visible && (
        <ul
          id={idLista}
          role="listbox"
          aria-label="Eventos encontrados"
          className="absolute inset-x-0 top-full z-20 mt-1.5 overflow-hidden rounded-[12px] border border-border bg-card shadow-xl motion-safe:animate-aparecer"
        >
          {resultados.length === 0 && (
            <li className="px-4 py-3 text-sm text-subtle">{cargando ? 'Buscando…' : 'No hay eventos con ese nombre.'}</li>
          )}
          {resultados.map((evento, i) => (
            <li
              key={evento.id}
              id={`${idLista}-${evento.id}`}
              role="option"
              aria-selected={i === activo}
              // preventDefault evita que el campo pierda el foco (y se cierre la lista) antes del clic
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setActivo(i)}
              onClick={() => elegir(evento)}
              className={cn(
                'flex cursor-pointer items-center justify-between gap-3 border-b border-border px-4 py-2.5 last:border-b-0',
                i === activo && 'bg-muted',
              )}
            >
              <span className="flex min-w-0 flex-col">
                <span className="truncate text-sm font-bold">{evento.nombre_evento}</span>
                <span className="text-[12.5px] text-muted-foreground">{formatearFecha(fechaDe(evento))}</span>
              </span>
              <EstadoBadge estado={evento.estado} />
            </li>
          ))}
          {encontrados.length > MAXIMO && (
            <li className="px-4 py-2 text-xs text-muted-foreground">
              {encontrados.length - MAXIMO} más: escribe otra parte del nombre.
            </li>
          )}
        </ul>
      )}
    </div>
  )
}
