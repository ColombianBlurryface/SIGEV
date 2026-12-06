/**
 * Paso 2 del registro de eventos: pestañas para agregar alimentos (HU-02), bebidas (HU-03),
 * mobiliario (HU-04, relacionado con el inventario en HU-12) y servicios adicionales (HU-05, HU-48),
 * con un resumen lateral de costos. La pestaña abierta se pinta con el color de su apartado y cada una dice cuántos ítems
 * tiene o que sigue sin agregar, para que no se quede nada por llenar.
 */
import { Check } from 'lucide-react'
import { useState } from 'react'
import { CATEGORIAS, type Categoria } from '@/lib/categorias'
import { cn } from '@/lib/utils'
import type {
  AlimentoAgregado,
  BebidaAgregada,
  MobiliarioAgregado,
  RequerimientosEvento,
  ServicioAgregado,
} from '@/types/registro'
import { PestanaAlimentos } from './PestanaAlimentos'
import { PestanaBebidas } from './PestanaBebidas'
import { PestanaMobiliario } from './PestanaMobiliario'
import { Alert } from '@/components/ui/alert'
import { etiquetaServicio } from '@/lib/categorias'
import { formatearNumero } from '@/lib/formato'
import { describirHoras, serviciosFueraDeDuracion } from '@/lib/reglasServicios'
import { PestanaServicios } from './PestanaServicios'
import { ResumenRequerimientos } from './ResumenRequerimientos'

const PESTANAS: Categoria[] = ['alimentos', 'bebidas', 'mobiliario', 'servicios']

const PESTANA_ACTIVA: Record<Categoria, string> = {
  alimentos: 'border-alimentos bg-alimentos-soft text-alimentos',
  bebidas: 'border-bebidas bg-bebidas-soft text-bebidas',
  mobiliario: 'border-mobiliario bg-mobiliario-soft text-mobiliario',
  servicios: 'border-servicios bg-servicios-soft text-servicios',
}

const ICONO_ACTIVO: Record<Categoria, string> = {
  alimentos: 'bg-alimentos text-card',
  bebidas: 'bg-bebidas text-card',
  mobiliario: 'bg-mobiliario text-card',
  servicios: 'bg-servicios text-card',
}

// «1 agregado», «2 agregadas»: la palabra concuerda con el nombre del apartado
const describirContenido = (categoria: Categoria, cantidad: number) => {
  if (cantidad === 0) return 'Sin agregar'
  const palabra = categoria === 'bebidas' ? 'agregada' : 'agregado'
  return `${cantidad} ${palabra}${cantidad === 1 ? '' : 's'}`
}

interface PasoRequerimientosProps {
  asistentes: number
  // Duración del evento en horas (NaN si todavía no es válida): tope de las horas de cada servicio (RN-18)
  duracionHoras: number
  requerimientos: RequerimientosEvento
  onCambio: (requerimientos: RequerimientosEvento) => void
}

