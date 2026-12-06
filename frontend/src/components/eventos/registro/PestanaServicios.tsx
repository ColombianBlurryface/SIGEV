/**
 * Pestaña "Servicios adicionales" (HU-05, HU-48): DJ, música, sonido, animación, etc.
 * RN-18: cada servicio admite de 1 a 5 unidades, tarifa obligatoria > 0 y sus horas no superan la duración del evento.
 * HU-48 (RF-47, RF-56): modalidad por servicio o por hora, con valor unitario y costo total que suma al presupuesto del evento.
 */
import { DollarSign, Music, Plus } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { FormField } from '@/components/ui/form-field'
import { Select } from '@/components/ui/select'
import { etiquetaServicio, TIPOS_SERVICIO } from '@/lib/categorias'
import { formatearMoneda, formatearNumero } from '@/lib/formato'
import {
  BORRADOR_SERVICIO,
  costoServicio,
  describirHoras,
  errorServicio,
  leerHoras,
  servicioDesdeBorrador,
  type BorradorServicio,
} from '@/lib/reglasServicios'
import type { ServicioAgregado } from '@/types/registro'
import { CamposServicio } from './CamposServicio'
import { AccionesFila } from './EdicionEnFila'
import { EditarServicio } from './EditarServicio'

interface PestanaServiciosProps {
  servicios: ServicioAgregado[]
  // Duración del evento en horas: tope de las horas de cada servicio
  duracionHoras: number
  onAgregar: (servicio: ServicioAgregado) => void
  onEditar: (servicio: ServicioAgregado) => void
  onQuitar: (id: string) => void
}

