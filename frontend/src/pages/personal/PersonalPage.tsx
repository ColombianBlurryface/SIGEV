/**
 * Página de Personal (HU-26 · RF-33, HU-27 · RF-34 y HU-55 · RF-62): a la izquierda el formulario para registrar a un
 * mesero o un cocinero (rol, nombre y datos de contacto) y a la derecha un solo listado con todo el personal, con
 * buscador, filtros por rol y la opción de eliminar.
 * No hay «editar»: si hubo un error al registrar a alguien, se elimina y se vuelve a registrar.
 */
import { RotateCw, Search } from 'lucide-react'
import { useState } from 'react'
import { FormularioPersonal } from '@/components/personal/FormularioPersonal'
import { ListaPersonal } from '@/components/personal/ListaPersonal'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { usePersonal } from '@/hooks/usePersonal'
import { normalizar } from '@/lib/formato'
import { ROLES_PERSONAL } from '@/lib/reglasRegistroPersonal'
import { cn } from '@/lib/utils'
import { ApiError } from '@/services/api'
import { personalService } from '@/services/personalService'
import type { Personal, RolPersonal } from '@/types/personal'

type Filtro = 'todos' | RolPersonal

export function PersonalPage() {
  const { personal, cargando, error, recargar } = usePersonal()
  const [busqueda, setBusqueda] = useState('')
  const [filtro, setFiltro] = useState<Filtro>('todos')
  const [eliminandoId, setEliminandoId] = useState<number | null>(null)
  const [aviso, setAviso] = useState<{ tipo: 'success' | 'error' | 'info'; texto: string } | null>(null)
  const termino = normalizar(busqueda.trim())
  const visibles = personal.filter(
    (p) => (filtro === 'todos' || p.rol === filtro) && (termino === '' || normalizar(`${p.nombre_completo} ${p.contacto}`).includes(termino)),
  )
  // Cuántos hay de cada rol (para el subtítulo y los filtros): se cuentan todos, sin importar la búsqueda
  const porRol = ROLES_PERSONAL.map((r) => ({ ...r, cantidad: personal.filter((p) => p.rol === r.valor).length }))
  const opciones: { valor: Filtro; etiqueta: string; cantidad: number }[] = [
    { valor: 'todos', etiqueta: 'Todos', cantidad: personal.length },
    ...porRol,
  ]
  // «7 meseros y 3 cocineros», con el singular cuando hay uno solo
  const detalleRoles = porRol.map((r) => `${r.cantidad} ${r.cantidad === 1 ? r.valor : r.plural}`).join(' y ')
  const rolFiltrado = porRol.find((r) => r.valor === filtro)
  const mensajeVacio =
    personal.length === 0
      ? 'Todavía no hay personal registrado.'
      : rolFiltrado && rolFiltrado.cantidad === 0
        ? `Todavía no hay ${rolFiltrado.plural} registrados.`
        : 'Nadie coincide con la búsqueda.'

  async function eliminar(persona: Personal) {
    setEliminandoId(persona.id)
    setAviso(null)
    try {
      await personalService.eliminar(persona.id)
      setAviso({ tipo: 'success', texto: `«${persona.nombre_completo}» fue eliminado y ya no aparece en el listado.` })
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        // Alguien más ya lo eliminó: se actualiza el listado y se explica
        setAviso({ tipo: 'info', texto: `«${persona.nombre_completo}» ya no existe o ya había sido eliminado.` })
      } else {
        setAviso({ tipo: 'error', texto: err instanceof ApiError ? err.message : `No fue posible eliminar al ${persona.rol}.` })
      }
    } finally {
      setEliminandoId(null)
      recargar()
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1.5">
        <h1 className="font-display text-3xl font-extrabold tracking-tight sm:text-4xl">Personal</h1>
        <p className="text-[15px] text-subtle">
          {cargando
            ? 'Cargando el personal…'
            : `${personal.length} ${personal.length === 1 ? 'persona registrada' : 'personas registradas'}: ${detalleRoles}. Es el personal que se podrá asignar a los eventos.`}
        </p>
      </header>

      <div className="grid items-start gap-6 xl:grid-cols-[360px_minmax(0,1fr)]">
        <Card className="flex flex-col gap-5 p-6 xl:sticky xl:top-0">
          <div className="flex flex-col gap-1">
            <h2 className="text-lg font-bold">Registrar personal</h2>
            <p className="text-[13.5px] text-subtle">Elige el rol y agrega a la persona con su nombre completo y cómo contactarla.</p>
          </div>
          <FormularioPersonal
            onRegistrado={() => {
              setAviso(null)
              recargar()
            }}
          />
        </Card>

        <div className="flex min-w-0 flex-col gap-4">
          <div className="relative">
            <label htmlFor="buscar-personal" className="sr-only">
              Buscar personal
            </label>
            <Search aria-hidden="true" className="pointer-events-none absolute top-3 left-3.5 size-[18px] text-muted-foreground" />
            <Input
              id="buscar-personal"
              type="search"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Buscar por nombre o contacto"
              className="h-11 pl-10 text-[14.5px]"
            />
          </div>

          <div role="group" aria-label="Filtrar por rol" className="flex flex-wrap gap-2">
            {opciones.map(({ valor, etiqueta, cantidad }) => {
              const activo = valor === filtro
              return (
                <button
                  key={valor}
                  type="button"
                  aria-pressed={activo}
                  onClick={() => setFiltro(valor)}
                  className={cn(
                    'h-[34px] cursor-pointer rounded-full border px-3.5 text-[13px] font-semibold outline-none focus-visible:ring-[3px] focus-visible:ring-ring',
                    activo
                      ? 'border-foreground bg-foreground text-background dark:border-primary dark:bg-primary dark:text-primary-foreground'
                      : 'border-border bg-card text-subtle hover:bg-muted',
                  )}
                >
                  {etiqueta} · {cantidad}
                </button>
              )
            })}
          </div>

          {aviso && <Alert variant={aviso.tipo}>{aviso.texto}</Alert>}

          {error && (
            <div className="flex flex-col items-start gap-3">
              <Alert variant="error">{error}</Alert>
              <Button variant="secondary" onClick={recargar}>
                <RotateCw aria-hidden="true" />
                Reintentar
              </Button>
            </div>
          )}

          {cargando ? (
            <Card className="flex flex-col gap-3 p-5">
              <Skeleton className="h-5 w-40" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </Card>
          ) : (
            !error && (
              <ListaPersonal
                personal={visibles}
                mensajeVacio={mensajeVacio}
                eliminandoId={eliminandoId}
                onEliminar={eliminar}
              />
            )
          )}
        </div>
      </div>
    </div>
  )
}
