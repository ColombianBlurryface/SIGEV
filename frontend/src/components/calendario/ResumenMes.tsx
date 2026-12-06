/**
 * Tarjetas de resumen del mes que se está viendo: eventos activos, asistentes y días sin cupo.
 * Se calculan con todos los eventos del mes (sin los cancelados), sin importar los filtros.
 */
import { Card } from '@/components/ui/card'
import { diaLleno, fechaDe, mesCorto, mesLargo, mismoMes, numeroDeDia } from '@/lib/calendario'
import { formatearNumero } from '@/lib/formato'
import type { EventoCalendario } from '@/types/evento'

const unir = (textos: string[]) =>
  textos.length <= 1 ? (textos[0] ?? '') : `${textos.slice(0, -1).join(', ')} y ${textos[textos.length - 1]}`

export function ResumenMes({ eventos, activos, foco }: { eventos: EventoCalendario[]; activos: Map<string, number>; foco: string }) {
  const delMes = eventos.filter((e) => e.estado !== 'cancelado' && mismoMes(fechaDe(e), foco))
  const asistentes = delMes.reduce((total, e) => total + e.asistentes, 0)
  const confirmados = delMes.filter((e) => e.estado === 'confirmado').length
  const enPlanificacion = delMes.filter((e) => e.estado === 'planificacion').length
  const llenos = [...activos]
    .filter(([fecha, cantidad]) => mismoMes(fecha, foco) && diaLleno(cantidad))
    .map(([fecha]) => fecha)
    .sort()

  const tarjetas = [
    {
      titulo: `Eventos en ${mesLargo(foco)}`,
      valor: `${delMes.length} ${delMes.length === 1 ? 'evento' : 'eventos'}`,
      detalle: `${confirmados} ${confirmados === 1 ? 'confirmado' : 'confirmados'} · ${enPlanificacion} en planificación`,
    },
    {
      titulo: 'Asistentes del mes',
      valor: formatearNumero(asistentes),
      detalle: delMes.length ? `Promedio de ${formatearNumero(Math.round(asistentes / delMes.length))} por evento` : 'Sin eventos activos',
    },
    {
      titulo: 'Días llenos',
      valor: `${llenos.length} ${llenos.length === 1 ? 'día' : 'días'}`,
      detalle: llenos.length
        ? `${unir(llenos.map((f) => String(numeroDeDia(f))))} de ${mesCorto(foco)}: sin cupo`
        : 'Todos los días tienen cupo',
    },
  ]

  return (
    <div className="grid grid-cols-3 gap-2 sm:gap-4">
      {tarjetas.map(({ titulo, valor, detalle }) => (
        <Card key={titulo} className="flex min-w-0 flex-col gap-0.5 rounded-[14px] px-3 py-3 sm:px-[18px]">
          <span className="text-[11.5px] font-semibold text-muted-foreground sm:text-[12.5px]">{titulo}</span>
          <span className="font-display text-base font-bold sm:text-2xl">{valor}</span>
          <span className="text-[13px] text-subtle max-sm:hidden">{detalle}</span>
        </Card>
      ))}
    </div>
  )
}
