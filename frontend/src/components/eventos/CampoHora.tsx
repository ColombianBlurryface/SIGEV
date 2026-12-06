/**
 * Campo de la hora de inicio del evento (HU-52 · RF-59, HU-54): muestra la hora elegida («7:30 p. m.») y, al tocarlo, abre una
 * rueda de hora, minutos y a. m./p. m., como al poner una alarma. Solo ofrece horas entre las 8:00 a. m. y las 9:00 p. m.
 * Nada cambia hasta pulsar «Listo»; «Cancelar», Esc o tocar fuera la cierran sin cambios. La hora se convierte a formato de
 * 24 horas fuera de aquí (lib/horario.ts); la API y la base de datos siguen recibiendo «HH:MM».
 */
import { Clock } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { SelectorHora } from '@/components/eventos/SelectorHora'
import { ETIQUETA_PERIODO, horaDesdeCampo, textoDeHora, type PeriodoHora } from '@/lib/horario'
import { cn } from '@/lib/utils'

interface CampoHoraProps {
  id: string
  texto: string
  periodo: PeriodoHora
  invalido: boolean
  idError?: string
  onCambio: (texto: string, periodo: 'am' | 'pm') => void
}

export function CampoHora({ id, texto, periodo, invalido, idError, onCambio }: CampoHoraProps) {
  const [abierta, setAbierta] = useState(false)
  const contenedor = useRef<HTMLDivElement>(null)
  const boton = useRef<HTMLButtonElement>(null)
  const mostrada = texto && periodo ? `${texto} ${ETIQUETA_PERIODO[periodo]}` : texto

  // Tocar o llevar el foco fuera del campo y de la rueda la cierra sin cambiar la hora
  useEffect(() => {
    if (!abierta) return
    const alSalir = (evento: Event) => {
      if (!contenedor.current?.contains(evento.target as Node)) setAbierta(false)
    }
    document.addEventListener('pointerdown', alSalir)
    document.addEventListener('focusin', alSalir)
    return () => {
      document.removeEventListener('pointerdown', alSalir)
      document.removeEventListener('focusin', alSalir)
    }
  }, [abierta])

  function cerrar() {
    setAbierta(false)
    boton.current?.focus()
  }

  return (
    <div ref={contenedor} className="relative">
      <button
        ref={boton}
        type="button"
        id={id}
        aria-haspopup="dialog"
        aria-expanded={abierta}
        aria-invalid={invalido}
        aria-describedby={invalido ? `${id}-valor ${idError}` : `${id}-valor`}
        onClick={() => setAbierta((estaba) => !estaba)}
        className="flex h-12 w-full cursor-pointer items-center justify-between gap-3 rounded-[10px] border border-input bg-card px-3.5 text-left text-[15px] outline-none focus-visible:border-primary focus-visible:ring-[3px] focus-visible:ring-ring aria-invalid:border-destructive aria-invalid:ring-destructive/20"
      >
        <span id={`${id}-valor`} className={cn(!mostrada && 'text-muted-foreground')}>
          {mostrada || 'Elige la hora'}
        </span>
        <Clock aria-hidden="true" className="size-[18px] shrink-0 text-muted-foreground" />
      </button>
      {abierta && (
        <SelectorHora
          inicial={horaDesdeCampo(texto, periodo)}
          onListo={(elegida) => {
            onCambio(textoDeHora(elegida), elegida.periodo)
            cerrar()
          }}
          onCancelar={cerrar}
        />
      )}
    </div>
  )
}