export function PasoRequerimientos({ asistentes, duracionHoras, requerimientos, onCambio }: PasoRequerimientosProps) {
  const [activa, setActiva] = useState<Categoria>('alimentos')
  const conteo: Record<Categoria, number> = {
    alimentos: requerimientos.alimentos.length,
    bebidas: requerimientos.bebidas.length,
    mobiliario: requerimientos.mobiliario.length,
    servicios: requerimientos.servicios.length,
  }

  // RN-18 / HU-48: Solo se validan horas sobre servicios con modalidad 'por_hora'
  const serviciosPorHora = requerimientos.servicios.filter(
    (s) => s.tipo_cobro === 'por_hora' && typeof s.horas === 'number'
  )
  const serviciosExcedidos = serviciosFueraDeDuracion(serviciosPorHora, duracionHoras)

  const agregarAlimento = (alimento: AlimentoAgregado) =>
    onCambio({ ...requerimientos, alimentos: [...requerimientos.alimentos, alimento] })
  // Editar reemplaza la línea en su mismo sitio; todo lo demás (subtotales, resumen y lo que se guarda) sale de esta lista
  const editarAlimento = (cambiado: AlimentoAgregado) =>
    onCambio({ ...requerimientos, alimentos: requerimientos.alimentos.map((a) => (a.producto.id === cambiado.producto.id ? cambiado : a)) })
  const quitarAlimento = (productoId: number) =>
    onCambio({ ...requerimientos, alimentos: requerimientos.alimentos.filter((a) => a.producto.id !== productoId) })
  const agregarBebida = (bebida: BebidaAgregada) => onCambio({ ...requerimientos, bebidas: [...requerimientos.bebidas, bebida] })
  const editarBebida = (cambiada: BebidaAgregada) =>
    onCambio({ ...requerimientos, bebidas: requerimientos.bebidas.map((b) => (b.producto.id === cambiada.producto.id ? cambiada : b)) })
  const quitarBebida = (productoId: number) =>
    onCambio({ ...requerimientos, bebidas: requerimientos.bebidas.filter((b) => b.producto.id !== productoId) })
  // Un mismo elemento del inventario no se repite: si ya está, se suma la cantidad a la línea existente
  const agregarMobiliario = (item: MobiliarioAgregado) => {
    const existente = item.productoId !== null && requerimientos.mobiliario.find((m) => m.productoId === item.productoId)
    const mobiliario = existente
      ? requerimientos.mobiliario.map((m) =>
          m === existente ? { ...m, cantidad: m.cantidad + item.cantidad, referencia: item.referencia || m.referencia } : m,
        )
      : [...requerimientos.mobiliario, item]
    onCambio({ ...requerimientos, mobiliario })
  }
  const editarMobiliario = (cambiado: MobiliarioAgregado) =>
    onCambio({ ...requerimientos, mobiliario: requerimientos.mobiliario.map((m) => (m.id === cambiado.id ? cambiado : m)) })
  const quitarMobiliario = (id: string) =>
    onCambio({ ...requerimientos, mobiliario: requerimientos.mobiliario.filter((m) => m.id !== id) })
  const agregarServicio = (servicio: ServicioAgregado) =>
    onCambio({ ...requerimientos, servicios: [...requerimientos.servicios, servicio] })
  const editarServicio = (cambiado: ServicioAgregado) =>
    onCambio({ ...requerimientos, servicios: requerimientos.servicios.map((s) => (s.id === cambiado.id ? cambiado : s)) })
  const quitarServicio = (id: string) =>
    onCambio({ ...requerimientos, servicios: requerimientos.servicios.filter((s) => s.id !== id) })

  return (
    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
      <div className="flex min-w-0 flex-col gap-4">
        {serviciosExcedidos.length > 0 && (
          <Alert variant="warning">
            <strong>Hay servicios que duran más que el evento ({formatearNumero(duracionHoras)} h).</strong>{' '}
            {serviciosExcedidos
              .map((s) => `${etiquetaServicio(s.tipo)} (${describirHoras(s.horas ?? 0)})`)
              .join(', ')}
            . Edita sus horas o quítalos en la pestaña Servicios adicionales para poder continuar.
          </Alert>
        )}
        <div role="tablist" aria-label="Tipo de requerimiento" className="grid grid-cols-2 border-b border-border sm:grid-cols-4">
          {PESTANAS.map((categoria) => {
            const { etiqueta, icono: Icono, clases } = CATEGORIAS[categoria]
            const seleccionada = categoria === activa
            const llena = conteo[categoria] > 0
            return (
              <button
                key={categoria}
                type="button"
                role="tab"
                id={`pestana-${categoria}`}
                aria-selected={seleccionada}
                aria-controls={`panel-${categoria}`}
                onClick={() => setActiva(categoria)}
                className={cn(
                  '-mb-px flex min-w-0 cursor-pointer flex-col justify-between gap-1.5 rounded-t-[10px] border-b-4 px-2.5 py-2.5 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring',
                  seleccionada
                    ? PESTANA_ACTIVA[categoria]
                    : cn('border-transparent hover:bg-muted', llena ? 'text-foreground' : 'text-muted-foreground'),
                )}
              >
                <span className="flex items-center gap-2.5 text-[15px] font-bold leading-tight">
                  <span
                    aria-hidden="true"
                    className={cn(
                      'flex size-7 shrink-0 items-center justify-center rounded-lg',
                      seleccionada ? ICONO_ACTIVO[categoria] : llena ? clases : 'bg-chip text-muted-foreground',
                    )}
                  >
                    <Icono className="size-4" />
                  </span>
                  {etiqueta}
                </span>{' '}
                <span
                  className={cn(
                    'flex items-center gap-1 text-xs font-bold',
                    llena ? 'text-success-foreground' : seleccionada ? 'text-subtle' : 'text-muted-foreground',
                  )}
                >
                  {llena && <Check aria-hidden="true" className="size-3.5" strokeWidth={3} />}
                  {describirContenido(categoria, conteo[categoria])}
                </span>
              </button>
            )
          })}
        </div>

        <div
          role="tabpanel"
          id="panel-alimentos"
          aria-labelledby="pestana-alimentos"
          hidden={activa !== 'alimentos'}
          className={cn(activa !== 'alimentos' && 'hidden')}
        >
          <PestanaAlimentos
            asistentes={asistentes}
            alimentos={requerimientos.alimentos}
            onAgregar={agregarAlimento}
            onEditar={editarAlimento}
            onQuitar={quitarAlimento}
          />
        </div>

        <div
          role="tabpanel"
          id="panel-bebidas"
          aria-labelledby="pestana-bebidas"
          hidden={activa !== 'bebidas'}
          className={cn(activa !== 'bebidas' && 'hidden')}
        >
          <PestanaBebidas
            asistentes={asistentes}
            bebidas={requerimientos.bebidas}
            onAgregar={agregarBebida}
            onEditar={editarBebida}
            onQuitar={quitarBebida}
          />
        </div>

        <div
          role="tabpanel"
          id="panel-mobiliario"
          aria-labelledby="pestana-mobiliario"
          hidden={activa !== 'mobiliario'}
          className={cn(activa !== 'mobiliario' && 'hidden')}
        >
          <PestanaMobiliario
            asistentes={asistentes}
            mobiliario={requerimientos.mobiliario}
            onAgregar={agregarMobiliario}
            onEditar={editarMobiliario}
            onQuitar={quitarMobiliario}
          />
        </div>

        <div
          role="tabpanel"
          id="panel-servicios"
          aria-labelledby="pestana-servicios"
          hidden={activa !== 'servicios'}
          className={cn(activa !== 'servicios' && 'hidden')}
        >
          <PestanaServicios
            servicios={requerimientos.servicios}
            duracionHoras={duracionHoras}
            onAgregar={agregarServicio}
            onEditar={editarServicio}
            onQuitar={quitarServicio}
          />
        </div>
      </div>

      <div className="xl:sticky xl:top-0">
        <ResumenRequerimientos requerimientos={requerimientos} asistentes={asistentes} />
      </div>
    </div>
  )
}