/**
 * Edición en la fila de una línea de mobiliario ya agregada: cantidad y notas. En lo que no está en el inventario
 * («Otro») se edita la descripción. Para cambiar de elemento del inventario se quita la línea y se agrega otra.
 */
import { Users } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { FormField } from '@/components/ui/form-field'
import { Input } from '@/components/ui/input'
import { repartirMobiliario } from '@/lib/alquiler'
import { formatearNumero } from '@/lib/formato'
import { errorCantidadMobiliario, MAXIMO_MOBILIARIO, MENSAJE_DESCRIBE_ELEMENTO } from '@/lib/reglasMobiliario'
import type { MobiliarioAgregado } from '@/types/registro'
import { EditorEnFila } from './EdicionEnFila'

interface EditarMobiliarioProps {
  item: MobiliarioAgregado
  asistentes: number
  onGuardar: (item: MobiliarioAgregado) => void
  onCancelar: () => void
}

export function EditarMobiliario({ item, asistentes, onGuardar, onCancelar }: EditarMobiliarioProps) {
  const esOtro = item.productoId === null
  const [texto, setTexto] = useState(esOtro ? item.elemento : item.referencia)
  const [cantidad, setCantidad] = useState(String(item.cantidad))
  const [error, setError] = useState<string | null>(null)

  const errorCantidad = errorCantidadMobiliario(cantidad)
  const reparto = errorCantidad ? null : repartirMobiliario(Number(cantidad), item.disponible)

  function guardar() {
    if (esOtro && !texto.trim()) return setError(MENSAJE_DESCRIBE_ELEMENTO)
    if (errorCantidad) return setError(errorCantidad)
    onGuardar({ ...item, ...(esOtro ? { elemento: texto.trim() } : { referencia: texto.trim() }), cantidad: Number(cantidad) })
  }

  function escribirCantidad(valor: string) {
    setCantidad(valor)
    setError(null)
  }

  return (
    <EditorEnFila
      nombre={item.elemento}
      error={error}
      calculo={
        reparto && `${formatearNumero(Number(cantidad))} requeridas · ${formatearNumero(reparto.propias)} propias · ${formatearNumero(reparto.alquilar)} a alquilar`
      }
      claseCalculo="bg-mobiliario-soft text-mobiliario"
      onGuardar={guardar}
      onCancelar={onCancelar}
    >
      <FormField id="editar-mobiliario-cantidad" label="Cantidad requerida" hint={`Hasta ${formatearNumero(MAXIMO_MOBILIARIO)} unidades`}>
        <Input
          id="editar-mobiliario-cantidad"
          type="number"
          min={1}
          max={MAXIMO_MOBILIARIO}
          step={1}
          inputMode="numeric"
          value={cantidad}
          onChange={(e) => escribirCantidad(e.target.value)}
          autoFocus
        />
      </FormField>
      <FormField id="editar-mobiliario-referencia" label={esOtro ? 'Descripción del elemento' : 'Notas'} opcional={!esOtro} className="md:col-span-3">
        <Input
          id="editar-mobiliario-referencia"
          value={texto}
          onChange={(e) => {
            setTexto(e.target.value)
            setError(null)
          }}
          maxLength={200}
        />
      </FormField>
      <Button variant="secondary" size="sm" onClick={() => escribirCantidad(String(asistentes))} className="justify-self-start rounded-full md:col-span-4">
        <Users aria-hidden="true" />
        Igualar a asistentes ({formatearNumero(asistentes)})
      </Button>
    </EditorEnFila>
  )
}
