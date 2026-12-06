/** Edición en la fila de un alimento ya agregado: porción por persona y componentes del menú. */
import { useState } from 'react'
import { FormField } from '@/components/ui/form-field'
import { Input } from '@/components/ui/input'
import { describirCalculoAlimento, errorPorcionAlimento, esPorcionAlimentoValida, MENSAJE_PORCION_ALIMENTO } from '@/lib/reglasAlimentos'
import type { AlimentoAgregado } from '@/types/registro'
import { CampoPorcionAlimento } from './CamposRequerimiento'
import { EditorEnFila } from './EdicionEnFila'

interface EditarAlimentoProps {
  alimento: AlimentoAgregado
  asistentes: number
  onGuardar: (alimento: AlimentoAgregado) => void
  onCancelar: () => void
}

export function EditarAlimento({ alimento, asistentes, onGuardar, onCancelar }: EditarAlimentoProps) {
  const [porcion, setPorcion] = useState(String(alimento.porcion))
  const [componentes, setComponentes] = useState(alimento.componentes)
  const [error, setError] = useState<string | null>(null)
  const valida = esPorcionAlimentoValida(porcion)

  function guardar() {
    if (!valida) return setError(errorPorcionAlimento(porcion) ?? MENSAJE_PORCION_ALIMENTO)
    onGuardar({ ...alimento, porcion: Number(porcion), componentes: componentes.trim() })
  }

  return (
    <EditorEnFila
      nombre={alimento.producto.nombre}
      error={error}
      calculo={valida ? describirCalculoAlimento(alimento.producto, Number(porcion), asistentes) : undefined}
      claseCalculo="bg-alimentos-soft text-alimentos"
      onGuardar={guardar}
      onCancelar={onCancelar}
    >
      <CampoPorcionAlimento
        id="editar-alimento-porcion"
        unidad={alimento.producto.unidad_medida}
        valor={porcion}
        onCambio={(valor) => {
          setPorcion(valor)
          setError(null)
        }}
        autoFocus
      />
      <FormField id="editar-alimento-componentes" label="Componentes del menú" opcional className="md:col-span-3">
        <Input id="editar-alimento-componentes" value={componentes} onChange={(e) => setComponentes(e.target.value)} maxLength={500} />
      </FormField>
    </EditorEnFila>
  )
}
