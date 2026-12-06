/**
 * Estilo de los selectores de opciones (las «pestañas» pequeñas, como Mes/Semana/Día o Nuevo elemento/Adquisición/Retiro):
 * la opción elegida queda rellena para que se note de un vistazo.
 */
export const GRUPO_SEGMENTOS = 'flex gap-1 rounded-[12px] border border-input bg-card p-1'
export const SEGMENTO = 'cursor-pointer rounded-[9px] font-bold outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring'
export const SEGMENTO_ACTIVO = 'bg-primary text-primary-foreground'
export const SEGMENTO_INACTIVO = 'text-subtle hover:bg-muted hover:text-foreground'
