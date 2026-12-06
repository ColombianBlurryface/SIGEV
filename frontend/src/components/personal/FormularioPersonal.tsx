/**
 * Formulario para registrar personal: un mesero (HU-26 · RF-33) o un cocinero (HU-55 · RF-62). Se elige el rol y se
 * escriben el nombre completo y los datos de contacto, con las mismas reglas para los dos. Los errores se avisan junto
 * al campo mientras se escribe; el servidor vuelve a revisar todo.
 */
import { LoaderCircle, UserPlus } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { FormField } from '@/components/ui/form-field'
import { Input } from '@/components/ui/input'
import { CONTACTO_MAX, errorContacto, errorNombre, limpiarEspacios, NOMBRE_MAX, ROLES_PERSONAL } from '@/lib/reglasRegistroPersonal'
import { cn } from '@/lib/utils'
import { ApiError } from '@/services/api'
import { personalService } from '@/services/personalService'
import type { Personal, RolPersonal } from '@/types/personal'

interface FormularioPersonalProps {
  onRegistrado: (persona: Personal) => void
}

export function FormularioPersonal({ onRegistrado }: FormularioPersonalProps) {
  // El rol elegido se conserva después de registrar, para agregar varias personas del mismo rol seguidas
  const [rol, setRol] = useState<RolPersonal>('mesero')
  const [nombre, setNombre] = useState('')
  const [contacto, setContacto] = useState('')
  const [intento, setIntento] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [errorServidor, setErrorServidor] = useState<string | null>(null)
  const [exito, setExito] = useState<string | null>(null)

  const errores = { nombre: errorNombre(nombre, intento), contacto: errorContacto(contacto, intento) }

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault()
    if (enviando) return
    setIntento(true)
    setExito(null)
    setErrorServidor(null)
    if (errorNombre(nombre) || errorContacto(contacto)) return
    setEnviando(true)
    try {
      const persona = await personalService.crear({ nombre_completo: limpiarEspacios(nombre), contacto: limpiarEspacios(contacto), rol })
      setNombre('')
      setContacto('')
      setIntento(false)
      setExito(`«${persona.nombre_completo}» quedó registrado como ${persona.rol}.`)
      onRegistrado(persona)
    } catch (err) {
      setErrorServidor(err instanceof ApiError ? err.message : `No fue posible registrar al ${rol}.`)
    } finally {
      setEnviando(false)
    }
  }

  return (
    <form onSubmit={enviar} noValidate className="flex flex-col gap-5">
      <fieldset className="flex flex-col gap-2" disabled={enviando}>
        <legend className="mb-2 text-sm font-semibold">Rol</legend>
        <div className="grid grid-cols-2 gap-1 rounded-[10px] bg-chip p-[3px]">
          {ROLES_PERSONAL.map(({ valor, etiqueta }) => (
            <label
              key={valor}
              className={cn(
                'flex h-10 cursor-pointer items-center justify-center rounded-lg text-[13.5px] font-bold has-focus-visible:ring-[3px] has-focus-visible:ring-ring',
                rol === valor ? 'bg-card text-foreground shadow-sm dark:bg-input' : 'text-subtle',
              )}
            >
              <input
                type="radio"
                name="personal-rol"
                value={valor}
                checked={rol === valor}
                className="sr-only"
                onChange={() => {
                  setRol(valor)
                  setExito(null)
                  setErrorServidor(null)
                }}
              />
              {etiqueta}
            </label>
          ))}
        </div>
      </fieldset>

      <FormField id="personal-nombre" label="Nombre completo" error={errores.nombre}>
        <Input
          id="personal-nombre"
          value={nombre}
          maxLength={NOMBRE_MAX}
          placeholder="Ej. Carlos Rodríguez"
          disabled={enviando}
          onChange={(e) => {
            setNombre(e.target.value)
            setExito(null)
            setErrorServidor(null)
          }}
          aria-invalid={Boolean(errores.nombre)}
        />
      </FormField>

      <FormField
        id="personal-contacto"
        label="Datos de contacto"
        error={errores.contacto}
        hint={`Un teléfono o un correo, máximo ${CONTACTO_MAX} caracteres. Ej. 3001234567 o ana@correo.com`}
      >
        <Input
          id="personal-contacto"
          value={contacto}
          maxLength={CONTACTO_MAX}
          placeholder="Ej. 300 123 4567"
          disabled={enviando}
          onChange={(e) => {
            setContacto(e.target.value)
            setExito(null)
            setErrorServidor(null)
          }}
          aria-invalid={Boolean(errores.contacto)}
        />
      </FormField>

      {errorServidor && <Alert variant="error">{errorServidor}</Alert>}
      {exito && <Alert variant="success">{exito}</Alert>}

      <Button type="submit" size="lg" disabled={enviando}>
        {enviando ? <LoaderCircle aria-hidden="true" className="animate-spin" /> : <UserPlus aria-hidden="true" />}
        Registrar personal
      </Button>
    </form>
  )
}
