/**
 * Al tocar un espacio libre del calendario se ofrece crear un evento con esa fecha (y la hora, en Semana y Día) ya puestas.
 * Si la fecha no admite más eventos (pasada o con el día lleno), explica por qué.
 */
import { Plus } from 'lucide-react'
import { Link } from 'react-router-dom'
import { buttonVariants } from '@/components/ui/button-variants'
import { enlaceNuevoEvento, fechaLarga, hora12, horaYaPaso, motivoSinCupo, type VistaCalendario } from '@/lib/calendario'
import { capitalizar } from '@/lib/formato'
import { MENSAJE_HORA_PASADA } from '@/lib/horario'
import { MAX_EVENTOS_POR_FECHA } from '@/lib/reglasEvento'
import { Emergente, type Ancla } from './Emergente'

interface NuevoEnFechaProps {
  vista: VistaCalendario
  fecha: string
  hora: string | null
  activos: number
  ancla: Ancla
  onCerrar: () => void
}

export function NuevoEnFecha({ vista, fecha, hora, activos, ancla, onCerrar }: NuevoEnFechaProps) {
  const motivo = motivoSinCupo(fecha, activos) ?? (hora && horaYaPaso(fecha, hora) ? MENSAJE_HORA_PASADA : null)
  const libres = MAX_EVENTOS_POR_FECHA - activos

  return (
    <Emergente ancla={ancla} etiqueta={`Nuevo evento el ${fechaLarga(fecha).toLowerCase()}`} onCerrar={onCerrar}>
      <div className="flex flex-col gap-3 p-4">
        <div className="flex flex-col gap-1">
          <p className="font-display text-base font-bold">{fechaLarga(fecha)}</p>
          <p className="text-[13.5px] text-subtle">
            {motivo ?? `${hora ? `Desde las ${hora12(hora)} · ` : ''}${capitalizar(libres === 1 ? 'queda 1 cupo' : `quedan ${libres} cupos`)}`}
          </p>
        </div>
        {!motivo && (
          <Link to={enlaceNuevoEvento(vista, fecha, hora)} className={buttonVariants({ className: 'w-full' })}>
            <Plus aria-hidden="true" />
            Nuevo evento
          </Link>
        )}
      </div>
    </Emergente>
  )
}