export function PestanaServicios({ servicios, duracionHoras, onAgregar, onEditar, onQuitar }: PestanaServiciosProps) {
  const [tipo, setTipo] = useState('')
  const [borrador, setBorrador] = useState<BorradorServicio>(BORRADOR_SERVICIO)
  const [errorForm, setErrorForm] = useState<string | null>(null)
  // Servicio abierto para editar (solo uno a la vez)
  const [editando, setEditando] = useState<string | null>(null)

  // Cálculo de subtotal dinámico para vista previa en el formulario
  const subtotalEstimado = costoServicio(
    borrador.tipoCobro,
    Number(borrador.valorUnitario) || 0,
    leerHoras(borrador.horas) ?? 0,
    Number(borrador.unidades) || 1,
  )

  function cambiar(cambios: Partial<BorradorServicio>) {
    setBorrador((anterior) => ({ ...anterior, ...cambios }))
    setErrorForm(null)
  }

  function agregar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault()
    const mensaje = errorServicio(tipo, borrador, servicios, duracionHoras, etiquetaServicio(tipo))
    if (mensaje) return setErrorForm(mensaje)

    onAgregar(servicioDesdeBorrador(crypto.randomUUID(), tipo, borrador))

    // Resetear formulario
    setTipo('')
    setBorrador(BORRADOR_SERVICIO)
    setErrorForm(null)
  }

  return (
    <div className="flex flex-col gap-4">
      <Card className="p-5">
        <form onSubmit={agregar} noValidate className="flex flex-col gap-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-base font-bold">Agregar servicio adicional</h2>
            <span className="flex items-center gap-1.5 text-[12.5px] text-muted-foreground">
              <DollarSign aria-hidden="true" className="size-3.5" />
              Suma al presupuesto del evento
            </span>
          </div>

          <div className="grid items-start gap-3.5 md:grid-cols-4">
            <FormField id="servicio-tipo" label="Tipo de servicio">
              <Select id="servicio-tipo" value={tipo} onChange={(e) => setTipo(e.target.value)}>
                <option value="" disabled>
                  Selecciona un tipo
                </option>
                {TIPOS_SERVICIO.map(({ valor, etiqueta }) => (
                  <option key={valor} value={valor}>
                    {etiqueta}
                  </option>
                ))}
              </Select>
            </FormField>

            <CamposServicio
              prefijo="servicio"
              tipo={tipo}
              borrador={borrador}
              onCambio={cambiar}
              otros={servicios}
              duracionHoras={duracionHoras}
            />

            <div className="flex items-center justify-between gap-3 md:col-span-4 md:mt-2">
              <div className="text-sm font-medium text-muted-foreground">
                Subtotal estimado servicio:{' '}
                <span className="font-bold text-foreground">
                  {formatearMoneda(subtotalEstimado)}
                </span>
              </div>
              <Button type="submit">
                <Plus aria-hidden="true" />
                Agregar servicio
              </Button>
            </div>
          </div>

          {errorForm && <Alert variant="error">{errorForm}</Alert>}
        </form>
      </Card>

      {servicios.length === 0 ? (
        <Card className="px-[18px] py-8 text-center text-sm text-subtle">
          Todavía no has agregado servicios adicionales a este evento.
        </Card>
      ) : (
        <ul aria-label="Servicios agregados" className="flex flex-col gap-2.5">
          {servicios.map((servicio) => {
            if (editando === servicio.id) {
              return (
                <li key={servicio.id}>
                  <Card className="overflow-hidden rounded-[14px]">
                    <EditarServicio
                      servicio={servicio}
                      otros={servicios.filter((s) => s.id !== servicio.id)}
                      duracionHoras={duracionHoras}
                      onGuardar={(cambiado) => {
                        onEditar(cambiado)
                        setEditando(null)
                      }}
                      onCancelar={() => setEditando(null)}
                    />
                  </Card>
                </li>
              )
            }
            const excede =
              servicio.tipo_cobro === 'por_hora' &&
              Number.isFinite(duracionHoras) &&
              Number(servicio.horas) > duracionHoras
            const costoItem =
              servicio.costo_total ??
              (servicio.tipo_cobro === 'por_hora'
                ? (Number(servicio.valor_unitario) || 0) * (Number(servicio.horas) || 0)
                : (Number(servicio.valor_unitario) || 0) * (Number(servicio.cantidad) || 1))

            return (
              <li key={servicio.id}>
                <Card className="flex flex-wrap items-center gap-x-3.5 gap-y-2 rounded-[14px] px-[18px] py-3.5">
                  <span
                    aria-hidden="true"
                    className="flex size-10 shrink-0 items-center justify-center rounded-[10px] bg-servicios-soft text-servicios"
                  >
                    <Music className="size-5" />
                  </span>
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="text-[14.5px] font-bold break-words">
                      {etiquetaServicio(servicio.tipo)} · {servicio.descripcion}
                    </span>
                    <span className="text-[13px] break-words text-muted-foreground">
                      {servicio.tipo_cobro === 'por_hora'
                        ? `Tarifa: $${(servicio.valor_unitario || 0).toLocaleString('es-CO')} / hora · ${describirHoras(servicio.horas || 0)}`
                        : `Tarifa: $${(servicio.valor_unitario || 0).toLocaleString('es-CO')} c/u · ${formatearNumero(servicio.cantidad)} und`}
                      {servicio.notas ? ` · ${servicio.notas}` : ''}
                    </span>
                    {excede && (
                      <span className="text-[12.5px] font-semibold text-destructive">
                        Dura más que el evento ({formatearNumero(duracionHoras)} h): edita las horas o quita el servicio.
                      </span>
                    )}
                  </div>
                  {/* En celular el costo y los botones bajan a su propia fila para no apretar el nombre */}
                  <div className="flex basis-full items-center justify-end gap-3.5 sm:basis-auto">
                    <span className="rounded-full bg-chip px-3 py-1 text-[13px] font-bold whitespace-nowrap text-primary">
                      ${costoItem.toLocaleString('es-CO')}
                    </span>
                    <AccionesFila
                      nombre={`${etiquetaServicio(servicio.tipo)}: ${servicio.descripcion}`}
                      onEditar={() => setEditando(servicio.id)}
                      onQuitar={() => onQuitar(servicio.id)}
                    />
                  </div>
                </Card>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}