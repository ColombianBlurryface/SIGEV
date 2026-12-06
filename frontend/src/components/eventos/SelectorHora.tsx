/** Ventanita con las tres ruedas (hora, minutos y a. m./p. m.) y los botones «Cancelar» y «Listo». */
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Rueda } from '@/components/ui/rueda'
import {
  ajustarAlHorario,
  ETIQUETA_PERIODO,
  HORA_INICIO_MAX_TXT,
  HORA_INICIO_MIN_TXT,
  horasDisponibles,
  minutosDisponibles,
  type HoraElegida,
} from '@/lib/horario'

interface SelectorHoraProps {
  inicial: HoraElegida
  onListo: (hora: HoraElegida) => void
  onCancelar: () => void
}

export function SelectorHora({ inicial, onListo, onCancelar }: SelectorHoraProps) {
  // Se guarda lo que la persona movió; lo que se muestra es eso ajustado al horario permitido. Así, pasar por las 9 p. m.
  // (que solo admite :00) no borra los minutos que ya se habían elegido.
  const [pedida, setPedida] = useState(inicial)
  const elegida = ajustarAlHorario(pedida)
  const ventana = useRef<HTMLDivElement>(null)

  useEffect(() => {
    ventana.current?.querySelector<HTMLElement>('[role="listbox"]')?.focus({ preventScroll: true })
    ventana.current?.scrollIntoView({ block: 'nearest' })
  }, [])

  const cambiar = (cambios: Partial<HoraElegida>) => setPedida({ ...elegida, minuto: pedida.minuto, ...cambios })

  function alTeclear(evento: KeyboardEvent<HTMLDivElement>) {
    if (evento.key === 'Escape') {
      evento.stopPropagation()
      onCancelar()
    } else if (evento.key === 'Enter' && !(evento.target instanceof HTMLButtonElement)) {
      evento.preventDefault()
      onListo(elegida)
    }
  }

  return (
    <div
      ref={ventana}
      role="dialog"
      aria-label="Elegir la hora de inicio"
      tabIndex={-1}
      onKeyDown={alTeclear}
      className="absolute top-full left-0 z-30 mt-2 flex w-full max-w-80 flex-col gap-2.5 rounded-[14px] border border-border bg-card p-3 shadow-lg outline-none"
    >
      <div className="relative flex gap-1">
        <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-20 h-10 rounded-lg bg-accent" />
        <Rueda
          id="rueda-hora"
          etiqueta="Hora"
          opciones={horasDisponibles(elegida.periodo).map((h) => ({ valor: String(h), texto: String(h) }))}
          valor={String(elegida.hora)}
          onElegir={(valor) => cambiar({ hora: Number(valor) })}
        />
        <Rueda
          id="rueda-minutos"
          etiqueta="Minutos"
          opciones={minutosDisponibles(elegida.hora, elegida.periodo, inicial.minuto).map((m) => ({
            valor: String(m),
            texto: String(m).padStart(2, '0'),
          }))}
          valor={String(elegida.minuto)}
          onElegir={(valor) => setPedida({ ...elegida, minuto: Number(valor) })}
        />
        <Rueda
          id="rueda-periodo"
          etiqueta="a. m. o p. m."
          opciones={(['am', 'pm'] as const).map((p) => ({ valor: p, texto: ETIQUETA_PERIODO[p] }))}
          valor={elegida.periodo}
          // Al cambiar de mañana a tarde se parte de la hora pedida, para recuperarla si se vuelve
          onElegir={(valor) => setPedida({ ...pedida, periodo: valor as 'am' | 'pm' })}
        />
      </div>
      <p className="text-[12.5px] text-muted-foreground">
        De {HORA_INICIO_MIN_TXT} a {HORA_INICIO_MAX_TXT}
      </p>
      <div className="flex justify-end gap-2">
        <Button variant="secondary" size="sm" onClick={onCancelar}>
          Cancelar
        </Button>
        <Button size="sm" onClick={() => onListo(elegida)}>
          Listo
        </Button>
      </div>
    </div>
  )
}
