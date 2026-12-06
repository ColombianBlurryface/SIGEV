/**
 * Edición en la fila de una bebida ya agregada: unidades por persona (solo las individuales) y valor en este evento.
 * En una compartida la porción viene del catálogo y no se escribe, igual que al agregarla.
 */
import { useState } from 'react'
import { formatearNumero } from '@/lib/formato'
import {
  describirCalculoBebida,
  errorPrecioEvento,
  esUnidadesPorPersonaValida,
  leerPrecioEvento,
  MENSAJE_UNIDADES_POR_PERSONA,
} from '@/lib/reglasBebidas'
import type { BebidaAgregada } from '@/types/registro'
import { CampoPrecioBebida, CampoUnidadesPersona, DatoBotella } from './CamposRequerimiento'
import { EditorEnFila } from './EdicionEnFila'

interface EditarBebidaProps {
  bebida: BebidaAgregada
  asistentes: number
  onGuardar: (bebida: BebidaAgregada) => void
  onCancelar: () => void
}

export function EditarBebida({ bebida, asistentes, onGuardar, onCancelar }: EditarBebidaProps) {
  const compartida = bebida.producto.tipo_calculo === 'botella_compartida'
  const [unidades, setUnidades] = useState(compartida ? '' : String(bebida.porcion))
  const [precio, setPrecio] = useState(Number(bebida.producto.precio_unitario) > 0 ? String(Number(bebida.producto.precio_unitario)) : '')
  const [error, setError] = useState<string | null>(null)

  const errorPrecio = errorPrecioEvento(precio)
  const unidadesValidas = compartida || esUnidadesPorPersonaValida(unidades)
  const porcion = compartida ? bebida.porcion : Number(unidades)
  const producto = { ...bebida.producto, precio_unitario: String(errorPrecio ? 0 : leerPrecioEvento(precio)) }

  function guardar() {
    if (!unidadesValidas) return setError(MENSAJE_UNIDADES_POR_PERSONA)
    if (errorPrecio) return setError(errorPrecio)
    onGuardar({ producto, porcion })
  }

  return (
    <EditorEnFila
      nombre={bebida.producto.nombre}
      error={error}
      calculo={unidadesValidas ? describirCalculoBebida(producto, porcion, asistentes) : undefined}
      claseCalculo="bg-bebidas-soft text-bebidas"
      onGuardar={guardar}
      onCancelar={onCancelar}
    >
      {compartida ? (
        <DatoBotella
          volumen={formatearNumero(bebida.producto.volumen_botella_ml)}
          porcion={formatearNumero(bebida.producto.tamano_porcion_ml)}
        />
      ) : (
        <CampoUnidadesPersona
          id="editar-bebida-unidades"
          etiqueta={bebida.producto.clasificacion === 'bar_cocteleria' ? 'Cócteles por persona' : 'Unidades por persona'}
          valor={unidades}
          onCambio={(valor) => {
            setUnidades(valor)
            setError(null)
          }}
          autoFocus
        />
      )}
      <CampoPrecioBebida
        id="editar-bebida-precio"
        etiqueta={compartida ? 'Valor por botella' : 'Valor unitario'}
        valor={precio}
        onCambio={(valor) => {
          setPrecio(valor)
          setError(null)
        }}
        autoFocus={compartida}
      />
    </EditorEnFila>
  )
}
