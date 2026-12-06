/**
 * Edición en la fila de un servicio ya agregado: descripción, modalidad, tarifa, unidades, horas y notas, con las mismas
 * validaciones que al agregarlo. Para cambiar el tipo de servicio se quita y se agrega otro.
 */
import { useState } from 'react'
import { etiquetaServicio } from '@/lib/categorias'
import { formatearMoneda } from '@/lib/formato'
import {
  borradorDeServicio,
  costoServicio,
  errorServicio,
  leerHoras,
  servicioDesdeBorrador,
  type BorradorServicio,
} from '@/lib/reglasServicios'
import type { ServicioAgregado } from '@/types/registro'
import { CamposServicio } from './CamposServicio'
import { EditorEnFila } from './EdicionEnFila'

interface EditarServicioProps {
  servicio: ServicioAgregado
  // Los demás servicios del evento: sus unidades cuentan para el tope por tipo
  otros: ServicioAgregado[]
  duracionHoras: number
  onGuardar: (servicio: ServicioAgregado) => void
  onCancelar: () => void
}

export function EditarServicio({ servicio, otros, duracionHoras, onGuardar, onCancelar }: EditarServicioProps) {
  const [borrador, setBorrador] = useState(() => borradorDeServicio(servicio))
  const [error, setError] = useState<string | null>(null)
  const etiqueta = etiquetaServicio(servicio.tipo)
  const subtotal = costoServicio(
    borrador.tipoCobro,
    Number(borrador.valorUnitario) || 0,
    leerHoras(borrador.horas) ?? 0,
    Number(borrador.unidades) || 0,
  )

  function cambiar(cambios: Partial<BorradorServicio>) {
    setBorrador((anterior) => ({ ...anterior, ...cambios }))
    setError(null)
  }

  function guardar() {
    const mensaje = errorServicio(servicio.tipo, borrador, otros, duracionHoras, etiqueta, true)
    if (mensaje) return setError(mensaje)
    onGuardar(servicioDesdeBorrador(servicio.id, servicio.tipo, borrador))
  }

  return (
    <EditorEnFila
      nombre={`${etiqueta}: ${servicio.descripcion}`}
      error={error}
      calculo={`Subtotal estimado servicio: ${formatearMoneda(subtotal)}`}
      claseCalculo="bg-servicios-soft text-servicios"
      onGuardar={guardar}
      onCancelar={onCancelar}
    >
      <CamposServicio
        prefijo="editar-servicio"
        tipo={servicio.tipo}
        borrador={borrador}
        onCambio={cambiar}
        otros={otros}
        duracionHoras={duracionHoras}
        editando
      />
    </EditorEnFila>
  )
}
