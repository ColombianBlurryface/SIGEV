/**
 * Campos de un servicio adicional (todo menos el tipo), compartidos por el formulario de agregar y la edición en la fila.
 * RN-18 / HU-48: tarifa obligatoria, de 1 a 5 unidades por tipo en el evento y horas dentro de la duración.
 */
import { FormField } from '@/components/ui/form-field'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { etiquetaServicio } from '@/lib/categorias'
import { formatearNumero } from '@/lib/formato'
import {
  errorHoras,
  errorUnidadesPorTipo,
  esUnidadesServicioValida,
  HORAS_SERVICIO_MIN,
  maximoHoras,
  unidadesDisponibles,
  MENSAJE_UNIDADES_SERVICIO,
  UNIDADES_SERVICIO_MAX,
  UNIDADES_SERVICIO_MIN,
  type BorradorServicio,
  type TipoCobro,
} from '@/lib/reglasServicios'

interface CamposServicioProps {
  // Prefijo de los id, para que el formulario de agregar y el de editar no se repitan
  prefijo: string
  tipo: string
  borrador: BorradorServicio
  onCambio: (cambios: Partial<BorradorServicio>) => void
  // Los demás servicios del evento (al editar, sin la línea que se edita)
  otros: { tipo: string; cantidad: number }[]
  duracionHoras: number
  // Al editar, las notas se muestran también en los servicios por hora para no perder de vista las que ya tengan
  editando?: boolean
}

export function CamposServicio({ prefijo, tipo, borrador, onCambio, otros, duracionHoras, editando }: CamposServicioProps) {
  const { descripcion, tipoCobro, valorUnitario, unidades, horas, notas } = borrador
  const porHora = tipoCobro === 'por_hora'
  const errorUnidades =
    unidades.trim() !== '' && !esUnidadesServicioValida(unidades)
      ? MENSAJE_UNIDADES_SERVICIO
      : errorUnidadesPorTipo(tipo, unidades, otros, etiquetaServicio(tipo), editando)
  const errorDeHoras = porHora && horas.trim() !== '' ? errorHoras(horas, duracionHoras, tipoCobro) : undefined

  return (
    <>
      <FormField id={`${prefijo}-descripcion`} label="Descripción" className="md:col-span-2">
        <Input
          id={`${prefijo}-descripcion`}
          value={descripcion}
          onChange={(e) => onCambio({ descripcion: e.target.value })}
          placeholder="Ej. DJ para recepción y fiesta"
          maxLength={300}
        />
      </FormField>

      <FormField id={`${prefijo}-modalidad`} label="Modalidad de cobro">
        <Select id={`${prefijo}-modalidad`} value={tipoCobro} onChange={(e) => onCambio({ tipoCobro: e.target.value as TipoCobro })}>
          <option value="por_servicio">Por servicio (fijo)</option>
          <option value="por_hora">Por hora</option>
        </Select>
      </FormField>

      <FormField id={`${prefijo}-valor`} label="Tarifa / Valor unitario ($)" hint="Obligatorio y mayor a 0">
        <Input
          id={`${prefijo}-valor`}
          type="number"
          min="1"
          step="any"
          value={valorUnitario}
          placeholder="Ej. 150000"
          onChange={(e) => onCambio({ valorUnitario: e.target.value })}
        />
      </FormField>

      <FormField
        id={`${prefijo}-cantidad`}
        label="Unidades"
        hint={
          tipo
            ? `De ${UNIDADES_SERVICIO_MIN} a ${UNIDADES_SERVICIO_MAX} por tipo en el evento · ${editando ? 'esta línea puede tener hasta' : 'quedan'} ${unidadesDisponibles(tipo, otros)}`
            : `De ${UNIDADES_SERVICIO_MIN} a ${UNIDADES_SERVICIO_MAX}`
        }
        error={errorUnidades}
      >
        <Input
          id={`${prefijo}-cantidad`}
          type="text"
          inputMode="numeric"
          maxLength={3}
          value={unidades}
          onChange={(e) => onCambio({ unidades: e.target.value })}
          aria-invalid={Boolean(errorUnidades)}
        />
      </FormField>

      {porHora && (
        <FormField
          id={`${prefijo}-horas`}
          label="Horas de servicio"
          hint={
            Number.isFinite(duracionHoras)
              ? `De ${HORAS_SERVICIO_MIN} a ${formatearNumero(maximoHoras(duracionHoras))} h (duración del evento)`
              : 'Indica primero la duración del evento'
          }
          error={errorDeHoras}
        >
          <Input
            id={`${prefijo}-horas`}
            type="text"
            inputMode="decimal"
            maxLength={5}
            value={horas}
            placeholder={Number.isFinite(duracionHoras) ? `Máx. ${formatearNumero(maximoHoras(duracionHoras))}` : ''}
            onChange={(e) => onCambio({ horas: e.target.value })}
            aria-invalid={Boolean(errorDeHoras)}
          />
        </FormField>
      )}

      {(!porHora || editando) && (
        <FormField id={`${prefijo}-notas`} label="Notas" opcional className={porHora ? 'md:col-span-4' : undefined}>
          <Input
            id={`${prefijo}-notas`}
            value={notas}
            onChange={(e) => onCambio({ notas: e.target.value })}
            placeholder="Ej. incluye luces básicas"
            maxLength={300}
          />
        </FormField>
      )}
    </>
  )
}
