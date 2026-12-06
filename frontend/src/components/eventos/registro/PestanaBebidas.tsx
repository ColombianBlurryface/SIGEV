/**
 * Pestaña "Bebidas" (HU-03 y HU-13).
 *
 * Las bebidas se registran en dos grupos independientes (HU-13, RN-08): bebidas generales
 * (cerveza, vino, gaseosa...) y bar de coctelería (licores fuertes). Un selector arriba elige
 * el grupo; cada uno muestra solo sus productos, su tabla y su subtotal.
 *
 * Dentro de cada grupo hay dos formas de consumo:
 * - Individual por persona: se indican las unidades por persona (ej. 2 cervezas).
 * - Compartida por botella: se calcula con el volumen de la botella y el tamaño de cada porción.
 */
import { Calculator, Plus, RotateCw, Trash2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { FormField } from '@/components/ui/form-field'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { useCatalogo } from '@/hooks/useCatalogo'
import { calcularProducto } from '@/lib/calculos'
import { ORDEN_TIPOS_BEBIDA, TIPOS_BEBIDA, type TipoBebida } from '@/lib/categorias'
import { formatearMoneda, formatearNumero } from '@/lib/formato'
import { PRECIO_MAX } from '@/lib/limites'
import { esUnidadesPorPersonaValida, MENSAJE_UNIDADES_POR_PERSONA } from '@/lib/reglasBebidas'
import { GRUPO_SEGMENTOS, SEGMENTO, SEGMENTO_INACTIVO } from '@/lib/segmentos'
import { cn } from '@/lib/utils'
import { CalculadoraCocteles } from '@/components/catalogo/CalculadoraCocteles'
import type { ProductoCatalogo } from '@/types/catalogo'
import type { BebidaAgregada } from '@/types/registro'

type ModoConsumo = 'individual' | 'compartida'

// Tabla cuando hay ancho suficiente; si no (celular, o al lado del resumen), cada bebida es una tarjeta con sus datos
// etiquetados. Depende del ancho de la tabla, no del de la pantalla.
const COLUMNAS =
  'grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2.5 gap-y-1.5 @[44rem]:grid-cols-[minmax(0,1fr)_92px_104px_80px_92px_104px_36px]'
const CELDA =
  'before:mr-1 before:text-muted-foreground before:content-[attr(data-etiqueta)] @[44rem]:text-right @[44rem]:before:content-none'

const modoDe = (p: ProductoCatalogo): ModoConsumo => (p.tipo_calculo === 'botella_compartida' ? 'compartida' : 'individual')
const porcionesPorBotella = (p: ProductoCatalogo) => Number(p.volumen_botella_ml) / Number(p.tamano_porcion_ml)

function describirConsumo(bebida: BebidaAgregada) {
  return modoDe(bebida.producto) === 'compartida'
    ? `Porción ${formatearNumero(bebida.producto.tamano_porcion_ml)} ml`
    : `${formatearNumero(bebida.porcion)} und/persona`
}

interface PestanaBebidasProps {
  asistentes: number
  bebidas: BebidaAgregada[]
  onAgregar: (bebida: BebidaAgregada) => void
  onQuitar: (productoId: number) => void
}

export function PestanaBebidas({ asistentes, bebidas, onAgregar, onQuitar }: PestanaBebidasProps) {
  const { productos, cargando, error, recargar } = useCatalogo()
  const [tipo, setTipo] = useState<TipoBebida>('bebida_general')
  const [modo, setModo] = useState<ModoConsumo>('individual')
  const [productoId, setProductoId] = useState('')
  const [unidades, setUnidades] = useState('')
  // Valor unitario de esta bebida en este evento (QA-04). Vacío = sin valor: el catálogo puede no traer precio
  const [precio, setPrecio] = useState('')
  const [errorForm, setErrorForm] = useState<string | null>(null)

  const agregadas = new Set(bebidas.map((b) => b.producto.id))
  // Solo se ofrecen productos del grupo elegido: nunca se mezclan generales con coctelería
  const disponibles = productos.filter((p) => p.clasificacion === tipo && modoDe(p) === modo && !agregadas.has(p.id))
  const bebidasDelTipo = bebidas.filter((b) => b.producto.clasificacion === tipo)
  const productoCatalogo = productos.find((p) => p.id === Number(productoId)) ?? null
  const precioNumero = precio.trim() === '' ? 0 : Number(precio)
  const precioValido = Number.isFinite(precioNumero) && precioNumero >= 0 && precioNumero <= PRECIO_MAX
  const errorPrecio =
    precio.trim() === '' || precioValido
      ? undefined
      : precioNumero > PRECIO_MAX
        ? `El valor no puede pasar de $${formatearNumero(PRECIO_MAX)}.`
        : 'El valor unitario debe ser 0 o más.'
  // Con el valor escrito en el evento, todos los cálculos (vista previa, subtotal y resumen) usan ese precio
  const producto = productoCatalogo ? { ...productoCatalogo, precio_unitario: String(precioValido ? precioNumero : 0) } : null
  // RF-22, RN-15: las unidades por persona de una bebida individual son un entero de 1 a 10
  const unidadesNumero = Number(unidades)
  const unidadesValidas = esUnidadesPorPersonaValida(unidades)
  const listo = producto !== null && (modo === 'compartida' || unidadesValidas)
  // En las compartidas la porción viene del catálogo (tamaño de la copa); en las individuales la escribe el usuario
  const porcionEnvio = modo === 'compartida' ? Number(producto?.porcion_por_persona ?? 0) : unidadesNumero
  const vistaPrevia = listo && producto ? calcularProducto(producto, porcionEnvio, asistentes) : null
  const subtotal = bebidasDelTipo.reduce((suma, b) => suma + calcularProducto(b.producto, b.porcion, asistentes).costo, 0)
  const etiquetaTipo = TIPOS_BEBIDA[tipo].etiqueta

  // Al cambiar de grupo se limpia el formulario. Si se pasa a bar de coctelería, se posiciona
  // directamente en cócteles (modo individual por persona, HU-44/HU-45). Si el grupo no tiene
  // productos en el modo actual, se alterna al otro modo disponible.
  function cambiarTipo(nuevo: TipoBebida) {
    setTipo(nuevo)
    if (nuevo === 'bar_cocteleria') {
      setModo('individual')
    } else {
      const tieneModoActual = productos.some((p) => p.clasificacion === nuevo && modoDe(p) === modo)
      const tieneOtroModo = productos.some((p) => p.clasificacion === nuevo && modoDe(p) !== modo)
      if (!tieneModoActual && tieneOtroModo) setModo(modo === 'individual' ? 'compartida' : 'individual')
    }
    setProductoId('')
    setUnidades('')
    setPrecio('')
    setErrorForm(null)
  }

  function cambiarModo(nuevo: ModoConsumo) {
    setModo(nuevo)
    setProductoId('')
    setUnidades('')
    setPrecio('')
    setErrorForm(null)
  }

  function elegirProducto(id: string) {
    setProductoId(id)
    setErrorForm(null)
    const elegido = productos.find((p) => p.id === Number(id))
    setUnidades(elegido && modoDe(elegido) === 'individual' ? String(Number(elegido.porcion_por_persona)) : '')
    // Si el catálogo trae precio se propone ese, y se puede cambiar; si no, queda vacío para escribirlo
    setPrecio(elegido && Number(elegido.precio_unitario) > 0 ? String(Number(elegido.precio_unitario)) : '')
  }

  function agregar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault()
    if (!producto) return setErrorForm('Selecciona una bebida del catálogo.')
    if (modo === 'individual' && !unidadesValidas) return setErrorForm(MENSAJE_UNIDADES_POR_PERSONA)
    if (!precioValido) return setErrorForm(errorPrecio ?? 'El valor unitario debe ser 0 o más.')

    onAgregar({ producto, porcion: porcionEnvio })
    setProductoId('')
    setUnidades('')
    setPrecio('')
    setErrorForm(null)
  }

  let textoCalculo = 'Elige una bebida para ver la cantidad calculada con el margen del 10%.'
  if (vistaPrevia && producto) {
    const base =
      modo === 'compartida'
        ? `${formatearNumero(porcionesPorBotella(producto))} porciones por botella → ${formatearNumero(vistaPrevia.neto)} botellas netas`
        : `${formatearNumero(asistentes)} asistentes × ${formatearNumero(unidadesNumero)} = ${formatearNumero(vistaPrevia.neto)} und netas`
    const costo = precioNumero > 0 ? formatearMoneda(vistaPrevia.costo) : 'sin valor unitario'
    textoCalculo = `${base} · ${formatearNumero(vistaPrevia.conMargen)} ${vistaPrevia.unidad} con margen · ${costo}`
  }

  return (
    <div className="flex flex-col gap-4">
      <div role="group" aria-label="Tipo de bebida" className="grid gap-2.5 sm:grid-cols-2">
        {ORDEN_TIPOS_BEBIDA.map((valor) => {
          const { etiqueta, icono: Icono } = TIPOS_BEBIDA[valor]
          const cantidad = bebidas.filter((b) => b.producto.clasificacion === valor).length
          const activo = tipo === valor
          return (
            <button
              key={valor}
              type="button"
              aria-pressed={activo}
              aria-label={`${etiqueta} (${cantidad} agregadas)`}
              onClick={() => cambiarTipo(valor)}
              className={cn(
                'flex cursor-pointer items-center gap-3 rounded-xl border-2 px-4 py-3 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring',
                activo ? 'border-bebidas bg-bebidas-soft' : 'border-border bg-card hover:bg-muted',
              )}
            >
              <span
                aria-hidden="true"
                className={cn('flex size-9 items-center justify-center rounded-lg', activo ? 'bg-bebidas text-card' : 'bg-chip text-muted-foreground')}
              >
                <Icono className="size-[18px]" />
              </span>
              <span className="flex flex-1 flex-col">
                <span className={cn('text-sm font-bold', activo && 'text-bebidas')}>{etiqueta}</span>
                <span className="text-xs text-muted-foreground">
                  {valor === 'bebida_general' ? 'Cerveza, vino, champaña, gaseosa' : 'Licores para tragos y cócteles'}
                </span>
              </span>
              <span className={cn('rounded-full px-2 py-0.5 text-xs font-bold', cantidad > 0 ? 'bg-success-soft text-success-foreground' : 'bg-chip text-subtle')}>{cantidad}</span>
            </button>
          )
        })}
      </div>

      <Card className="p-5">
        <form onSubmit={agregar} noValidate className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-bold">Agregar · {etiquetaTipo.toLowerCase()}</h2>
            <div role="group" aria-label="Forma de consumo" className={GRUPO_SEGMENTOS}>
              {(
                tipo === 'bar_cocteleria'
                  ? ([
                      ['individual', 'Cócteles (por persona)'],
                      ['compartida', 'Licores (por botella)'],
                    ] as const)
                  : ([
                      ['individual', 'Individual por persona'],
                      ['compartida', 'Compartida por botella'],
                    ] as const)
              ).map(([valor, etiqueta]) => (
                <button
                  key={valor}
                  type="button"
                  aria-pressed={modo === valor}
                  onClick={() => cambiarModo(valor)}
                  className={cn(
                    SEGMENTO,
                    'h-[34px] px-3.5 text-[13px]',
                    modo === valor ? 'bg-bebidas text-card' : SEGMENTO_INACTIVO,
                  )}
                >
                  {etiqueta}
                </button>
              ))}
            </div>
          </div>

          {error && (
            <div className="flex flex-col items-start gap-3">
              <Alert variant="error">{error}</Alert>
              <Button variant="secondary" size="sm" onClick={recargar}>
                <RotateCw aria-hidden="true" />
                Reintentar
              </Button>
            </div>
          )}

          {cargando ? (
            <div className="grid gap-3.5 md:grid-cols-4">
              <Skeleton className="h-12 md:col-span-2" />
              <Skeleton className="h-12" />
              <Skeleton className="h-12" />
            </div>
          ) : (
            !error && (
              <>
                <div className="grid items-start gap-3.5 md:grid-cols-4">
                  <FormField
                    id="bebida-producto"
                    label={tipo === 'bar_cocteleria' && modo === 'individual' ? 'Cóctel' : 'Producto'}
                    className="md:col-span-2"
                  >
                    <Select id="bebida-producto" value={productoId} onChange={(e) => elegirProducto(e.target.value)}>
                      <option value="" disabled>
                        {disponibles.length
                          ? tipo === 'bar_cocteleria' && modo === 'individual'
                            ? 'Selecciona un cóctel'
                            : 'Selecciona una bebida'
                          : tipo === 'bar_cocteleria'
                            ? modo === 'individual'
                              ? 'No hay cócteles disponibles (regístralos en Catálogo → Recetas de Cóctel)'
                              : 'No hay más licores por botella de este grupo'
                            : 'No hay más bebidas de este grupo y consumo'}
                      </option>
                      {disponibles.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.nombre}
                        </option>
                      ))}
                    </Select>
                  </FormField>

                  {modo === 'individual' ? (
                    <FormField
                      id="bebida-unidades"
                      label={tipo === 'bar_cocteleria' ? 'Cócteles por persona' : 'Unidades por persona'}
                      hint="Número entero de 1 a 10"
                      error={unidades.trim() !== '' && !unidadesValidas ? MENSAJE_UNIDADES_POR_PERSONA : undefined}
                    >
                      <Input
                        id="bebida-unidades"
                        type="text"
                        inputMode="numeric"
                        maxLength={3}
                        value={unidades}
                        onChange={(e) => {
                          setUnidades(e.target.value)
                          setErrorForm(null)
                        }}
                        disabled={!producto}
                        aria-invalid={unidades.trim() !== '' && !unidadesValidas}
                        aria-describedby={unidades.trim() !== '' && !unidadesValidas ? 'bebida-unidades-error' : undefined}
                      />
                    </FormField>
                  ) : (
                    <div className="flex flex-col gap-2">
                      <span className="text-sm font-semibold">Botella / porción</span>
                      <span className="flex h-12 items-center rounded-[10px] bg-muted px-3.5 text-[15px] font-semibold text-subtle">
                        {producto
                          ? `${formatearNumero(producto.volumen_botella_ml)} ml / ${formatearNumero(producto.tamano_porcion_ml)} ml`
                          : '—'}
                      </span>
                    </div>
                  )}

                  <FormField
                    id="bebida-precio"
                    label={modo === 'compartida' ? 'Valor por botella' : 'Valor unitario'}
                    error={errorPrecio}
                  >
                    <div className="relative">
                      <span aria-hidden="true" className="pointer-events-none absolute top-3.5 left-3.5 text-sm text-muted-foreground">
                        $
                      </span>
                      <Input
                        id="bebida-precio"
                        type="number"
                        min={0}
                        max={PRECIO_MAX}
                        step="any"
                        inputMode="decimal"
                        aria-invalid={Boolean(errorPrecio)}
                        value={precio}
                        onChange={(e) => {
                          setPrecio(e.target.value)
                          setErrorForm(null)
                        }}
                        placeholder="Opcional"
                        disabled={!productoCatalogo}
                        className="pl-8"
                      />
                    </div>
                  </FormField>
                </div>

                {errorForm && <Alert variant="error">{errorForm}</Alert>}

                <div className="flex flex-col gap-3.5 md:flex-row md:items-center">
                  <div
                    aria-live="polite"
                    className="flex flex-1 items-center gap-2.5 rounded-[10px] bg-bebidas-soft px-3.5 py-2.5 text-[13.5px] font-semibold text-bebidas"
                  >
                    <Calculator aria-hidden="true" className="size-[17px] shrink-0" />
                    {textoCalculo}
                  </div>
                  <Button type="submit" className="md:w-44" disabled={disponibles.length === 0}>
                    <Plus aria-hidden="true" />
                    Agregar
                  </Button>
                </div>
              </>
            )
          )}
        </form>
      </Card>

      <Card className="@container overflow-hidden rounded-[14px]">
        <div
          className={`${COLUMNAS} hidden border-b border-border bg-muted px-[18px] py-3 text-[11.5px] font-bold tracking-[0.04em] text-muted-foreground uppercase @[44rem]:grid`}
        >
          <span>Bebida</span>
          <span>Tipo</span>
          <span>Consumo</span>
          <span className="text-right">Neto</span>
          <span className="text-right">Con margen</span>
          <span className="text-right">Costo</span>
          <span />
        </div>

        {bebidasDelTipo.length === 0 ? (
          <p className="px-[18px] py-8 text-center text-sm text-subtle">
            Todavía no has agregado {etiquetaTipo.toLowerCase()} a este evento.
          </p>
        ) : (
          <ul>
            {bebidasDelTipo.map((bebida) => {
              const calculo = calcularProducto(bebida.producto, bebida.porcion, asistentes)
              const unidadCorta = calculo.unidad === 'botellas' ? 'bot.' : 'und'
              return (
                <li key={bebida.producto.id} className={`${COLUMNAS} border-b border-border px-[18px] py-3 text-sm`}>
                  <span className="truncate font-bold" title={bebida.producto.nombre}>
                    {bebida.producto.nombre}
                  </span>
                  <span className="col-span-2 row-start-2 flex flex-wrap gap-x-4 gap-y-1 text-[13px] @[44rem]:contents @[44rem]:text-sm">
                    <span data-etiqueta="Tipo:" className={cn(CELDA, 'text-subtle @[44rem]:text-left')}>
                      {modoDe(bebida.producto) === 'compartida' ? 'Compartida' : 'Individual'}
                    </span>
                    <span data-etiqueta="Consumo:" className={cn(CELDA, 'text-subtle @[44rem]:text-left')}>
                      {describirConsumo(bebida)}
                    </span>
                    <span data-etiqueta="Neto:" className={CELDA}>
                      {formatearNumero(calculo.neto)} {unidadCorta}
                    </span>
                    <span data-etiqueta="Con margen:" className={`${CELDA} font-bold`}>
                      {formatearNumero(calculo.conMargen)} {unidadCorta}
                    </span>
                    <span
                      data-etiqueta="Costo:"
                      className={cn(CELDA, Number(bebida.producto.precio_unitario) === 0 && 'text-muted-foreground')}
                    >
                      {Number(bebida.producto.precio_unitario) === 0 ? 'Sin valor' : formatearMoneda(calculo.costo)}
                    </span>
                  </span>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => onQuitar(bebida.producto.id)}
                    aria-label={`Quitar ${bebida.producto.nombre}`}
                    className="col-start-2 row-start-1 size-8 text-muted-foreground @[44rem]:col-start-auto @[44rem]:row-start-auto"
                  >
                    <Trash2 className="!size-4" />
                  </Button>
                </li>
              )
            })}
          </ul>
        )}

        <div className="flex justify-between px-[18px] py-3 text-sm">
          <span className="text-subtle">Subtotal {etiquetaTipo.toLowerCase()} · redondeo hacia arriba</span>
          <span className="font-bold">{formatearMoneda(subtotal)}</span>
        </div>
      </Card>

      {/* HU-45: Botellas consolidadas a comprar para coctelería */}
      {tipo === 'bar_cocteleria' && (
        <CalculadoraCocteles asistentes={asistentes} bebidas={bebidas} />
      )}
    </div>
  )
}
