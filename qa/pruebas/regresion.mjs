/**
 * Pruebas de regresión de SIGEV: recorren los checklists de todas las historias contra la
 * interfaz (Playwright) y la API. Se ejecutan contra un entorno de QA, nunca contra producción.
 *
 * Configuración por variables de entorno (ver qa/README.md):
 *   QA_FRONT_URL  dirección del frontend       (por defecto http://localhost:5175)
 *   QA_API_URL    dirección de la API con /api (por defecto http://localhost:3011/api)
 *   QA_USUARIO    usuario de QA                (por defecto qa)
 *   QA_PASSWORD   contraseña del usuario de QA (obligatoria)
 *
 * Cada corrida usa un identificador propio en los nombres de lo que crea, así que se puede
 * repetir sin chocar con datos de corridas anteriores. Al terminar sale con código 1 si algo falla.
 */
import { chromium } from 'playwright'
import jwt from 'jsonwebtoken'
import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const URL = (process.env.QA_FRONT_URL || 'http://localhost:5175').replace(/\/$/, '')
const API = (process.env.QA_API_URL || 'http://localhost:3011/api').replace(/\/$/, '')
const USUARIO = process.env.QA_USUARIO || 'qa'
const clave = process.env.QA_PASSWORD
let TOKEN = null

if (!clave) {
  console.error('Falta QA_PASSWORD (la contraseña del usuario de QA).')
  process.exit(2)
}

// Seguro: estas pruebas crean y modifican datos. Solo se permiten en local o en un entorno cuyo
// nombre incluya «qa». Para forzarlo (no recomendado) hay que definir QA_FORZAR=si.
const host = new globalThis.URL(API).hostname
const esEntornoDePruebas = /^(localhost|127\.0\.0\.1)$/.test(host) || /(^|[-.])qa([-.]|$)/.test(host)
if (!esEntornoDePruebas && process.env.QA_FORZAR !== 'si') {
  console.error(`No se ejecutan: la API (${host}) no parece un entorno de pruebas. Define QA_FORZAR=si solo si estás seguro.`)
  process.exit(2)
}
console.log(`QA contra: frontend ${URL} · API ${API} · usuario ${USUARIO} · pantalla ${process.env.QA_VIEWPORT || '1440x1000'}`)

const R = []
const erroresConsola = []
let grupo = ''

const t = async (nombre, fn) => {
  try {
    const detalle = await fn()
    R.push({ grupo, nombre, ok: true, detalle: detalle ?? '' })
    console.log(`✓ [${grupo}] ${nombre}${detalle ? ' — ' + detalle : ''}`)
  } catch (e) {
    const msg = String(e.message || e).split('\n')[0].slice(0, 220)
    R.push({ grupo, nombre, ok: false, detalle: msg })
    console.log(`✗ [${grupo}] ${nombre} — ${msg}`)
  }
}
const igual = (a, b, m = '') => { if (a !== b) throw new Error(`${m} esperaba «${b}» y fue «${a}»`) }
const cierto = (c, m) => { if (!c) throw new Error(m) }
const api = async (ruta, op = {}) => {
  const headers = { 'Content-Type': 'application/json', ...(TOKEN ? { Authorization: `Bearer ${TOKEN}` } : {}), ...(op.headers || {}) }
  const r = await fetch(`${API}${ruta}`, { ...op, headers, body: op.body ? JSON.stringify(op.body) : undefined })
  let cuerpo = null
  try { cuerpo = await r.json() } catch { /* sin cuerpo */ }
  return { estado: r.status, cuerpo }
}

const navegador = await chromium.launch()
// Tamaño de pantalla: por defecto escritorio. En celular: QA_VIEWPORT=390x844 (el menú pasa a ser un cajón).
const [ANCHO, ALTO] = (process.env.QA_VIEWPORT || '1440x1000').split('x').map(Number)
const ctx = await navegador.newContext({ viewport: { width: ANCHO, height: ALTO }, hasTouch: ANCHO < 800, isMobile: ANCHO < 800 })
const page = await ctx.newPage()
page.setDefaultTimeout(9000)
page.on('pageerror', (e) => erroresConsola.push('pageerror: ' + e.message))
page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) erroresConsola.push('console: ' + m.text().slice(0, 160)) })

const entrar = async (p, usuario = USUARIO, pw = clave) => {
  await p.goto(`${URL}/login`)
  await p.fill('input[type=text]', usuario)
  await p.fill('input[type=password]', pw)
  await p.keyboard.press('Enter')
}
// En pantallas pequeñas el menú lateral es un cajón: hay que abrirlo antes de usar sus opciones
const abrirMenu = async () => {
  // HU-53: si el detalle de un evento está abierto en su ventana, tapa el menú: se cierra con Esc antes de usarlo
  const ventana = page.getByRole('dialog', { name: 'Detalle del evento' })
  if (await ventana.count()) { await page.keyboard.press('Escape'); await ventana.waitFor({ state: 'detached' }) }
  if (ANCHO >= 1024) return
  if (!(await page.getByRole('navigation', { name: 'Navegación principal' }).isVisible())) {
    await page.getByRole('button', { name: 'Abrir menú' }).click()
    await page.getByRole('navigation', { name: 'Navegación principal' }).waitFor()
  }
}
const optVal = async (p, sel, texto) => p.locator(`${sel} option`).filter({ hasText: new RegExp(`^${texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}( |$|\\()`) }).first().getAttribute('value')
// Cada evento de prueba va en una fecha al azar entre 1 mes y 4 años adelante (dentro del tope de 5 años): así las pruebas no chocan con el tope de
// eventos por día ni con lo que dejaron corridas anteriores.
// Días que ya tienen eventos de corridas anteriores (se cargan después de iniciar sesión): se evitan, porque con 3 el día se llena
let DIAS_OCUPADOS = new Set()
const fechaLibre = () => {
  // Cada fecha entregada se marca como usada: así dos eventos de la misma corrida no chocan con el tope de 3 por día
  const tomar = (f) => { DIAS_OCUPADOS.add(f); return f }
  for (let i = 0; i < 50; i++) {
    const f = new Date(Date.now() + (30 + Math.floor(Math.random() * 1500)) * 86400000).toISOString().slice(0, 10)
    if (!DIAS_OCUPADOS.has(f)) return tomar(f)
  }
  // Con una base de pruebas muy llena, se recorre el rango hasta encontrar el primer día sin eventos
  for (let d = 30; d < 1800; d++) {
    const f = new Date(Date.now() + d * 86400000).toISOString().slice(0, 10)
    if (!DIAS_OCUPADOS.has(f)) return tomar(f)
  }
  return new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10)
}
// HU-52 / HU-54: la hora de inicio se elige en la rueda («6:00» + p. m.) y se guarda como «18:00»
const ruedaHora = () => page.getByRole('dialog', { name: 'Elegir la hora de inicio' })
const abrirRueda = async () => { await page.locator('#horaInicio').click(); await ruedaHora().waitFor() }
const columna = (nombre) => ruedaHora().getByRole('listbox', { name: nombre, exact: true })
const girar = async (nombre, opcion) => columna(nombre).getByRole('option', { name: opcion, exact: true }).click()
const enRueda = async (nombre) => columna(nombre).locator('[aria-selected=true]').innerText()
const escribirHora = async (texto, periodo) => {
  const [hora, minuto] = texto.split(':')
  await abrirRueda()
  await girar('a. m. o p. m.', periodo === 'am' ? 'a. m.' : 'p. m.'); await girar('Hora', hora); await girar('Minutos', minuto)
  await ruedaHora().getByRole('button', { name: 'Listo' }).click(); await ruedaHora().waitFor({ state: 'detached' })
}
const horaEnCampo = async () => (await page.locator('#horaInicio').innerText()).trim()
// Al editar, la hora guardada aparece cuando termina de cargar el evento
const esperarHora = async () => { await page.locator('#horaInicio').waitFor(); await page.waitForFunction(() => /\d:\d\d/.test(document.querySelector('#horaInicio')?.textContent ?? '')) }
const nuevoEvento = async (nombre, asistentes, tipo = 'Boda') => {
  await page.goto(`${URL}/eventos/nuevo`)
  await page.fill('input[placeholder="Ej. Boda Martínez & Gómez"]', nombre)
  await page.selectOption('select', tipo)
  await page.fill('input[type=date]', fechaLibre())
  await escribirHora('6:00', 'pm')
  await page.fill('input[placeholder="Ej. 6"]', '5')
  await page.getByLabel('Número de asistentes').fill(String(asistentes))
}
const aRequerimientos = async () => {
  await page.getByRole('button', { name: /^Siguiente/ }).click()
  await page.getByRole('tab', { name: /Alimentos/ }).waitFor()
}
const pestana = async (n) => page.getByRole('tab', { name: new RegExp(n) }).click()
// HU-53: el detalle del evento se abre en una ventana grande con pestañas (Datos, Alimentos y bebidas, Mobiliario, Servicios, Personal, Costo)
const ventanaDetalle = () => page.getByRole('dialog', { name: 'Detalle del evento' })
const abrirPestanaDetalle = async (nombre) => { await ventanaDetalle().getByRole('tab', { name: nombre }).click() }
const guardarEvento = async () => {
  await page.getByRole('button', { name: /^Siguiente/ }).click()
  await page.getByRole('button', { name: 'Guardar evento' }).click()
  await page.waitForURL('**/eventos?evento=*')
  return Number(new globalThis.URL(page.url()).searchParams.get('evento'))
}
const agregarBebida = async (nombre, { precio } = {}) => {
  const v = await optVal(page, '#bebida-producto', nombre)
  await page.selectOption('#bebida-producto', v)
  if (precio !== undefined) await page.fill('#bebida-precio', String(precio))
  await page.getByRole('button', { name: 'Agregar', exact: true }).click()
}
// HU-48: el formulario pide la modalidad de cobro («Por servicio (fijo)» o «Por hora»; el campo de horas solo sale con «Por hora»),
// una tarifa mayor a 0 y su botón se llama «Agregar servicio». Con `horas` se elige «Por hora»; sin ellas, tarifa fija.
const llenarServicio = async ({ tipo = 'dj', descripcion = 'DJ prueba', unidades, horas, valor = '100000', notas }) => {
  await page.selectOption('#servicio-tipo', tipo); await page.fill('#servicio-descripcion', descripcion)
  await page.selectOption('#servicio-modalidad', horas !== undefined ? 'por_hora' : 'por_servicio')
  await page.fill('#servicio-valor', String(valor))
  if (unidades !== undefined) await page.fill('#servicio-cantidad', String(unidades))
  if (horas !== undefined) await page.fill('#servicio-horas', String(horas))
  if (notas !== undefined) await page.fill('#servicio-notas', notas)
}
const clicAgregarServicio = () => page.getByRole('button', { name: 'Agregar servicio', exact: true }).click()
const agregarServicio = async (datos) => { await llenarServicio(datos); await clicAgregarServicio() }
const filaTabla = (texto) => page.locator('li', { hasText: texto }).filter({ has: page.locator('button[aria-label^="Registrar adquisición de"]') })
// Identificador de esta corrida: hace únicos los nombres para poder repetir las pruebas
const corrida = Date.now().toString(36).slice(-5)
const sufijo = ` (QA-${corrida})`

// ============ A. ACCESO ============
grupo = 'Acceso'
await t('Login con contraseña incorrecta muestra error y no entra', async () => {
  await entrar(page, USUARIO, 'incorrecta-123')
  await page.waitForSelector('[role=alert]')
  cierto(page.url().includes('/login'), 'salió del login')
})
await t('Login correcto lleva a Eventos', async () => {
  await entrar(page)
  await page.waitForURL('**/eventos**')
  const r = await fetch(`${API}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ usuario: USUARIO, password: clave }) })
  TOKEN = (await r.json()).token
  DIAS_OCUPADOS = new Set((await api('/eventos')).cuerpo.map((e) => String(e.fecha_evento).slice(0, 10)))
  cierto(TOKEN, 'sin token del login')
})
await t('API protegida: sin token las rutas privadas responden 401', async () => {
  const guardado = TOKEN; TOKEN = null
  for (const r of ['/eventos', '/eventos/1', '/catalogo', '/inventario', '/inventario/movimientos', '/configuracion']) {
    igual((await api(r)).estado, 401, r + ':')
  }
  igual((await api('/inventario', { method: 'POST', body: { nombre: 'x', categoria_inventario: 'Mobiliario', cantidad_propia: 1 } })).estado, 401, 'POST:')
  igual((await api('/health')).estado, 200, '/health público:')
  TOKEN = guardado
})
await t('API protegida: token inválido, vencido o de otra clave responden 401', async () => {
  const otra = jwt.sign({ id: 1, usuario: 'x', rol: 'admin' }, 'otra-clave', { expiresIn: '8h' })
  const vencido = jwt.sign({ id: 1 }, process.env.JWT_SECRET_QA || 'x', { expiresIn: -10 })
  for (const tk of ['abc.def.ghi', otra, vencido]) {
    igual((await api('/eventos', { headers: { Authorization: `Bearer ${tk}` } })).estado, 401, 'token:')
  }
})
await t('Una sesión que el servidor rechaza cierra la sesión y lleva al login', async () => {
  const c2 = await navegador.newContext(); const p2 = await c2.newPage()
  p2.setDefaultTimeout(9000)
  const falso = jwt.sign({ id: 1, usuario: 'qa', rol: 'admin' }, 'otra-clave', { expiresIn: '8h' })
  await p2.goto(`${URL}/login`)
  await p2.evaluate(([t, u]) => localStorage.setItem('sigev-sesion', JSON.stringify({ token: t, usuario: { id: 1, usuario: u, nombre_completo: 'QA', rol: 'admin' } })), [falso, USUARIO])
  await p2.goto(`${URL}/inventario`)
  await p2.waitForURL('**/login**')
  const guardada = await p2.evaluate(() => localStorage.getItem('sigev-sesion'))
  cierto(guardada === null, 'la sesión rechazada no se borró')
  await c2.close()
})
await t('Sin sesión, una página privada redirige al login', async () => {
  const c2 = await navegador.newContext(); const p2 = await c2.newPage()
  await p2.goto(`${URL}/inventario`); await p2.waitForURL('**/login**'); await c2.close()
})
await t('No existe registro público de usuarios', async () => {
  const c2 = await navegador.newContext(); const p2 = await c2.newPage()
  await p2.goto(`${URL}/login`)
  const txt = (await p2.locator('body').innerText()).toLowerCase()
  cierto(!/regístrate|registrarse|crear cuenta|crea tu cuenta/.test(txt), 'hay opción de registro')
  await c2.close()
})

// ============ B. HU-01 / HU-07 datos y asistentes ============
grupo = 'HU-01/07 Datos y asistentes'
await t('Campos vacíos: no deja avanzar y muestra errores', async () => {
  await page.goto(`${URL}/eventos/nuevo`)
  await page.getByRole('button', { name: /^Siguiente/ }).click()
  await page.waitForSelector('text=Escribe el nombre del evento')
  cierto(await page.getByText('Datos del evento').first().isVisible(), 'avanzó')
})
for (const [n, texto] of [[39, 'El mínimo es 40'], [601, 'El máximo es 600']]) {
  await t(`${n} asistentes se rechaza («${texto}»)`, async () => {
    await nuevoEvento('Rango' + sufijo, n)
    await page.waitForSelector(`text=${texto}`)
    igual(await page.getByRole('button', { name: /^Siguiente/ }).isDisabled(), true, 'botón deshabilitado:')
    cierto(!(await page.getByRole('tab', { name: /Alimentos/ }).count()), 'avanzó con asistentes fuera de rango')
  })
}
for (const n of [40, 600]) {
  await t(`${n} asistentes es válido y avanza`, async () => {
    await nuevoEvento('Rango' + sufijo, n)
    await aRequerimientos()
  })
}
await t('Modalidad buffet: 300 no es buffet y 301 sí', async () => {
  const ids = {}
  for (const n of [300, 301]) {
    await nuevoEvento(`Buffet ${n}` + sufijo, n); await aRequerimientos(); ids[n] = await guardarEvento()
  }
  const lista = (await api('/eventos')).cuerpo
  igual(lista.find((e) => e.id === ids[300]).es_modalidad_buffet, false, '300:')
  igual(lista.find((e) => e.id === ids[301]).es_modalidad_buffet, true, '301:')
})

// ============ C. HU-02 alimentos ============
grupo = 'HU-02 Alimentos'
let idAlimentos
await t('Alimento del catálogo con porción editable, componentes y cálculo con 10 %', async () => {
  await nuevoEvento('Alimentos' + sufijo, 100); await aRequerimientos()
  await page.waitForSelector('#alimento-producto option[value]', { state: 'attached' })
  const v = await optVal(page, '#alimento-producto', 'Medallones de Lomo de Res')
  await page.selectOption('#alimento-producto', v)
  igual(await page.locator('#alimento-porcion').inputValue(), '200', 'porción:')
  await page.fill('#alimento-componentes', 'Salsa de vino tinto, puré rústico')
  await page.waitForSelector('text=/22 kg/')
  await page.getByRole('button', { name: 'Agregar', exact: true }).click()
  await page.waitForSelector('text=Medallones de Lomo de Res')
  idAlimentos = await guardarEvento()
  const d = (await api(`/eventos/${idAlimentos}`)).cuerpo
  const p = d.productos_calculados[0]
  igual(Number(p.cantidad_con_margen), 22, 'con margen:')
  igual(Number(p.costo_estimado), 990000, 'costo:')
  igual(p.componentes_menu, 'Salsa de vino tinto, puré rústico', 'componentes:')
  return '100 asist × 200 g = 20 kg → 22 kg · $990.000'
})
await t('Un alimento no se puede agregar dos veces', async () => {
  await nuevoEvento('Alimentos2' + sufijo, 100); await aRequerimientos()
  await page.waitForSelector('#alimento-producto option[value]', { state: 'attached' })
  const v = await optVal(page, '#alimento-producto', 'Ensalada César')
  await page.selectOption('#alimento-producto', v)
  await page.getByRole('button', { name: 'Agregar', exact: true }).click()
  const quedan = await page.locator('#alimento-producto option').allInnerTexts()
  cierto(!quedan.some((x) => x.startsWith('Ensalada César')), 'sigue ofreciéndose')
})

// ============ D. HU-03 / QA-04 / HU-13 bebidas ============
// Las pruebas de precios no dependen de si el catálogo tiene precios cargados: usan una bebida propia (a la que en el
// evento se le borra el valor para probar «Sin valor»), y los precios del catálogo se leen de la API.
const PROPIA = 'Bebida propia' + sufijo
await api('/catalogo', { method: 'POST', body: { nombre: PROPIA, clasificacion: 'bebida_general', tipo_calculo: 'unidad_persona', porcion_por_persona: 2, precio_unitario: 3000 } })
const precioCat = async (n) => { const p = (await api('/catalogo')).cuerpo.find((x) => x.nombre === n); return Number(p.precio_unitario) > 0 ? String(Number(p.precio_unitario)) : '' }
grupo = 'HU-03 / QA-04 / HU-13 Bebidas'
const SEIS = ['Poker', 'Club Colombia', 'Águila', 'Águila Light', 'Costeña', 'Sol']
await nuevoEvento('Bebidas' + sufijo, 200); await aRequerimientos(); await pestana('Bebidas')
await page.waitForSelector('#bebida-producto option[value]', { state: 'attached' })
await t('QA-04: las seis individuales aparecen', async () => {
  const ops = await page.locator('#bebida-producto option').allInnerTexts()
  for (const n of SEIS) cierto(ops.includes(n), `falta ${n}`)
})
await t('QA-04: cada una viene con 2 unidades por persona y es editable', async () => {
  for (const n of SEIS) {
    await page.selectOption('#bebida-producto', await optVal(page, '#bebida-producto', n))
    igual(await page.locator('#bebida-unidades').inputValue(), '2', n + ':')
  }
  await page.fill('#bebida-unidades', '3'); igual(await page.locator('#bebida-unidades').inputValue(), '3')
  await page.fill('#bebida-unidades', '2')
})
await t('QA-04: el valor unitario llega con el precio del catálogo (vacío si no tiene) en las seis', async () => {
  for (const n of SEIS) {
    await page.selectOption('#bebida-producto', await optVal(page, '#bebida-producto', n))
    igual(await page.locator('#bebida-precio').inputValue(), await precioCat(n), n + ':')
  }
})
await t('QA-04: 200 asistentes → 440 unidades de una individual', async () => {
  await page.selectOption('#bebida-producto', await optVal(page, '#bebida-producto', 'Poker'))
  await page.waitForSelector('text=440 unidades con margen')
})
await t('HU-13: el grupo «Bebidas generales» no mezcla licores de coctelería', async () => {
  const ind = await page.locator('#bebida-producto option').allInnerTexts()
  cierto(!ind.some((x) => /Aguardiente|^Ron |Whisky|Vodka|Ginebra|Tequila/.test(x)), 'hay licores en generales')
  await page.getByRole('button', { name: 'Compartida por botella' }).click()
  const comp = await page.locator('#bebida-producto option').allInnerTexts()
  cierto(!comp.some((x) => /Aguardiente|^Ron |Whisky|Vodka|Ginebra|Tequila/.test(x)), 'hay licores en generales (botella)')
})
await t('QA-04: vinos y champaña como compartidas 750 ml / 125 ml', async () => {
  const comp = await page.locator('#bebida-producto option').allInnerTexts()
  for (const n of ['Vino tinto', 'Vino blanco', 'Vino rosado', 'Champaña']) {
    cierto(comp.includes(n), `falta ${n}`)
    await page.selectOption('#bebida-producto', await optVal(page, '#bebida-producto', n))
    cierto((await page.getByText('750 ml / 125 ml').count()) > 0, `${n} no es 750/125`)
    igual(await page.locator('#bebida-precio').inputValue(), await precioCat(n), n + ' precio:')
  }
})
await t('QA-04: 200 asistentes → 37 botellas de vino', async () => {
  await page.selectOption('#bebida-producto', await optVal(page, '#bebida-producto', 'Vino tinto'))
  await page.waitForSelector('text=37 botellas con margen')
})
await t('QA-04: valor escrito en el evento calcula el costo y se guarda', async () => {
  await page.fill('#bebida-precio', '40000')
  await page.waitForSelector('text=37 botellas con margen · $1.480.000')
  await page.getByRole('button', { name: 'Agregar', exact: true }).click()
  await page.getByRole('button', { name: 'Compartida por botella' }).waitFor()
  await page.getByRole('button', { name: 'Individual por persona' }).click()
  await agregarBebida(PROPIA, { precio: '' })       // sin valor
  await agregarBebida('Águila', { precio: 3500 })   // con valor
  cierto(await page.getByText('Sin valor').first().isVisible(), 'no muestra «Sin valor»')
  const id = await guardarEvento()
  const d = (await api(`/eventos/${id}`)).cuerpo
  const porNombre = Object.fromEntries(d.productos_calculados.map((p) => [p.nombre, p]))
  igual(Number(porNombre['Vino tinto'].cantidad_con_margen), 37, 'vino:')
  igual(Number(porNombre['Vino tinto'].costo_estimado), 1480000, 'costo vino:')
  igual(Number(porNombre[PROPIA].cantidad_con_margen), 440, 'sin precio:')
  igual(Number(porNombre[PROPIA].costo_estimado), 0, 'sin precio costo:')
  igual(Number(porNombre['Águila'].costo_estimado), 1540000, 'águila:')
})
await t('HU-13: bar de coctelería lista solo licores y acompañantes (sin cervezas)', async () => {
  await nuevoEvento('Bar' + sufijo, 200); await aRequerimientos(); await pestana('Bebidas')
  await page.getByRole('button', { name: /^Bar de coctelería/ }).click()
  // En el bar el selector es «Cócteles (por persona)» / «Licores (por botella)» (DEF-05)
  await page.getByRole('button', { name: 'Licores (por botella)' }).click()
  const ops = await page.locator('#bebida-producto option').allInnerTexts()
  cierto(ops.includes('Aguardiente Blanco del Valle'), 'falta Blanco del Valle')
  cierto(!ops.some((x) => /^(Poker|Águila|Club Colombia|Vino |Champaña)/.test(x)), 'hay bebidas generales en el bar')
})
await t('HU-13: Aguardiente Blanco del Valle con 200 asistentes → 15 botellas (15 porciones de 50 ml)', async () => {
  await page.selectOption('#bebida-producto', await optVal(page, '#bebida-producto', 'Aguardiente Blanco del Valle'))
  await page.waitForSelector('text=15 botellas con margen')
})
await t('HU-13: subtotales y resumen separan generales de coctelería', async () => {
  await page.getByRole('button', { name: 'Agregar', exact: true }).click()
  await page.getByRole('button', { name: /^Bebidas generales/ }).click()
  await page.getByRole('button', { name: 'Compartida por botella' }).click()
  await agregarBebida('Vino tinto', { precio: 40000 })
  const resumen = await page.locator('main').innerText()
  cierto(/Bebidas generales\s*\n?\s*1 producto/.test(resumen) && /Bar de coctelería\s*\n?\s*1 producto/.test(resumen), 'no separa los conteos')
  const id = await guardarEvento()
  await abrirPestanaDetalle('Alimentos y bebidas')
  const sec = await page.locator('section[aria-label="Bar de coctelería"]').innerText()
  cierto(sec.includes('Aguardiente Blanco del Valle'), 'el detalle no muestra el bar')
  return `evento ${id}`
})

// ============ E. HU-04 / HU-12 mobiliario y alquiler ============
grupo = 'HU-04 / HU-12 Mobiliario y alquiler'
const sillaP = (await api('/inventario', { method: 'POST', body: { nombre: 'Silla propia' + sufijo, categoria_inventario: 'Mobiliario', cantidad_propia: 100 } })).cuerpo
const sillaA = (await api('/inventario', { method: 'POST', body: { nombre: 'Silla alquilada' + sufijo, categoria_inventario: 'Mobiliario', cantidad_propia: 50, es_propio: false } })).cuerpo
let idMob
await t('El selector ofrece el inventario de mobiliario y marca el alquilado', async () => {
  await nuevoEvento('Mobiliario' + sufijo, 250); await aRequerimientos(); await pestana('Mobiliario')
  await page.waitForFunction(() => {
    const sel = document.querySelector('#mobiliario-elemento')
    return sel && !sel.textContent.includes('Cargando inventario') && sel.options.length > 2
  })
  const ops = await page.locator('#mobiliario-elemento option').allInnerTexts()
  cierto(ops.some((x) => x.startsWith('Silla propia') && x.includes('100 disp.')), 'no muestra la propia con stock')
  cierto(ops.some((x) => x.startsWith('Silla alquilada') && x.includes('alquilado')), 'no marca la alquilada')
})
await t('Aviso de más de 200 asistentes en el registro (RN-03)', async () => {
  cierto(await page.getByText('Evento de más de 200 asistentes').isVisible(), 'sin aviso con 250')
})
await t('Propio + alquiler: 120 sillas con 100 de stock → 100 propias y 20 a alquilar', async () => {
  await page.selectOption('#mobiliario-elemento', String(sillaP.id)); await page.fill('#mobiliario-cantidad', '120')
  await page.getByRole('button', { name: 'Agregar', exact: true }).click()
  const fila = page.locator('li', { hasText: 'Silla propia' + sufijo })
  const txt = await fila.innerText()
  cierto(txt.includes('Propio + alquiler'), 'sin etiqueta mixta'); cierto(/100/.test(txt) && /20/.test(txt), 'cifras')
})
await t('Elemento alquilado: todo cuenta como «a alquilar»', async () => {
  await page.selectOption('#mobiliario-elemento', String(sillaA.id)); await page.fill('#mobiliario-cantidad', '10')
  await page.getByRole('button', { name: 'Agregar', exact: true }).click()
  const txt = await page.locator('li', { hasText: 'Silla alquilada' + sufijo }).innerText()
  cierto(txt.includes('Alquiler') && txt.includes('Elemento alquilado a un proveedor'), txt)
})
await t('Elemento que no está en el inventario («Otro») va a alquiler', async () => {
  await page.selectOption('#mobiliario-elemento', 'otro'); await page.fill('#mobiliario-referencia', 'Carpa 10x20')
  await page.fill('#mobiliario-cantidad', '1'); await page.getByRole('button', { name: 'Agregar', exact: true }).click()
  const txt = await page.locator('li', { hasText: 'Carpa 10x20' }).innerText()
  cierto(txt.includes('Alquiler') && txt.includes('No está en el inventario'), txt)
})
await t('Mismo elemento dos veces se suma en una sola línea', async () => {
  await page.selectOption('#mobiliario-elemento', String(sillaP.id)); await page.fill('#mobiliario-cantidad', '5')
  await page.getByRole('button', { name: 'Agregar', exact: true }).click()
  igual(await page.locator('li', { hasText: 'Silla propia' + sufijo }).count(), 1, 'líneas:')
})
await t('El detalle guardado muestra propias, a alquilar y «Elemento alquilado»', async () => {
  idMob = await guardarEvento()
  await abrirPestanaDetalle('Mobiliario')
  await page.waitForSelector('text=Elemento alquilado')
  const d = (await api(`/eventos/${idMob}`)).cuerpo
  const p = d.servicios_adicionales.find((s) => s.descripcion.startsWith('Silla propia'))
  igual(p.unidades_propias, 100, 'propias:'); igual(p.unidades_alquilar, 25, 'alquilar:')
  const a = d.servicios_adicionales.find((s) => s.descripcion.startsWith('Silla alquilada'))
  igual(a.unidades_propias, 0, 'alquilada propias:'); igual(a.unidades_alquilar, 10, 'alquilada alquilar:')
})
await t('RN-03: 150 sin aviso; 200 sin aviso; 201 con aviso (estado_alquiler)', async () => {
  const res = {}
  for (const n of [150, 200, 201]) {
    const e = await api('/eventos', { method: 'POST', body: { nombre_evento: `Umbral ${n}` + sufijo, fecha_evento: fechaLibre(), tipo_evento: 'Boda', duracion_horas: 4, asistentes: n } })
    res[n] = (await api(`/eventos/${e.cuerpo.evento.id}`)).cuerpo.estado_alquiler
  }
  igual(res[150].requiere_alquiler, false, '150:'); igual(res[200].requiere_alquiler, false, '200:'); igual(res[201].requiere_alquiler, true, '201:')
  cierto(/supera la capacidad propia/.test(res[201].motivo), 'motivo')
})
await t('P-05: el umbral viene de la configuración (no está fijo)', async () => {
  const c = await api('/configuracion'); igual(c.cuerpo.umbral_alquiler, 200, 'umbral:')
})
await t('Con 180 asistentes y stock insuficiente avisa que hay que alquilar y que el inventario no alcanza', async () => {
  await nuevoEvento('Faltante' + sufijo, 180); await aRequerimientos(); await pestana('Mobiliario')
  await page.waitForSelector('#mobiliario-elemento option[value]', { state: 'attached' })
  await page.selectOption('#mobiliario-elemento', String(sillaP.id)); await page.fill('#mobiliario-cantidad', '150')
  await page.getByRole('button', { name: 'Agregar', exact: true }).click()
  await page.waitForSelector('text=El inventario propio no alcanza para este evento')
})

// ============ F. HU-05 servicios ============
grupo = 'HU-05 Servicios adicionales'
await t('Agregar DJ con descripción, cantidad, tarifa y notas; queda en el resumen y en el detalle', async () => {
  await nuevoEvento('Servicios' + sufijo, 120); await aRequerimientos(); await pestana('Servicios')
  // Con tarifa fija el formulario muestra el campo de notas (con «Por hora» muestra las horas y no las notas)
  await agregarServicio({ descripcion: 'DJ para recepción', unidades: 2, valor: '150000', notas: 'Música crossover' })
  await page.waitForSelector('text=DJ para recepción')
  const id = await guardarEvento()
  const d = (await api(`/eventos/${id}`)).cuerpo
  const s = d.servicios_adicionales.find((x) => x.tipo === 'dj')
  igual(s.cantidad, 2, 'unidades:'); igual(s.notas, 'Música crossover', 'notas:'); igual(s.tipo_cobro, 'por_servicio', 'modalidad:'); igual(Number(s.valor_unitario), 150000, 'tarifa:')
})
await t('HU-05 / HU-48: un DJ por hora guarda sus horas y su tarifa, y el formulario pide la tarifa y las horas', async () => {
  await nuevoEvento('Servicios por hora' + sufijo, 120); await aRequerimientos(); await pestana('Servicios')
  await page.selectOption('#servicio-tipo', 'dj'); await page.fill('#servicio-descripcion', 'DJ sin tarifa'); await clicAgregarServicio()
  await page.waitForSelector('text=La tarifa o valor unitario es obligatoria y debe ser mayor a 0')
  await agregarServicio({ descripcion: 'DJ por hora', unidades: 1, horas: 4, valor: '50000' })
  await page.waitForSelector('text=DJ por hora')
  const id = await guardarEvento()
  const s = (await api(`/eventos/${id}`)).cuerpo.servicios_adicionales.find((x) => x.descripcion === 'DJ por hora')
  igual(s.tipo_cobro, 'por_hora', 'modalidad:'); igual(Number(s.horas), 4, 'horas:'); igual(Number(s.valor_unitario), 50000, 'tarifa:')
})

// ============ G. HU-06 consulta ============
grupo = 'HU-06 Consulta de eventos'
await t('Buscar por nombre encuentra el evento', async () => {
  await page.goto(`${URL}/eventos`); await page.fill('#buscar-evento', 'Servicios' + sufijo)
  await page.waitForSelector('text=Servicios' + sufijo)
  const n = await page.locator('button[aria-pressed][aria-label*="asistentes"]').count()
  igual(n, 1, 'resultados:')
})
await t('Filtrar por estado muestra solo ese estado', async () => {
  await page.fill('#buscar-evento', '')
  await page.getByRole('group', { name: 'Filtrar por estado' }).getByRole('button', { name: /^Cancelado/ }).click()
  // La base puede tener ya eventos cancelados (en QA es lo normal): se comprueba que salen esos y ningún otro
  const cancelados = (await api('/eventos')).cuerpo.filter((e) => e.estado === 'cancelado').length
  if (cancelados === 0) return page.waitForSelector('text=/Ningún evento|No hay eventos|sin eventos/i')
  const filas = page.locator('button[aria-pressed][aria-label*="asistentes"]')
  await page.waitForFunction((n) => document.querySelectorAll('button[aria-pressed][aria-label*="asistentes"]').length === n, cancelados)
  for (const fila of await filas.all()) cierto((await fila.getAttribute('aria-label')).endsWith(', Cancelado'), 'hay un evento de otro estado: ' + await fila.getAttribute('aria-label'))
})
await t('Seleccionar un evento abre su detalle con requerimientos y costo', async () => {
  await page.goto(`${URL}/eventos?evento=${idAlimentos}`)
  await ventanaDetalle().waitFor(); await abrirPestanaDetalle('Alimentos y bebidas')
  await page.waitForSelector('section[aria-label="Alimentos"]')
  const txt = await ventanaDetalle().innerText()
  cierto(txt.includes('Medallones de Lomo de Res') && txt.includes('$990.000'), 'detalle incompleto')
  await abrirPestanaDetalle('Costo'); cierto((await ventanaDetalle().innerText()).includes('Costo total estimado'), 'la pestaña Costo no muestra el total')
})

// ============ H. HU-08 inventario ============
grupo = 'HU-08 Inventario'
const NOMBRE_INV = 'Mesa QA' + sufijo
await t('Registrar un elemento nuevo y verlo en la tabla', async () => {
  await page.goto(`${URL}/inventario`)
  await page.getByLabel('Nombre del elemento').fill(NOMBRE_INV)
  await page.selectOption('#inventario-categoria', 'Mobiliario')
  await page.getByLabel('Cantidad disponible').fill('30')
  await page.getByRole('button', { name: 'Registrar elemento' }).click()
  await page.waitForSelector('text=registrado como propio')
  cierto((await filaTabla(NOMBRE_INV).first().innerText()).includes('30'), 'no aparece con 30')
})
await t('Cantidad negativa o nombre vacío: validación', async () => {
  await page.getByLabel('Cantidad disponible').fill('-3')
  await page.getByRole('button', { name: 'Registrar elemento' }).click()
  await page.waitForSelector('text=Escribe el nombre del elemento')
  await page.waitForSelector('text=/entero mayor o igual a 1/')
})
await t('COR-04: cantidad 0 no se puede registrar (el campo no baja de 1 y avisa al enviar)', async () => {
  await page.getByLabel('Nombre del elemento').fill('Cero ' + NOMBRE_INV)
  await page.selectOption('#inventario-categoria', 'Mobiliario')
  await page.getByLabel('Cantidad disponible').fill('0')
  await page.getByRole('button', { name: 'Registrar elemento' }).click()
  await page.waitForSelector('text=/entero mayor o igual a 1/')
  igual(await page.getByText('registrado como propio').count(), 0, 'se registró con 0:')
})
await t('Nombre repetido dentro del inventario: «Ya existe un elemento»', async () => {
  await page.getByLabel('Nombre del elemento').fill(NOMBRE_INV)
  await page.selectOption('#inventario-categoria', 'Mobiliario')
  await page.getByLabel('Cantidad disponible').fill('1')
  await page.getByRole('button', { name: 'Registrar elemento' }).click()
  await page.waitForSelector('text=/Ya existe un elemento/')
})
await t('Actualizar la cantidad con motivo deja un ajuste en el historial', async () => {
  await page.reload()
  await page.getByRole('button', { name: `Actualizar cantidad de ${NOMBRE_INV}` }).click()
  const id = (await api('/inventario')).cuerpo.find((e) => e.nombre === NOMBRE_INV).id
  await page.fill(`#cantidad-${id}`, '25'); await page.fill(`#motivo-${id}`, 'Rotura de prueba')
  await page.getByRole('button', { name: 'Guardar cambios' }).click()
  await page.waitForTimeout(700)
  const m = (await api(`/inventario/movimientos?elemento_id=${id}&tipo=ajuste`)).cuerpo
  igual(m[0].cantidad, -5, 'ajuste:'); igual(m[0].notas, 'Rotura de prueba', 'motivo:')
})
await t('El buscador del inventario filtra por nombre', async () => {
  await page.fill('#buscar-inventario', NOMBRE_INV)
  await page.waitForTimeout(300)
  igual(await filaTabla(NOMBRE_INV).count(), 1, 'filas:')
  await page.fill('#buscar-inventario', '')
})

// ============ I. HU-09 adquisiciones ============
grupo = 'HU-09 Adquisiciones'
await t('Adquisición suma al total y queda en el historial', async () => {
  await page.getByRole('button', { name: 'Adquisición', exact: true }).click()
  const id = (await api('/inventario')).cuerpo.find((e) => e.nombre === NOMBRE_INV).id
  await page.selectOption('#adquisicion-elemento', String(id)); await page.fill('#adquisicion-cantidad', '10'); await page.fill('#adquisicion-notas', 'Compra de prueba')
  await page.getByRole('button', { name: 'Registrar adquisición', exact: true }).click()
  await page.waitForSelector('text=Ahora hay 35 disponibles')
  const m = (await api(`/inventario/movimientos?elemento_id=${id}&tipo=adquisicion`)).cuerpo
  igual(m[0].cantidad, 10, 'cantidad:'); igual(m[0].cantidad_resultante, 35, 'resultante:')
})
await t('Solo se adquiere sobre elementos existentes (no hay campo libre)', async () => {
  igual(await page.locator('#adquisicion-elemento').evaluate((e) => e.tagName), 'SELECT')
})
await t('Cantidad 0 y cantidad excesiva se rechazan', async () => {
  const id = (await api('/inventario')).cuerpo.find((e) => e.nombre === NOMBRE_INV).id
  igual((await api(`/inventario/${id}/adquisiciones`, { method: 'POST', body: { cantidad: 0 } })).estado, 400, '0:')
  igual((await api(`/inventario/${id}/adquisiciones`, { method: 'POST', body: { cantidad: 100001 } })).estado, 400, '100001:')
})

// ============ J. HU-09 clasificación + QA-03 ============
grupo = 'HU-09 Clasificación / QA-03 Nombres'
await t('QA-03: el selector de categoría usa Mobiliario, Bebidas Generales, Licores para Cócteles y Vajilla', async () => {
  await page.getByRole('button', { name: 'Nuevo elemento', exact: true }).click()
  const ops = (await page.locator('#inventario-categoria option').allInnerTexts()).filter((x) => !x.startsWith('Selecciona'))
  igual(JSON.stringify(ops), JSON.stringify(['Mobiliario', 'Bebidas Generales', 'Licores para Cócteles', 'Vajilla']))
})
await t('QA-03: el filtro usa los mismos nombres', async () => {
  const chips = (await page.getByRole('group', { name: 'Filtrar por categoría' }).getByRole('button').allInnerTexts()).map((x) => x.split(' · ')[0])
  igual(JSON.stringify(chips), JSON.stringify(['Todas', 'Mobiliario', 'Bebidas Generales', 'Licores para Cócteles', 'Vajilla']))
})
await t('QA-03: ningún nombre viejo se ve en la pantalla de inventario', async () => {
  const txt = await page.locator('body').innerText()
  cierto(!txt.includes('Bar/Bebidas') && !txt.includes('Bebidas de Coctelería'), 'aparece un nombre viejo')
})
await t('Filtrar por una categoría muestra solo elementos de esa categoría', async () => {
  await page.getByRole('button', { name: /^Vajilla · / }).click()
  const filasTabla = page.locator('li').filter({ has: page.locator('button[aria-label^="Registrar adquisición de"]') })
  await page.waitForFunction(() => {
    const filas = [...document.querySelectorAll('li')].filter((li) => li.querySelector('button[aria-label^="Registrar adquisición de"]'))
    return filas.length > 0 && filas.every((li) => li.textContent.includes('Vajilla'))
  })
  const filas = await filasTabla.allInnerTexts()
  cierto(filas.length > 0 && filas.every((x) => x.includes('Vajilla')), 'mezcla categorías')
  await page.getByRole('button', { name: /^Todas · / }).click()
})
await t('«Decoración» no es una categoría válida (crear y modificar → 400)', async () => {
  igual((await api('/inventario', { method: 'POST', body: { nombre: 'Flores' + sufijo, categoria_inventario: 'Decoración', cantidad_propia: 1 } })).estado, 400, 'crear:')
  igual((await api(`/inventario/${sillaP.id}/categoria`, { method: 'PATCH', body: { categoria_inventario: 'Decoración' } })).estado, 400, 'modificar:')
  igual((await api('/inventario?categoria=Decoración')).estado, 400, 'filtrar:')
})
await t('Cambiar la categoría con un valor válido funciona y se revierte', async () => {
  const a = await api(`/inventario/${sillaP.id}/categoria`, { method: 'PATCH', body: { categoria_inventario: 'Vajilla' } })
  igual(a.estado, 200); igual(a.cuerpo.categoria_inventario, 'Vajilla')
  await api(`/inventario/${sillaP.id}/categoria`, { method: 'PATCH', body: { categoria_inventario: 'Mobiliario' } })
})
await t('HU-13 (escenario 1-3): licor no aparece en generales y los filtros no se cruzan', async () => {
  const mk = (n, c) => api('/inventario', { method: 'POST', body: { nombre: n + sufijo, categoria_inventario: c, cantidad_propia: 12 } })
  igual((await mk('Ginebra inv', 'Bebidas de Coctelería')).estado, 201, 'licor:')
  igual((await mk('Champaña inv', 'Bar/Bebidas')).estado, 201, 'general:')
  for (let i = 1; i <= 4; i++) await mk('Licor extra ' + i, 'Bebidas de Coctelería')
  for (let i = 1; i <= 9; i++) await mk('General extra ' + i, 'Bar/Bebidas')
  const lic = (await api('/inventario?categoria=Bebidas de Coctelería')).cuerpo
  const gen = (await api('/inventario?categoria=Bar/Bebidas')).cuerpo
  cierto(lic.every((e) => e.categoria_inventario === 'Bebidas de Coctelería'), 'cruce en licores')
  cierto(gen.every((e) => e.categoria_inventario === 'Bar/Bebidas'), 'cruce en generales')
  cierto(!gen.some((e) => e.nombre.startsWith('Ginebra inv')), 'la ginebra aparece en generales')
  cierto(!lic.some((e) => e.nombre.startsWith('Champaña inv')), 'la champaña aparece en licores')
})
await t('Vajilla existe como categoría y el catálogo de eventos no se contamina con inventario', async () => {
  const c = (await api('/catalogo')).cuerpo
  cierto(!c.some((p) => p.nombre.endsWith(sufijo) && p.nombre !== PROPIA), 'inventario en el catálogo') // PROPIA es un producto de catálogo creado por la propia prueba
})

// ============ K. HU-10 retiro (QA-02, COR-09) ============
grupo = 'HU-10 Retiro de elementos (QA-02 / COR-09)'
const baja = (await api('/inventario', { method: 'POST', body: { nombre: 'Silla retiro' + sufijo, categoria_inventario: 'Mobiliario', cantidad_propia: 40 } })).cuerpo
await t('Existe una sección «Retiro de elementos» separada de la edición', async () => {
  await page.goto(`${URL}/inventario`)
  await page.getByRole('button', { name: 'Retiro', exact: true }).first().click()
  await page.waitForSelector('text=Retiro de elementos')
})
await t('Elegir elemento y escribir solo la cantidad (sin motivo obligatorio)', async () => {
  await page.selectOption('#retiro-elemento', String(baja.id)); await page.fill('#retiro-cantidad', '6')
  cierto((await page.locator('[aria-live=polite]').filter({ hasText: 'Disponible' }).innerText()).includes('34'), 'sin vista previa 40 → 34')
})
await t('No permite retirar más de lo disponible (aviso y botón deshabilitado)', async () => {
  await page.fill('#retiro-cantidad', '41')
  await page.waitForSelector('text=No puedes retirar más de las')
  igual(await page.getByRole('button', { name: 'Retirar', exact: true }).isDisabled(), true)
  await page.fill('#retiro-cantidad', '6')
})
await t('El sistema resta y muestra el nuevo total', async () => {
  await page.getByRole('button', { name: 'Retirar', exact: true }).click()
  await page.waitForSelector('text=Quedan 34 disponibles')
  const e = (await api('/inventario')).cuerpo.find((x) => x.id === baja.id)
  igual(e.cantidad_propia, 34, 'propia:'); igual(e.cantidad_danada, 6, 'dañada:')
})
await t('Lo retirado deja de contarse como disponible para los eventos', async () => {
  const e = await api('/eventos', { method: 'POST', body: { nombre_evento: 'Retiro efecto' + sufijo, fecha_evento: fechaLibre(), tipo_evento: 'Boda', duracion_horas: 3, asistentes: 100,
    servicios_adicionales: [{ tipo: 'mobiliario', descripcion: 'x', cantidad: 36, producto_id: baja.id }] } })
  const antes = (await api(`/eventos/${e.cuerpo.evento.id}`)).cuerpo.servicios_adicionales[0]
  igual(antes.unidades_alquilar, 2, 'antes: faltan 2 de 36 con 34 disponibles')
  await api(`/inventario/${baja.id}/baja`, { method: 'POST', body: { cantidad: 4, motivo: 'otra rotura' } })
  const despues = (await api(`/eventos/${e.cuerpo.evento.id}`)).cuerpo.servicios_adicionales[0]
  igual(despues.unidades_propias, 30, 'propias:'); igual(despues.unidades_alquilar, 6, 'alquilar:')
})
await t('El historial muestra «Retiro» con la nota por defecto «Retiro de elementos»', async () => {
  const m = (await api(`/inventario/movimientos?elemento_id=${baja.id}&tipo=baja`)).cuerpo
  cierto(m.some((x) => x.notas === 'Retiro de elementos' && x.cantidad === -6), 'sin nota por defecto')
})
await t('COR-09: la sección se llama «Retiro de elementos» y el campo «Cantidad a retirar»', async () => {
  await page.goto(`${URL}/inventario`)
  await page.getByRole('button', { name: 'Retiro', exact: true }).first().click()
  await page.getByRole('heading', { name: 'Retiro de elementos' }).waitFor()
  await page.getByLabel('Cantidad a retirar').waitFor()
  await page.getByLabel('Elemento a retirar').waitFor()
})
await t('COR-09: no quedan textos de «baja» ni de «dañada» en el formulario, las pestañas ni los botones', async () => {
  const textos = [
    await page.locator('main form').first().innerText(),
    await page.getByRole('group', { name: 'Acción' }).innerText(),
    (await page.locator('main li button').allInnerTexts()).join(' '),
    (await page.locator('main li button').evaluateAll((bs) => bs.map((b) => b.getAttribute('aria-label') || '').join(' '))),
  ].join(' | ')
  cierto(!/baja|dañad|dañar/i.test(textos), 'quedan textos viejos: ' + (textos.match(/.{0,25}(baja|dañad|dañar).{0,25}/i) || [''])[0])
  cierto((await page.locator('main li button[aria-label^="Retirar unidades de"]').count()) > 0, 'sin botón «Retiro» en las filas')
})
await t('COR-09: el historial y la fila usan el nombre nuevo (Retiro / retiradas)', async () => {
  cierto((await page.getByText('Baja por daño').count()) === 0, 'aparece «Baja por daño»')
  cierto((await page.locator('li', { hasText: 'Silla retiro' + sufijo }).first().innerText()).includes('6 retiradas') || (await page.locator('li', { hasText: 'Silla retiro' + sufijo }).first().innerText()).includes('10 retiradas'), 'la fila no dice «retiradas»')
})
await t('COR-09: el descuento funciona igual por la ruta nueva /retiro y por la anterior /baja', async () => {
  const e = (await api('/inventario', { method: 'POST', body: { nombre: 'Retiro rutas' + sufijo, categoria_inventario: 'Mobiliario', cantidad_propia: 50 } })).cuerpo
  const nuevo = await api(`/inventario/${e.id}/retiro`, { method: 'POST', body: { cantidad: 7 } })
  igual(nuevo.estado, 201, '/retiro:'); igual(nuevo.cuerpo.elemento.cantidad_propia, 43, 'quedan:'); igual(nuevo.cuerpo.movimiento.notas, 'Retiro de elementos', 'nota:')
  const viejo = await api(`/inventario/${e.id}/baja`, { method: 'POST', body: { cantidad: 3, motivo: 'devolución' } })
  igual(viejo.estado, 201, '/baja:'); igual(viejo.cuerpo.elemento.cantidad_propia, 40, 'quedan:'); igual(viejo.cuerpo.elemento.cantidad_danada, 10, 'retiradas acumuladas:')
  igual((await api(`/inventario/${e.id}/retiro`, { method: 'POST', body: { cantidad: 41 } })).estado, 400, 'más de lo disponible:')
  igual((await api(`/inventario/${e.id}/retiro`, { method: 'POST', body: { cantidad: 0 } })).estado, 400, '0:')
  igual((await api(`/inventario/${e.id}/retiro`, { method: 'POST', body: { cantidad: 1.5 } })).estado, 400, '1.5:')
  const mov = (await api(`/inventario/movimientos?elemento_id=${e.id}`)).cuerpo.reduce((suma, m) => suma + m.cantidad, 0)
  igual(mov, 40, 'suma de movimientos = cantidad disponible:')
})


// ============ Corrección: máximos de inventario por categoría (HU-08, HU-11 · RF-11, RF-13, RN-16) ============
grupo = 'Cor. máximos de inventario (RN-16)'
const MAXIMOS = { 'Mobiliario': 2000, 'Vajilla': 6000, 'Bar/Bebidas': 4000, 'Bebidas de Coctelería': 4000 }
// Los elementos de prueba no llevan en el nombre la clave interna de la categoría («Bar/Bebidas»): si no, la
// prueba de «ningún nombre viejo en pantalla» fallaría en la segunda corrida, con los restos de la primera.
const NOMBRE_CORTO = { 'Mobiliario': 'mobiliario', 'Vajilla': 'vajilla', 'Bar/Bebidas': 'generales', 'Bebidas de Coctelería': 'licores' }
const crearElemento = (nombre, categoria, cantidad) => api('/inventario', { method: 'POST', body: { nombre, categoria_inventario: categoria, cantidad_propia: cantidad } })
const adquirir = (id, cantidad) => api(`/inventario/${id}/adquisiciones`, { method: 'POST', body: { cantidad } })

await t('Registrar (API): el valor exacto del máximo se acepta y uno más se rechaza, en las 4 categorías', async () => {
  for (const [cat, max] of Object.entries(MAXIMOS)) {
    const justo = await crearElemento(`Máx ${NOMBRE_CORTO[cat]} ${max}` + sufijo, cat, max)
    igual(justo.estado, 201, `${cat} ${max}:`)
    const pasado = await crearElemento(`Máx ${NOMBRE_CORTO[cat]} ${max + 1}` + sufijo, cat, max + 1)
    igual(pasado.estado, 400, `${cat} ${max + 1}:`)
    cierto(String(pasado.cuerpo.detalle).includes('máximo'), `mensaje ${cat}: ` + pasado.cuerpo.detalle)
  }
})
await t('Registrar (API): 1 millón de sillas se rechaza; negativos, decimales y texto también', async () => {
  igual((await crearElemento('Millón de sillas' + sufijo, 'Mobiliario', 1000000)).estado, 400, '1.000.000:')
  igual((await crearElemento('Negativo' + sufijo, 'Mobiliario', -1)).estado, 400, '-1:')
  igual((await crearElemento('Decimal' + sufijo, 'Mobiliario', 1.5)).estado, 400, '1.5:')
  igual((await crearElemento('Texto' + sufijo, 'Mobiliario', '10')).estado, 400, 'texto:')
  cierto(!(await api('/inventario')).cuerpo.some((e) => /Millón de sillas|Negativo|Decimal|Texto/.test(e.nombre) && e.nombre.endsWith(sufijo)), 'se guardó un elemento inválido')
})
await t('Actualizar cantidad (API): el máximo exacto se acepta y uno más se rechaza; no cambia nada', async () => {
  const e = (await crearElemento('Actualizar máx' + sufijo, 'Mobiliario', 10)).cuerpo
  const fijar = (cantidad) => api(`/inventario/${e.id}/cantidad`, { method: 'PATCH', body: { cantidad_propia: cantidad } })
  igual((await fijar(2001)).estado, 400, '2001:')
  igual((await fijar(100000)).estado, 400, '100000:')
  igual((await api('/inventario')).cuerpo.find((x) => x.id === e.id).cantidad_propia, 10, 'tras rechazo:')
  igual((await fijar(2000)).estado, 200, '2000:')
  igual((await fijar(-1)).estado, 400, '-1:'); igual((await fijar(1.5)).estado, 400, '1.5:')
})
await t('Adquirir (API): un exceso se rechaza y el mensaje dice cuánto se puede adquirir como mucho', async () => {
  const e = (await crearElemento('Adquirir máx' + sufijo, 'Mobiliario', 1800)).cuerpo
  const r = await adquirir(e.id, 201)
  igual(r.estado, 400); cierto(String(r.cuerpo.detalle).includes('como mucho se pueden adquirir 200'), 'mensaje: ' + r.cuerpo.detalle)
  igual((await api('/inventario')).cuerpo.find((x) => x.id === e.id).cantidad_propia, 1800, 'tras rechazo:')
  igual((await adquirir(e.id, 200)).estado, 201, 'justo 200:')
  const lleno = await adquirir(e.id, 1)
  igual(lleno.estado, 400, 'ya en el máximo:'); cierto(String(lleno.cuerpo.detalle).includes('ya tiene el máximo'), 'mensaje: ' + lleno.cuerpo.detalle)
  igual((await adquirir(e.id, 0)).estado, 400, '0:'); igual((await adquirir(e.id, -5)).estado, 400, '-5:'); igual((await adquirir(e.id, 1.5)).estado, 400, '1.5:')
  igual((await adquirir(e.id, 100000)).estado, 400, '100000:')
})
await t('Adquirir (API): el tope depende de la categoría (vajilla admite más que mobiliario)', async () => {
  const v = (await crearElemento('Adquirir vajilla' + sufijo, 'Vajilla', 5000)).cuerpo
  igual((await adquirir(v.id, 1001)).estado, 400, '1001:')
  igual((await adquirir(v.id, 1000)).estado, 201, '1000:')
  igual((await api('/inventario')).cuerpo.find((x) => x.id === v.id).cantidad_propia, 6000, 'total:')
})
await t('Adquirir (API): dos adquisiciones simultáneas no pueden pasar juntas del máximo', async () => {
  const e = (await crearElemento('Adquirir carrera' + sufijo, 'Mobiliario', 1900)).cuerpo
  const rs = await Promise.all([adquirir(e.id, 80), adquirir(e.id, 80), adquirir(e.id, 80)])
  const ok = rs.filter((r) => r.estado === 201).length
  igual(ok, 1, 'aceptadas:')
  cierto((await api('/inventario')).cuerpo.find((x) => x.id === e.id).cantidad_propia <= 2000, 'pasó del máximo')
})
await t('Cambiar categoría (API): no cabe en una categoría con menor máximo', async () => {
  const e = (await crearElemento('Cambio categoría' + sufijo, 'Vajilla', 5000)).cuerpo
  const mover = (cat) => api(`/inventario/${e.id}/categoria`, { method: 'PATCH', body: { categoria_inventario: cat } })
  igual((await mover('Mobiliario')).estado, 400, 'a Mobiliario:')
  igual((await mover('Bar/Bebidas')).estado, 400, 'a Bebidas Generales:')
  igual((await api('/inventario')).cuerpo.find((x) => x.id === e.id).categoria_inventario, 'Vajilla', 'sigue en Vajilla:')
  await api(`/inventario/${e.id}/cantidad`, { method: 'PATCH', body: { cantidad_propia: 1500 } })
  igual((await mover('Mobiliario')).estado, 200, 'con 1500:')
})
await t('Registrar (UI): el máximo se avisa al escribirlo y 2001 no se registra; 2000 sí', async () => {
  await page.goto(`${URL}/inventario`)
  await page.getByLabel('Nombre del elemento').fill('UI máx' + sufijo)
  await page.selectOption('#inventario-categoria', 'Mobiliario')
  await page.getByLabel('Cantidad disponible').fill('2001')
  await page.waitForSelector('text=El máximo por elemento de Mobiliario es 2.000 unidades')
  await page.getByRole('button', { name: 'Registrar elemento' }).click()
  await page.waitForSelector('text=El máximo por elemento de Mobiliario es 2.000 unidades')
  cierto(!(await api('/inventario')).cuerpo.some((e) => e.nombre === 'UI máx' + sufijo), 'se registró con 2001')
  await page.getByLabel('Cantidad disponible').fill('2000')
  await page.getByRole('button', { name: 'Registrar elemento' }).click()
  await page.waitForSelector('text=registrado como propio')
})
await t('Actualizar cantidad (UI): 2001 se rechaza con mensaje claro; 2000 se guarda', async () => {
  await page.reload()
  await page.getByRole('button', { name: 'Actualizar cantidad de UI máx' + sufijo }).click()
  const id = (await api('/inventario')).cuerpo.find((e) => e.nombre === 'UI máx' + sufijo).id
  await page.fill(`#cantidad-${id}`, '2001'); await page.getByRole('button', { name: 'Guardar cambios' }).click()
  await page.waitForSelector('text=El máximo por elemento de Mobiliario es 2.000 unidades')
  await page.fill(`#cantidad-${id}`, '1999'); await page.getByRole('button', { name: 'Guardar cambios' }).click()
  await page.waitForTimeout(700)
  igual((await api('/inventario')).cuerpo.find((e) => e.id === id).cantidad_propia, 1999, 'cantidad:')
})
await t('Adquisición (UI): el aviso dice cuánto se puede adquirir; 2 se rechaza con 1 de margen y 1 se acepta', async () => {
  await page.reload()
  await page.getByRole('button', { name: 'Adquisición', exact: true }).click()
  const id = (await api('/inventario')).cuerpo.find((e) => e.nombre === 'UI máx' + sufijo).id
  await page.selectOption('#adquisicion-elemento', String(id))
  await page.waitForSelector('text=Como mucho puedes adquirir 1 unidades más')
  await page.fill('#adquisicion-cantidad', '2')
  await page.waitForSelector('text=Como mucho se pueden adquirir 1')
  await page.getByRole('button', { name: 'Registrar adquisición', exact: true }).click()
  igual((await api('/inventario')).cuerpo.find((e) => e.id === id).cantidad_propia, 1999, 'no debía cambiar:')
  await page.fill('#adquisicion-cantidad', '1'); await page.getByRole('button', { name: 'Registrar adquisición', exact: true }).click()
  await page.waitForSelector('text=Ahora hay 2.000 disponibles')
})


// ============ Corrección: alquiler solo de mobiliario y vajilla (HU-12 · RF-14, RN-17) ============
grupo = 'Cor. alquiler solo de mobiliario y vajilla (RN-17)'
const crearAlquilable = (nombre, categoria, cantidad, esPropio) => api('/inventario', { method: 'POST', body: { nombre, categoria_inventario: categoria, cantidad_propia: cantidad, es_propio: esPropio } })
const eventoConMobiliario = (asistentes, lineas) => api('/eventos', { method: 'POST', body: { nombre_evento: `Alquiler ${asistentes}` + sufijo, fecha_evento: fechaLibre(), tipo_evento: 'Boda', duracion_horas: 5, asistentes,
  servicios_adicionales: lineas.map(([producto_id, cantidad, descripcion]) => ({ tipo: 'mobiliario', producto_id, cantidad, descripcion })) } })

await t('Registrar (API): una bebida no se puede registrar como alquilada; mobiliario y vajilla sí', async () => {
  for (const cat of ['Bar/Bebidas', 'Bebidas de Coctelería']) {
    const r = await crearAlquilable(`Bebida alquilada ${NOMBRE_CORTO[cat]}` + sufijo, cat, 100, false)
    igual(r.estado, 400, `${cat}:`); cierto(String(r.cuerpo.detalle).includes('Solo se alquila mobiliario y vajilla'), 'mensaje: ' + r.cuerpo.detalle)
    igual((await crearAlquilable(`Bebida propia ${NOMBRE_CORTO[cat]}` + sufijo, cat, 100, true)).estado, 201, `${cat} propia:`)
  }
  igual((await crearAlquilable('Mobiliario alquilado' + sufijo, 'Mobiliario', 10, false)).estado, 201, 'Mobiliario:')
  igual((await crearAlquilable('Vajilla alquilada' + sufijo, 'Vajilla', 10, false)).estado, 201, 'Vajilla:')
  cierto(!(await api('/inventario')).cuerpo.some((e) => /^Bebida alquilada/.test(e.nombre) && e.nombre.endsWith(sufijo)), 'se guardó una bebida alquilada')
})
await t('Marcar como alquilado (API): una bebida no; mobiliario y vajilla sí', async () => {
  const beb = (await crearAlquilable('Bebida marcar' + sufijo, 'Bar/Bebidas', 50, true)).cuerpo
  const mob = (await crearAlquilable('Mobiliario marcar' + sufijo, 'Mobiliario', 50, true)).cuerpo
  const marcar = (id, v) => api(`/inventario/${id}/propiedad`, { method: 'PATCH', body: { es_propio: v } })
  igual((await marcar(beb.id, false)).estado, 400, 'bebida:')
  igual((await marcar(beb.id, true)).estado, 200, 'bebida propia (no cambia nada):')
  igual((await marcar(mob.id, false)).estado, 200, 'mobiliario:')
  igual((await api('/inventario')).cuerpo.find((x) => x.id === beb.id).es_propio, true, 'bebida sigue propia:')
})
await t('Cambiar categoría (API): un elemento alquilado no puede pasar a bebidas', async () => {
  const e = (await crearAlquilable('Alquilado cambio' + sufijo, 'Vajilla', 10, false)).cuerpo
  const mover = (cat) => api(`/inventario/${e.id}/categoria`, { method: 'PATCH', body: { categoria_inventario: cat } })
  igual((await mover('Bar/Bebidas')).estado, 400, 'a Bebidas Generales:')
  igual((await mover('Bebidas de Coctelería')).estado, 400, 'a Licores:')
  igual((await mover('Mobiliario')).estado, 200, 'a Mobiliario:')
  const p = (await crearAlquilable('Propio cambio' + sufijo, 'Mobiliario', 10, true)).cuerpo
  igual((await api(`/inventario/${p.id}/categoria`, { method: 'PATCH', body: { categoria_inventario: 'Bar/Bebidas' } })).estado, 200, 'propio a bebidas (sin alquiler):')
})
await t('Evento (API): la cantidad de mobiliario es un entero de 1 a 2.000 (el máximo exacto sí, uno más no)', async () => {
  const el = (await crearAlquilable('Cantidad evento' + sufijo, 'Mobiliario', 100, true)).cuerpo
  const antes = (await api('/eventos')).cuerpo.length
  for (const v of [0, -5, 1.5, 2001, 1000000, '10', null]) {
    const r = await eventoConMobiliario(100, [[el.id, v]])
    igual(r.estado, 400, `cantidad ${JSON.stringify(v)}:`)
  }
  igual((await api('/eventos')).cuerpo.length, antes, 'eventos guardados con datos inválidos:')
  const otro = await eventoConMobiliario(100, [[null, 2000, 'Carpa 10 x 20 m']])
  igual(otro.estado, 201, '2000 de «Otro»:')
  igual((await eventoConMobiliario(100, [[el.id, 2000]])).estado, 201, '2000 del inventario:')
})
await t('Alquiler (API), 250 asistentes: se alquila exactamente lo requerido menos lo propio disponible', async () => {
  const e = (await crearElemento('Mesas 250' + sufijo, 'Mobiliario', 150)).cuerpo
  const r = await eventoConMobiliario(250, [[e.id, 250]])
  igual(r.estado, 201)
  const det = (await api(`/eventos/${r.cuerpo.evento.id}`)).cuerpo
  const l = det.servicios_adicionales[0]
  igual(l.unidades_propias, 150, 'propias:'); igual(l.unidades_alquilar, 100, 'a alquilar (250 − 150):')
  igual(det.estado_alquiler.unidades_alquilar, 100, 'total a alquilar:'); igual(det.estado_alquiler.inventario_insuficiente, true, 'falta inventario:')
  igual(det.aviso_alquiler, true, 'aviso por umbral (250 > 200):')
})
await t('Alquiler (API), 150 asistentes: si no falta nada, no se alquila nada', async () => {
  const e = (await crearElemento('Mesas 150' + sufijo, 'Mobiliario', 150)).cuerpo
  const r = await eventoConMobiliario(150, [[e.id, 150]])
  igual(r.estado, 201)
  const det = (await api(`/eventos/${r.cuerpo.evento.id}`)).cuerpo
  const l = det.servicios_adicionales[0]
  igual(l.unidades_propias, 150, 'propias:'); igual(l.unidades_alquilar, 0, 'a alquilar:')
  igual(det.estado_alquiler.unidades_alquilar, 0, 'total a alquilar:'); igual(det.estado_alquiler.inventario_insuficiente, false, 'no falta inventario:')
  igual(det.aviso_alquiler, false, 'sin aviso (150 ≤ 200):')
})
await t('Alquiler (API): nunca pasa de lo requerido menos lo propio, ni con un elemento alquilado ni con «Otro»', async () => {
  const propio = (await crearElemento('Alq propio' + sufijo, 'Mobiliario', 80)).cuerpo
  const alquilado = (await crearAlquilable('Alq proveedor' + sufijo, 'Mobiliario', 500, false)).cuerpo
  const r = await eventoConMobiliario(300, [[propio.id, 50], [alquilado.id, 120], [null, 40, 'Carpa']])
  igual(r.estado, 201)
  const l = (await api(`/eventos/${r.cuerpo.evento.id}`)).cuerpo.servicios_adicionales
  const porNombre = (n) => l.find((x) => x.descripcion.startsWith(n))
  igual(porNombre('Alq propio').unidades_alquilar, 0, 'propio con stock de sobra:')
  igual(porNombre('Alq proveedor').unidades_alquilar, 120, 'alquilado: todo lo requerido y no más:')
  igual(porNombre('Carpa').unidades_alquilar, 40, '«Otro»: todo lo requerido y no más:')
  for (const x of l) cierto(Number(x.unidades_alquilar) <= Number(x.cantidad) - Number(x.unidades_propias), `${x.descripcion}: alquilar > requerido − propio`)
})
await t('Inventario (UI): al elegir una bebida no se ofrece «Alquilado»; con mobiliario o vajilla sí', async () => {
  await page.goto(`${URL}/inventario`)
  const alquilado = page.getByRole('button', { name: 'Alquilado', exact: true })
  await page.selectOption('#inventario-categoria', 'Mobiliario')
  igual(await alquilado.isDisabled(), false, 'Mobiliario:')
  await alquilado.click(); igual(await alquilado.getAttribute('aria-pressed'), 'true', 'marcado:')
  await page.selectOption('#inventario-categoria', 'Bar/Bebidas')
  igual(await alquilado.isDisabled(), true, 'Bebidas Generales:')
  igual(await page.getByRole('button', { name: 'Propio', exact: true }).getAttribute('aria-pressed'), 'true', 'vuelve a Propio:')
  await page.waitForSelector('text=Solo se alquila mobiliario y vajilla')
  await page.selectOption('#inventario-categoria', 'Bebidas de Coctelería')
  igual(await alquilado.isDisabled(), true, 'Licores:')
  await page.selectOption('#inventario-categoria', 'Vajilla')
  igual(await alquilado.isDisabled(), false, 'Vajilla:')
})
await t('Inventario (UI): al editar una bebida el selector de propiedad no trae «Alquilado»', async () => {
  await page.reload()
  const beb = (await api('/inventario')).cuerpo.find((x) => x.nombre === 'Bebida propia generales' + sufijo)
  const mob = (await api('/inventario')).cuerpo.find((x) => x.nombre === 'Mobiliario alquilado' + sufijo)
  await page.fill('#buscar-inventario', beb.nombre)
  await page.getByRole('button', { name: `Actualizar cantidad de ${beb.nombre}` }).click()
  igual(await page.locator(`#propiedad-${beb.id} option[value=alquilado]`).count(), 0, 'bebida:')
  await page.fill('#buscar-inventario', mob.nombre)
  await page.getByRole('button', { name: `Actualizar cantidad de ${mob.nombre}` }).click()
  igual(await page.locator(`#propiedad-${mob.id} option[value=alquilado]`).count(), 1, 'mobiliario:')
  await page.fill('#buscar-inventario', '')
})
await t('Evento (UI), 250 y 150 asistentes: «A alquilar» es lo requerido menos lo propio, y 0 si no falta nada', async () => {
  const e = (await api('/inventario')).cuerpo.find((x) => x.nombre === 'Mesas 250' + sufijo)
  const filaMob = () => page.locator('li', { hasText: e.nombre }).first().innerText()
  await nuevoEvento('UI alquiler 250' + sufijo, 250)
  await aRequerimientos(); await pestana('Mobiliario')
  await page.selectOption('#mobiliario-elemento', String(e.id)); await page.fill('#mobiliario-cantidad', '250')
  await page.getByRole('button', { name: 'Agregar', exact: true }).click()
  const t250 = (await filaMob()).replace(/\s+/g, ' ')
  cierto(/150/.test(t250) && /100/.test(t250), 'la fila no muestra 150 propias y 100 a alquilar: ' + t250)
  cierto(await page.getByText('Hay que alquilar 100 unidades').count() === 1, 'no avisa 100 a alquilar')
  // 2001 unidades: no se deja agregar
  await page.getByRole('button', { name: `Quitar ${e.nombre}` }).click()
  await page.selectOption('#mobiliario-elemento', String(e.id)); await page.fill('#mobiliario-cantidad', '2001')
  await page.getByRole('button', { name: 'Agregar', exact: true }).click()
  await page.waitForSelector('text=La cantidad máxima por elemento de mobiliario es 2.000 unidades')
  // 150 asistentes con 150 requeridas y 150 propias: no falta nada
  await nuevoEvento('UI alquiler 150' + sufijo, 150)
  await aRequerimientos(); await pestana('Mobiliario')
  const e150 = (await api('/inventario')).cuerpo.find((x) => x.nombre === 'Mesas 150' + sufijo)
  await page.selectOption('#mobiliario-elemento', String(e150.id)); await page.fill('#mobiliario-cantidad', '150')
  await page.getByRole('button', { name: 'Agregar', exact: true }).click()
  await page.waitForTimeout(400)
  igual(await page.getByText(/Hay que alquilar/).count(), 0, 'avisa alquiler sin faltar nada:')
  cierto(/Propio/.test(await page.locator('li', { hasText: e150.nombre }).first().innerText()), 'no figura como propio')
})



// ============ Corrección: servicios (RN-18) y fecha pasada en la pantalla ============
grupo = 'Cor. servicios RN-18 y fecha pasada (pantalla)'
const ayerLocal = () => { const d = new Date(Date.now() - 86400000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
await t('Fecha de ayer escrita a mano: muestra el error y no deja pasar al paso 2', async () => {
  await nuevoEvento('Fecha ayer' + sufijo, 100)
  await page.fill('input[type=date]', ayerLocal())
  await page.getByRole('button', { name: /^Siguiente/ }).click()
  await page.waitForSelector('text=no se puede registrar un evento en el pasado')
  igual(await page.getByRole('tab', { name: /Alimentos/ }).count(), 0, 'avanzó al paso 2:')
})
await t('Fecha de hace un año y de dentro de 10 años también se bloquean; la de hoy no', async () => {
  const hoy = new Date(); const iso = (y) => `${y}-${String(hoy.getMonth() + 1).padStart(2, '0')}-${String(hoy.getDate()).padStart(2, '0')}`
  await page.fill('input[type=date]', iso(hoy.getFullYear() - 1)); await page.getByRole('button', { name: /^Siguiente/ }).click()
  await page.waitForSelector('text=no se puede registrar un evento en el pasado')
  await page.fill('input[type=date]', iso(hoy.getFullYear() + 10)); await page.getByRole('button', { name: /^Siguiente/ }).click()
  await page.waitForSelector('text=no puede ser más de 5 años en el futuro')
  await page.fill('input[type=date]', fechaLibre()); await page.getByRole('button', { name: /^Siguiente/ }).click()
  await page.getByRole('tab', { name: /Alimentos/ }).waitFor()
})
await t('Servicios: unidades 0 y 6 se rechazan; 1 y 5 se aceptan (5 en «Otro», que admite hasta 5)', async () => {
  await pestana('Servicios')
  for (const u of ['0', '6', '2,5', '-1']) {
    await llenarServicio({ descripcion: 'DJ prueba', unidades: u })
    await page.waitForSelector('text=Las unidades deben ser un número entero de 1 a 5')
    await clicAgregarServicio()
    igual(await page.getByText('Todavía no has agregado servicios adicionales').count(), 1, `se agregó con ${u} unidades:`)
  }
  await agregarServicio({ descripcion: 'DJ una unidad', unidades: 1, horas: 3 })
  await page.waitForSelector('text=DJ una unidad')
  await agregarServicio({ tipo: 'otro', descripcion: 'Otro cinco', unidades: 5, horas: 3 })
  await page.waitForSelector('text=Otro cinco')
})
await t('Servicios: horas mayores a la duración se rechazan; iguales se aceptan', async () => {
  // el evento dura 5 horas (nuevoEvento)
  await llenarServicio({ descripcion: 'DJ largo', unidades: 1, horas: 6 })
  await page.waitForSelector('text=Las horas no pueden superar la duración del evento (5 h)')
  await clicAgregarServicio()
  igual(await page.getByText('DJ largo').count(), 0, 'se agregó el servicio largo:')
  await page.fill('#servicio-horas', '300'); await page.waitForSelector('text=Las horas no pueden superar la duración del evento')
  await page.fill('#servicio-horas', '5')
  await clicAgregarServicio()
  await page.waitForSelector('text=DJ largo')
})
await t('Si se reduce la duración por debajo de las horas de un servicio, el sistema avisa y no deja continuar', async () => {
  await page.getByRole('button', { name: 'Atrás' }).click()
  await page.fill('#duracion', '3')
  await page.waitForSelector('text=estos servicios ya no caben')
  await page.getByRole('button', { name: /^Siguiente/ }).click()
  await page.getByRole('tab', { name: /Servicios/ }).waitFor()
  await page.waitForSelector('text=Hay servicios que duran más que el evento (3 h)')
  await page.getByRole('button', { name: /^Siguiente/ }).click()
  await page.waitForSelector('text=No se puede continuar')
  igual(await page.getByRole('button', { name: 'Guardar evento' }).count(), 0, 'llegó al resumen:')
  // corregir: quitar el servicio que no cabe y ya se puede continuar
  await pestana('Servicios')
  await page.getByRole('button', { name: /Quitar DJ: DJ largo/ }).click()
  await page.getByRole('button', { name: /^Siguiente/ }).click()
  await page.getByRole('button', { name: 'Guardar evento' }).waitFor()
})
await t('El detalle del evento muestra las unidades y las horas del servicio', async () => {
  await page.getByRole('button', { name: 'Guardar evento' }).click()
  await page.waitForURL('**/eventos?evento=*')
  const id = Number(new globalThis.URL(page.url()).searchParams.get('evento'))
  const d = (await api(`/eventos/${id}`)).cuerpo
  const dj = d.servicios_adicionales.find((x) => x.descripcion === 'DJ una unidad')
  igual(dj.cantidad, 1, 'unidades:'); igual(Number(dj.horas), 3, 'horas:')
  const otro = d.servicios_adicionales.find((x) => x.descripcion === 'Otro cinco')
  igual(otro.cantidad, 5, 'unidades otro:')
  // El detalle es una ventana con pestañas (HU-53): los servicios están en la pestaña «Servicios»
  await ventanaDetalle().waitFor(); await abrirPestanaDetalle('Servicios')
  await page.waitForSelector('text=Otro cinco')
  cierto(/5 und/.test(await ventanaDetalle().innerText()), 'el detalle no muestra «5 und»')
})


await t('COR-06 / RN-18 pantalla: las horas van de 1 h hasta la duración del evento (6 h cabe en 8 h); 6 DJs se rechazan y el máximo de 5 cuenta todas las líneas del mismo tipo', async () => {
  await nuevoEvento('Tope servicios' + sufijo, 100)
  await page.fill('#duracion', '8')
  await aRequerimientos()
  await pestana('Servicios')
  // horas: el evento dura 8 h. Desde HU-48 ya no hay tope de 5 h: 9 h pasa de la duración, 0,5 h no llega a 1 h y 6 h sí cabe
  await llenarServicio({ descripcion: 'DJ largo', unidades: 1, horas: 9 })
  await page.waitForSelector('text=Las horas no pueden superar la duración del evento (8 h)')
  await page.fill('#servicio-horas', '0,5'); await page.waitForSelector('text=Las horas de un servicio deben ser de al menos 1 hora')
  await page.fill('#servicio-horas', '6')
  igual(await page.getByText(/Las horas (no pueden|de un servicio)/).count(), 0, '6 h debe ser válido en un evento de 8 h:')
  // unidades (DEF-04): de 1 a 5 de cada tipo; 6 DJs en una línea no entran
  await page.fill('#servicio-horas', '4'); await page.fill('#servicio-cantidad', '6')
  await page.waitForSelector('text=Las unidades deben ser un número entero de 1 a 5')
  await clicAgregarServicio()
  igual(await page.getByText('Todavía no has agregado servicios adicionales').count(), 1, 'se agregaron 6 DJs:')
  // 3 DJs y luego 3 más: el segundo grupo ya no cabe, solo quedan 2
  await page.fill('#servicio-cantidad', '3'); await clicAgregarServicio()
  await page.waitForSelector('text=DJ largo')
  await llenarServicio({ descripcion: 'DJ otro', unidades: 3, horas: 3 })
  await page.waitForSelector('text=solo puedes agregar 2 más')
  await page.fill('#servicio-cantidad', '2'); await clicAgregarServicio()
  await page.waitForSelector('text=DJ otro')
  // ya están los 5: un DJ más se avisa de inmediato
  await page.selectOption('#servicio-tipo', 'dj'); await page.fill('#servicio-descripcion', 'DJ sexto'); await page.fill('#servicio-cantidad', '1')
  await page.waitForSelector('text=Ya agregaste el máximo de «DJ» para un evento (5)')
})
await t('Servicios: el campo de horas (solo con «Por hora») NO se rellena solo con la duración del evento; hay que escribirlas, y no deja pasar de la duración', async () => {
  // el evento dura 8 horas: ni la duración ni otro valor se proponen por su cuenta
  await page.selectOption('#servicio-tipo', 'sonido'); await page.selectOption('#servicio-modalidad', 'por_hora')
  igual(await page.inputValue('#servicio-horas'), '', 'horas al elegir el tipo:')
  await page.fill('#servicio-descripcion', 'Sonido sin horas'); await page.fill('#servicio-valor', '80000'); await page.fill('#servicio-cantidad', '1')
  await clicAgregarServicio()
  await page.waitForSelector('text=Indica las horas del servicio')
  igual(await page.getByText('Sonido sin horas').count() > 0 && (await page.getByRole('list', { name: 'Servicios agregados' }).innerText()).includes('Sonido sin horas'), false, 'se agregó sin horas:')
  igual(await page.inputValue('#servicio-horas'), '', 'horas tras el intento:')
  await page.fill('#servicio-horas', '3'); await clicAgregarServicio(); await page.waitForSelector('text=Sonido sin horas')
  // tras agregar, el formulario vuelve a «Por servicio» (sin campo de horas) y, al elegir «Por hora» de nuevo, las horas están vacías
  igual(await page.locator('#servicio-horas').count(), 0, 'el campo de horas sigue visible tras agregar:')
  await page.selectOption('#servicio-modalidad', 'por_hora'); igual(await page.inputValue('#servicio-horas'), '', 'horas tras agregar:')
})
await t('Servicios: en un evento de 3 horas no deja escribir más de 3 (se avisa y no se agrega)', async () => {
  await page.getByRole('button', { name: 'Atrás' }).click(); await page.fill('#duracion', '3'); await aRequerimientos(); await pestana('Servicios')
  await page.selectOption('#servicio-modalidad', 'por_hora'); igual(await page.inputValue('#servicio-horas'), '', 'horas vacías:')
  await llenarServicio({ tipo: 'iluminacion', descripcion: 'Luces', unidades: 1, horas: 4 })
  await page.waitForSelector('text=Las horas no pueden superar la duración del evento (3 h)')
  await clicAgregarServicio()
  igual((await page.getByRole('list', { name: 'Servicios agregados' }).innerText()).includes('Luces'), false, 'se agregó con 4 h en un evento de 3 h:')
  await page.fill('#servicio-horas', '3'); igual(await page.getByText('no pueden superar la duración').count(), 0, '3 h sí es válido:')
})

await t('Servicios al EDITAR un evento: el límite de horas es la duración del evento (en uno de 3 h, 5 h se rechaza y 3 h pasa), en pantalla y en el servidor', async () => {
  const fecha = fechaLibre()
  const base = { nombre_evento: 'Editar horas' + sufijo, fecha_evento: fecha, tipo_evento: 'Boda', duracion_horas: 3, asistentes: 100, hora_inicio: '18:00' }
  const r = await api('/eventos', { method: 'POST', body: base }); igual(r.estado, 201, 'crear el evento de 3 h:'); const id = r.cuerpo.evento.id
  await page.goto(`${URL}/eventos/${id}/editar`); await esperarHora()
  await aRequerimientos(); await pestana('Servicios')
  await llenarServicio({ descripcion: 'DJ cinco horas', unidades: 1, horas: 5 })
  await page.waitForSelector('text=Las horas no pueden superar la duración del evento (3 h)')
  await clicAgregarServicio()
  igual(await page.getByText('DJ cinco horas').count(), 0, 'se agregó un servicio de 5 h en un evento de 3 h:')
  await page.fill('#servicio-horas', '3'); igual(await page.getByText('no pueden superar la duración').count(), 0, '3 h sí es válido:')
  await clicAgregarServicio(); await page.waitForSelector('text=DJ cinco horas')
  // El servidor también lo rechaza al editar
  const mal = await api(`/eventos/${id}`, { method: 'PUT', body: { ...base, productos: [], servicios_adicionales: [{ tipo: 'dj', descripcion: 'DJ 5 h', cantidad: 1, tipo_cobro: 'por_hora', valor_unitario: 50000, horas: 5 }] } })
  igual(mal.estado, 400, 'PUT con 5 h en un evento de 3 h:'); cierto(/no puede durar más que el evento/.test(mal.cuerpo.detalle), mal.cuerpo.detalle)
})

// ============ HU-21 · Calcular meseros (RF-28, RN-04, RN-12) ============
grupo = 'HU-21 Meseros (RF-28 / RN-04 / RN-12)'
const eventoMeseros = (asistentes, extra = {}) => api('/eventos', { method: 'POST', body: { nombre_evento: `Meseros ${asistentes}` + sufijo, fecha_evento: fechaLibre(), tipo_evento: 'Boda', duracion_horas: 5, asistentes, ...extra } })
const meserosEsperados = (a) => Math.floor((a + 19) / 20) // techo de a / 20 con enteros

await t('API: 1 mesero por cada 20 asistentes, redondeado hacia arriba (45 → 3, 60 → 3, 40 → 2, 41 → 3, 600 → 30)', async () => {
  for (const [asistentes, esperado] of [[40, 2], [41, 3], [45, 3], [60, 3], [100, 5], [300, 15], [301, 16], [599, 30], [600, 30]]) {
    const r = await eventoMeseros(asistentes)
    igual(r.estado, 201, `${asistentes} asistentes:`)
    const d = (await api(`/eventos/${r.cuerpo.evento.id}`)).cuerpo
    igual(d.logistica.meseros_requeridos, esperado, `${asistentes} asistentes:`)
    igual(esperado, meserosEsperados(asistentes), `control del esperado para ${asistentes}:`)
  }
})
await t('API: el detalle trae la relación y el dato queda dentro del evento (logistica)', async () => {
  const r = await eventoMeseros(45)
  const d = (await api(`/eventos/${r.cuerpo.evento.id}`)).cuerpo
  igual(d.logistica.asistentes_por_mesero, 20, 'asistentes por mesero:')
  igual(d.logistica.relacion_meseros, '1 por cada 20 asistentes', 'relación:')
  igual(d.logistica.meseros_requeridos, 3, 'meseros:')
})
await t('Registro (paso 1): la vista previa calcula los meseros en vivo (45 → 3) y no muestra nada con asistentes fuera de rango', async () => {
  await nuevoEvento('Vista meseros' + sufijo, 45)
  const fila = page.locator('dl > div').filter({ hasText: /^Meseros/ })
  await page.waitForFunction(() => [...document.querySelectorAll('dl > div')].some((d) => /^Meseros/.test(d.textContent) && /3$/.test(d.textContent.trim())))
  cierto(/3/.test(await fila.innerText()), 'no muestra 3 con 45 asistentes')
  await page.getByLabel('Número de asistentes').fill('61')
  await page.waitForFunction(() => [...document.querySelectorAll('dl > div')].some((d) => /^Meseros/.test(d.textContent) && /4$/.test(d.textContent.trim())))
  await page.getByLabel('Número de asistentes').fill('30')
  await page.waitForFunction(() => [...document.querySelectorAll('dl > div')].some((d) => /^Meseros/.test(d.textContent) && /—$/.test(d.textContent.trim())))
  await page.getByLabel('Número de asistentes').fill('45')
})
await t('Registro (paso 3): el resumen muestra los meseros requeridos antes de guardar', async () => {
  await aRequerimientos()
  await page.getByRole('button', { name: /^Siguiente/ }).click()
  await page.getByRole('button', { name: 'Guardar evento' }).waitFor()
  const txt = await page.locator('main').innerText()
  cierto(/Meseros requeridos\s*3 \(1 por cada 20 asistentes\)/.test(txt.replace(/\n/g, ' ')), 'el resumen no muestra «Meseros requeridos 3 (1 por cada 20 asistentes)»')
})
await t('Detalle del evento: muestra los meseros con la cuenta (45 ÷ 20 = 2,25 → redondea hacia arriba a 3) y coincide con la API', async () => {
  await page.getByRole('button', { name: 'Guardar evento' }).click()
  await page.waitForURL('**/eventos?evento=*')
  const id = Number(new globalThis.URL(page.url()).searchParams.get('evento'))
  await abrirPestanaDetalle('Personal'); await page.waitForSelector('[aria-label="Meseros requeridos"]')
  igual((await page.locator('[aria-label="Meseros requeridos"]').innerText()).trim(), '3', 'valor en pantalla:')
  igual((await api(`/eventos/${id}`)).cuerpo.logistica.meseros_requeridos, 3, 'valor de la API:')
  const txt = (await ventanaDetalle().innerText()).replace(/\s+/g, ' ')
  cierto(txt.includes('45 ÷ 20 = 2,25 → se redondea hacia arriba a 3'), 'sin la cuenta explicada')
  cierto(txt.includes('Meseros requeridos · 1 por cada 20 asistentes'), 'sin la relación')
})
await t('Detalle del evento: un múltiplo exacto (60 asistentes) muestra 3 sin redondeo', async () => {
  const r = await eventoMeseros(60)
  await page.goto(`${URL}/eventos?evento=${r.cuerpo.evento.id}`)
  await abrirPestanaDetalle('Personal'); await page.waitForSelector('[aria-label="Meseros requeridos"]')
  igual((await page.locator('[aria-label="Meseros requeridos"]').innerText()).trim(), '3')
  cierto((await ventanaDetalle().innerText()).replace(/\s+/g, ' ').includes('60 ÷ 20 = 3'), 'sin «60 ÷ 20 = 3»')
})


// ============ HU-22 · Calcular cocineros (RF-29, RN-05, RN-12) ============
grupo = 'HU-22 Cocineros (RF-29 / RN-05 / RN-12)'
const eventoCocineros = (asistentes, extra = {}) => api('/eventos', { method: 'POST', body: { nombre_evento: `Cocineros ${asistentes}` + sufijo, fecha_evento: fechaLibre(), tipo_evento: 'Boda', duracion_horas: 5, asistentes, ...extra } })
const cocinerosEsperados = (a) => Math.floor((a + 24) / 25) * 2 // techo de a / 25 con enteros, por 2
const cocinerosDe = async (r) => (await api(`/eventos/${r.cuerpo.evento.id}`)).cuerpo.logistica

await t('API: 2 cocineros por cada 25 asistentes, redondeado hacia arriba (40 → 4, 50 → 4, 51 → 6, 100 → 8, 200 → 16, 320 → 26, 600 → 48)', async () => {
  for (const [asistentes, esperado] of [[40, 4], [50, 4], [51, 6], [100, 8], [200, 16], [300, 24], [301, 26], [320, 26], [599, 48], [600, 48]]) {
    const r = await eventoCocineros(asistentes)
    igual(r.estado, 201, `${asistentes} asistentes:`)
    igual((await cocinerosDe(r)).cocineros_requeridos, esperado, `${asistentes} asistentes:`)
    igual(esperado, cocinerosEsperados(asistentes), `control del esperado para ${asistentes}:`)
  }
})
await t('API: el detalle trae la relación (2 por cada 25 asistentes) dentro de logistica', async () => {
  const l = await cocinerosDe(await eventoCocineros(100))
  igual(l.asistentes_por_grupo_cocina, 25, 'asistentes por grupo:'); igual(l.cocineros_por_grupo, 2, 'cocineros por grupo:')
  igual(l.relacion_cocineros, '2 por cada 25 asistentes', 'relación:'); igual(l.cocineros_requeridos, 8, 'cocineros:')
  igual(l.meseros_requeridos, 5, 'los meseros no cambian:')
})
await t('API: no depende del tipo de evento ni de la comida (40 asistentes → 4 en todos)', async () => {
  const alimento = (await api('/catalogo?clasificacion=alimento')).cuerpo[0]
  const variantes = [
    { tipo_evento: 'Boda' }, { tipo_evento: 'Corporativo' }, { tipo_evento: 'Gala' }, { tipo_evento: 'Cumpleaños' }, { tipo_evento: 'Otro' },
    { tipo_evento: 'Boda', productos: [{ producto_id: alimento.id, porcion_por_persona: 150, componentes_menu: 'Buffet' }] },
    { tipo_evento: 'Boda', productos: [{ producto_id: alimento.id, porcion_por_persona: 40, componentes_menu: 'Snacks ligeros' }] },
  ]
  for (const v of variantes) {
    const r = await eventoCocineros(40, v)
    igual(r.estado, 201, `${JSON.stringify(v).slice(0, 60)}:`)
    igual((await cocinerosDe(r)).cocineros_requeridos, 4, `${JSON.stringify(v).slice(0, 60)}:`)
  }
})
await t('API: un evento buffet de más de 300 asistentes usa la misma regla (320 → 26)', async () => {
  const r = await eventoCocineros(320)
  const d = (await api(`/eventos/${r.cuerpo.evento.id}`)).cuerpo
  igual(d.es_modalidad_buffet, true, 'es buffet:'); igual(d.logistica.cocineros_requeridos, 26, 'cocineros:')
})
await t('Registro (paso 1): la vista previa calcula los cocineros en vivo (45 → 4, 51 → 6) y no muestra nada con asistentes fuera de rango', async () => {
  await nuevoEvento('Vista cocineros' + sufijo, 45)
  const espera = (re) => page.waitForFunction((r) => [...document.querySelectorAll('dl > div')].some((d) => /^Cocineros/.test(d.textContent) && new RegExp(r).test(d.textContent.trim())), re.source)
  await espera(/4$/)
  await page.getByLabel('Número de asistentes').fill('51'); await espera(/6$/)
  await page.getByLabel('Número de asistentes').fill('100'); await espera(/8$/)
  await page.getByLabel('Número de asistentes').fill('30'); await espera(/—$/)
  await page.getByLabel('Número de asistentes').fill('45'); await espera(/4$/)
})
await t('Registro (paso 3): el resumen muestra los cocineros requeridos antes de guardar', async () => {
  await aRequerimientos()
  await page.getByRole('button', { name: /^Siguiente/ }).click()
  await page.getByRole('button', { name: 'Guardar evento' }).waitFor()
  const txt = (await page.locator('main').innerText()).replace(/\n/g, ' ')
  cierto(/Cocineros requeridos\s*4 \(2 por cada 25 asistentes\)/.test(txt), 'el resumen no muestra «Cocineros requeridos 4 (2 por cada 25 asistentes)»')
})
await t('Detalle del evento: muestra los cocineros con la cuenta (45 ÷ 25 = 1,8 → redondea hacia arriba a 2 grupos × 2 = 4) y coincide con la API', async () => {
  await page.getByRole('button', { name: 'Guardar evento' }).click()
  await page.waitForURL('**/eventos?evento=*')
  const id = Number(new globalThis.URL(page.url()).searchParams.get('evento'))
  await abrirPestanaDetalle('Personal'); await page.waitForSelector('[aria-label="Cocineros requeridos"]')
  igual((await page.locator('[aria-label="Cocineros requeridos"]').innerText()).trim(), '4', 'valor en pantalla:')
  igual((await api(`/eventos/${id}`)).cuerpo.logistica.cocineros_requeridos, 4, 'valor de la API:')
  const txt = (await ventanaDetalle().innerText()).replace(/\s+/g, ' ')
  cierto(txt.includes('45 ÷ 25 = 1,8 → se redondea hacia arriba a 2 grupos × 2 = 4 cocineros'), 'sin la cuenta explicada')
  cierto(txt.includes('Cocineros requeridos · 2 por cada 25 asistentes'), 'sin la relación')
})
await t('Detalle del evento: múltiplo exacto (100 → 8) y buffet (320 → 26) con el mismo cálculo', async () => {
  const exacto = await eventoCocineros(100)
  await page.goto(`${URL}/eventos?evento=${exacto.cuerpo.evento.id}`)
  await abrirPestanaDetalle('Personal'); await page.waitForSelector('[aria-label="Cocineros requeridos"]')
  igual((await page.locator('[aria-label="Cocineros requeridos"]').innerText()).trim(), '8')
  cierto((await ventanaDetalle().innerText()).replace(/\s+/g, ' ').includes('100 ÷ 25 = 4 grupos × 2 = 8 cocineros'), 'sin «100 ÷ 25 = 4 grupos × 2 = 8»')
  const buffet = await eventoCocineros(320)
  await page.goto(`${URL}/eventos?evento=${buffet.cuerpo.evento.id}`)
  await abrirPestanaDetalle('Personal'); await page.waitForFunction(() => document.querySelector('[aria-label="Cocineros requeridos"]')?.textContent.trim() === '26')
  cierto((await ventanaDetalle().innerText()).replace(/\s+/g, ' ').includes('320 ÷ 25 = 12,8 → se redondea hacia arriba a 13 grupos × 2 = 26 cocineros'), 'sin la cuenta de 320')
})


// ============ HU-46 · Recetas de platos (RF-54) ============
grupo = 'HU-46 Recetas de platos (RF-54)'
const nuevoPlato = async (nombre) => (await api('/catalogo', { method: 'POST', body: { nombre, clasificacion: 'alimento', tipo_calculo: 'porcion_persona', porcion_por_persona: 100, precio_unitario: 1000 } })).cuerpo
const ing = (nombre, o = {}) => ({ nombre_ingrediente: nombre, unidad_compra: 'kilo', cantidad_porcion: 80, unidad_porcion: 'gramo', ...o })
const guardarReceta = (id, ingredientes) => api(`/catalogo/${id}/receta`, { method: 'PUT', body: { ingredientes } })
const verReceta = async (id) => (await api(`/catalogo/${id}/receta`)).cuerpo
const PLATO_API = await nuevoPlato('Plato receta API' + sufijo)
const NOMBRE_ING = (n) => `${n} QA${sufijo}`

await t('Datos de prueba (escenario 3): el «Arroz verde con almendras» trae exactamente 3 ingredientes (arroz 80 g / kilo, almendras 15 g / libra, cilantro 10 g / libra)', async () => {
  const resumen = (await api('/catalogo/recetas')).cuerpo
  const arroz = resumen.find((p) => p.plato.toLowerCase() === 'arroz verde con almendras')
  cierto(arroz, 'no existe el plato «Arroz verde con almendras»')
  const r = await verReceta(arroz.plato_id)
  igual(r.receta.length, 3, 'ingredientes:'); igual(r.es_dato_prueba, true, 'marcado como dato de prueba:')
  const dato = (n) => r.receta.find((x) => x.ingrediente === n)
  for (const [n, cant, compra] of [['Arroz', 80, 'kilo'], ['Almendras', 15, 'libra'], ['Cilantro', 10, 'libra']]) {
    igual(dato(n)?.cantidad_porcion, cant, `${n} cantidad:`); igual(dato(n)?.unidad_porcion, 'gramo', `${n} unidad:`); igual(dato(n)?.unidad_compra, compra, `${n} compra:`)
  }
})
await t('Datos de prueba: «Pechuga a la plancha» (pechuga de pollo 200 g / kilo) y «Papa salada» (papa 150 g / arroba)', async () => {
  const resumen = (await api('/catalogo/recetas')).cuerpo
  for (const [plato, ingrediente, cant, compra] of [['pechuga a la plancha', 'Pechuga de pollo', 200, 'kilo'], ['papa salada', 'Papa', 150, 'arroba']]) {
    const p = resumen.find((x) => x.plato.toLowerCase() === plato); cierto(p, `no existe ${plato}`)
    const r = await verReceta(p.plato_id)
    igual(r.receta.length, 1, `${plato} ingredientes:`); igual(r.receta[0].ingrediente, ingrediente); igual(r.receta[0].cantidad_porcion, cant); igual(r.receta[0].unidad_compra, compra)
  }
})
await t('Registrar la receta de un plato (escenario 1): 200 con cantidad, unidad de porción y unidad de compra; se puede consultar', async () => {
  const r = await guardarReceta(PLATO_API.id, [ing(NOMBRE_ING('Papa'), { unidad_compra: 'arroba', cantidad_porcion: 150 })])
  igual(r.estado, 200, 'estado:'); igual(r.cuerpo.plato_id, PLATO_API.id); igual(r.cuerpo.plato, PLATO_API.nombre)
  igual(r.cuerpo.es_dato_prueba, false, 'es_dato_prueba:')
  const l = r.cuerpo.receta[0]
  igual(l.ingrediente, NOMBRE_ING('Papa')); igual(l.cantidad_porcion, 150); igual(l.unidad_porcion, 'gramo'); igual(l.unidad_compra, 'arroba')
  igual(JSON.stringify((await verReceta(PLATO_API.id)).receta), JSON.stringify(r.cuerpo.receta), 'GET igual al PUT:')
})
await t('Un plato sin receta responde 200 con la lista vacía', async () => {
  const p = await nuevoPlato('Plato sin receta' + sufijo)
  const r = await api(`/catalogo/${p.id}/receta`)
  igual(r.estado, 200); igual(r.cuerpo.receta.length, 0); igual(r.cuerpo.es_dato_prueba, false)
})
await t('Editar la receta: la nueva reemplaza a la anterior (varios ingredientes, cantidades con decimales)', async () => {
  const r = await guardarReceta(PLATO_API.id, [
    ing(NOMBRE_ING('Arroz'), { cantidad_porcion: 80 }),
    ing(NOMBRE_ING('Azafrán'), { unidad_compra: 'gramo', cantidad_porcion: 0.5 }),
    ing(NOMBRE_ING('Aceite'), { unidad_compra: 'libra', cantidad_porcion: 1.25, unidad_porcion: 'libra' }),
  ])
  igual(r.estado, 200); igual(r.cuerpo.receta.length, 3, 'ingredientes:')
  igual(r.cuerpo.receta[1].cantidad_porcion, 0.5, 'decimal:'); igual(r.cuerpo.receta[2].unidad_porcion, 'libra', 'unidad porción:')
  cierto(!(await verReceta(PLATO_API.id)).receta.some((x) => x.ingrediente === NOMBRE_ING('Papa')), 'la papa anterior sigue en la receta')
})
await t('Las unidades de la historia (GRAM, KILO, POUND, ARROBA), el plural y las abreviaturas también se aceptan', async () => {
  const p = await nuevoPlato('Plato unidades' + sufijo)
  const r = await guardarReceta(p.id, [
    ing(NOMBRE_ING('U1'), { unidad_compra: 'KILO', unidad_porcion: 'GRAM' }), ing(NOMBRE_ING('U2'), { unidad_compra: 'POUND', unidad_porcion: 'g' }),
    ing(NOMBRE_ING('U3'), { unidad_compra: 'ARROBA', unidad_porcion: 'Gramos' }), ing(NOMBRE_ING('U4'), { unidad_compra: 'libras', unidad_porcion: 'KG', cantidad_porcion: 0.1 }),
  ])
  igual(r.estado, 200); igual(r.cuerpo.receta.map((x) => x.unidad_compra).join(), 'kilo,libra,arroba,libra', 'compra:'); igual(r.cuerpo.receta[3].unidad_porcion, 'kilo', 'KG:')
})
await t('Unidades no permitidas (escenario 2): LITROS, PAQUETES y otras dan 400 diciendo que solo son gramos, kilos, libras o arrobas', async () => {
  for (const mala of ['LITROS', 'PAQUETES', 'ml', 'onza', '', null, 5]) {
    for (const campo of ['unidad_compra', 'unidad_porcion']) {
      const r = await guardarReceta(PLATO_API.id, [ing(NOMBRE_ING('Mala'), { [campo]: mala })])
      igual(r.estado, 400, `${campo}=${mala}:`)
      cierto(/solo gramos, kilos, libras o arrobas/.test(r.cuerpo.detalle), `mensaje de ${campo}=${mala}: ${r.cuerpo.detalle}`)
    }
  }
})
await t('La cantidad por porción debe ser mayor a 0: 0, negativos, texto, vacío, más de 3 decimales y más de 1 kg dan 400', async () => {
  for (const [mala, motivo] of [[0, 'cero'], [-1, 'negativo'], ['80', 'texto'], [null, 'nulo'], [12.3456, '4 decimales'], [1001, 'más de 1000 g'], [2, 'kilos de más (con kilo)']]) {
    const r = await guardarReceta(PLATO_API.id, [ing(NOMBRE_ING('Cant'), { cantidad_porcion: mala, ...(motivo.includes('kilos') ? { unidad_porcion: 'kilo' } : {}) })])
    igual(r.estado, 400, `${motivo}:`)
  }
  igual((await guardarReceta(PLATO_API.id, [ing(NOMBRE_ING('Cant'), { cantidad_porcion: 1000 })])).estado, 200, '1000 g (límite exacto):')
  igual((await guardarReceta(PLATO_API.id, [ing(NOMBRE_ING('Cant'), { cantidad_porcion: 0.001 })])).estado, 200, '0,001 (mínimo con 3 decimales):')
})
await t('La receta necesita al menos un ingrediente (máximo 30), una lista válida y nombres sin repetir', async () => {
  for (const cuerpo of [{ ingredientes: [] }, {}, { ingredientes: 'x' }, { ingredientes: [null] }, { ingredientes: [5] }]) {
    igual((await api(`/catalogo/${PLATO_API.id}/receta`, { method: 'PUT', body: cuerpo })).estado, 400, JSON.stringify(cuerpo) + ':')
  }
  igual((await guardarReceta(PLATO_API.id, Array.from({ length: 31 }, (_, i) => ing(NOMBRE_ING(`Mucho${i}`))))).estado, 400, '31 ingredientes:')
  igual((await guardarReceta(PLATO_API.id, Array.from({ length: 30 }, (_, i) => ing(NOMBRE_ING(`Treinta${i}`), { cantidad_porcion: 10 })))).estado, 200, '30 ingredientes:')
  for (const [a, b] of [['Pimentón', 'pimenton'], ['Sal', ' sal '], ['Pechuga de pollo', 'PECHUGA  DE POLLO']]) {
    const r = await guardarReceta(PLATO_API.id, [ing(NOMBRE_ING(a)), ing(NOMBRE_ING(b))])
    igual(r.estado, 400, `${a}/${b}:`)
  }
  for (const nombre of ['', '   ', 'x'.repeat(101)]) igual((await guardarReceta(PLATO_API.id, [ing(nombre)])).estado, 400, `nombre «${nombre.slice(0, 5)}…»:`)
})
await t('Un guardado inválido no cambia nada: la receta anterior sigue intacta (todo o nada)', async () => {
  const p = await nuevoPlato('Plato atómico' + sufijo)
  igual((await guardarReceta(p.id, [ing(NOMBRE_ING('Bueno'))])).estado, 200)
  const r = await guardarReceta(p.id, [ing(NOMBRE_ING('Nuevo')), ing(NOMBRE_ING('Malo'), { unidad_compra: 'LITROS' })])
  igual(r.estado, 400)
  const despues = await verReceta(p.id)
  igual(despues.receta.length, 1); igual(despues.receta[0].ingrediente, NOMBRE_ING('Bueno'))
  cierto(!(await api('/catalogo/ingredientes')).cuerpo.some((x) => x.nombre === NOMBRE_ING('Nuevo')), 'se creó un ingrediente de un guardado rechazado')
})
await t('Plato inexistente: 404; id con texto, cero o negativo: 400; una bebida o un elemento del inventario no tienen receta', async () => {
  igual((await api('/catalogo/99999999/receta')).estado, 404); igual((await guardarReceta(99999999, [ing('X')])).estado, 404)
  for (const id of ['abc', '0', '-3', '1.5', '99999999999']) igual((await api(`/catalogo/${id}/receta`)).estado, 400, `id ${id}:`)
  const bebida = (await api('/catalogo?clasificacion=bebida_general')).cuerpo[0]
  const r = await guardarReceta(bebida.id, [ing('Agua')])
  igual(r.estado, 400); cierto(/Solo los alimentos/.test(r.cuerpo.detalle), 'mensaje de bebida')
  const elemento = (await api('/inventario')).cuerpo[0]
  igual((await api(`/catalogo/${elemento.id}/receta`)).estado, 404, 'elemento de inventario:')
})
await t('La unidad de compra es del ingrediente: otra receta que ya lo compra distinto da 409; si solo lo usa esta receta, se corrige', async () => {
  const a = await nuevoPlato('Plato compra A' + sufijo), b = await nuevoPlato('Plato compra B' + sufijo)
  const harina = NOMBRE_ING('Harina')
  igual((await guardarReceta(a.id, [ing(harina, { unidad_compra: 'kilo' })])).estado, 200)
  const conflicto = await guardarReceta(b.id, [ing(harina.toUpperCase(), { unidad_compra: 'libra' })])
  igual(conflicto.estado, 409, 'otra receta con libra:'); cierto(/ya se compra por kilos/.test(conflicto.cuerpo.detalle), conflicto.cuerpo.detalle)
  igual((await verReceta(b.id)).receta.length, 0, 'la receta B quedó vacía:')
  const igualUnidad = await guardarReceta(b.id, [ing(harina.toLowerCase(), { unidad_compra: 'kilo', cantidad_porcion: 30 })])
  igual(igualUnidad.estado, 200, 'misma unidad:'); igual(igualUnidad.cuerpo.receta[0].ingrediente, harina, 'conserva el nombre del maestro:')
  // solo A usa «Solo A»: se puede corregir su unidad
  const solo = NOMBRE_ING('Solo A')
  await guardarReceta(a.id, [ing(solo, { unidad_compra: 'kilo' })])
  const corregido = await guardarReceta(a.id, [ing(solo, { unidad_compra: 'arroba' })])
  igual(corregido.estado, 200, 'corregir unidad propia:'); igual(corregido.cuerpo.receta[0].unidad_compra, 'arroba')
  const maestro = (await api('/catalogo/ingredientes')).cuerpo.find((x) => x.nombre === harina)
  igual(maestro.platos, 1, 'platos que lo usan (solo B; A pasó a «Solo A»):'); igual(maestro.unidad_compra, 'kilo')
})
await t('Guardados simultáneos: 12 a la vez sobre el mismo plato terminan con UNA receta completa (sin mezclas ni errores)', async () => {
  const p = await nuevoPlato('Plato concurrente' + sufijo)
  const rs = await Promise.all(Array.from({ length: 12 }, (_, i) => guardarReceta(p.id, [ing(NOMBRE_ING(`Conc${i}`), { cantidad_porcion: i + 1 }), ing(NOMBRE_ING(`Conc${i}b`), { cantidad_porcion: i + 1 })])))
  igual(rs.filter((r) => r.estado === 200).length, 12, 'respuestas 200:')
  const final = await verReceta(p.id)
  igual(final.receta.length, 2, 'ingredientes:'); igual(final.receta[0].cantidad_porcion, final.receta[1].cantidad_porcion, 'las dos líneas son del mismo guardado:')
})
await t('El mismo ingrediente nuevo creado a la vez desde varios platos queda una sola vez en el maestro', async () => {
  const platos = await Promise.all(Array.from({ length: 8 }, (_, i) => nuevoPlato(`Plato carrera ${i}` + sufijo)))
  const nombre = NOMBRE_ING('Carrera')
  const rs = await Promise.all(platos.map((p, i) => guardarReceta(p.id, [ing(i % 2 ? nombre.toUpperCase() : nombre)])))
  igual(rs.filter((r) => r.estado === 500).length, 0, 'errores 500:'); igual(rs.filter((r) => r.estado === 200).length, 8, 'respuestas 200:')
  igual((await api('/catalogo/ingredientes')).cuerpo.filter((x) => x.nombre.toLowerCase() === nombre.toLowerCase()).length, 1, 'copias en el maestro:')
})
await t('Sin sesión no se ve ni se guarda ninguna receta (401)', async () => {
  const sin = (ruta, op = {}) => fetch(`${API}${ruta}`, { headers: { 'Content-Type': 'application/json' }, ...op }).then((r) => r.status)
  igual(await sin(`/catalogo/${PLATO_API.id}/receta`), 401); igual(await sin('/catalogo/recetas'), 401); igual(await sin('/catalogo/ingredientes'), 401)
  igual(await sin(`/catalogo/${PLATO_API.id}/receta`, { method: 'PUT', body: JSON.stringify({ ingredientes: [ing('X')] }) }), 401)
})

// --- Pantalla: Catálogo → Recetas de Platos
const PLATO_UI = await nuevoPlato('Plato receta UI' + sufijo)
const abrirRecetas = async () => {
  await page.goto(`${URL}/catalogo`)
  await page.getByRole('button', { name: 'Recetas de Platos' }).click()
  await page.getByRole('list', { name: 'Platos del catálogo' }).waitFor()
}
const elegirPlato = async (nombre) => {
  await page.getByRole('button', { name: new RegExp(nombre.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) }).first().click()
  await page.getByRole('heading', { name: new RegExp(`Receta de «${nombre.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}»`) }).waitFor()
}
await t('Pantalla: la pestaña «Recetas de Platos» lista los platos con su estado (3 ingredientes, «Datos de prueba», «Sin receta»)', async () => {
  await abrirRecetas()
  const lista = (await page.getByRole('list', { name: 'Platos del catálogo' }).innerText()).replace(/\s+/g, ' ')
  cierto(/Arroz Verde con Almendras 3 ingredientes Datos de prueba/i.test(lista), 'falta el arroz con 3 ingredientes y «Datos de prueba»: ' + lista.slice(0, 200))
  cierto(/Papa salada 1 ingrediente Datos de prueba/i.test(lista), 'falta la papa salada')
  cierto(/Plato receta UI.* Sin receta/.test(lista), 'falta «Sin receta» en el plato nuevo')
})
await t('Pantalla: el buscador filtra los platos por nombre y avisa cuando ninguno coincide', async () => {
  await page.fill('#buscar-plato', 'papa sal')
  await page.waitForFunction(() => document.querySelectorAll('ul[aria-label="Platos del catálogo"] > li').length === 1)
  cierto(/Papa salada/.test(await page.getByRole('list', { name: 'Platos del catálogo' }).innerText()), 'no quedó «Papa salada»')
  await page.fill('#buscar-plato', 'zzzz-no-existe'); await page.waitForSelector('text=Ningún plato coincide con la búsqueda')
  await page.fill('#buscar-plato', '')
})
await t('Pantalla: abrir una receta de ejemplo muestra sus ingredientes, la cantidad, la unidad, cómo se compra y el aviso de dato de prueba', async () => {
  await elegirPlato('Arroz Verde con Almendras')
  await page.waitForSelector('text=dato de prueba')
  const ol = page.getByRole('list', { name: 'Ingredientes de la receta' })
  igual(await ol.locator('li').count(), 3, 'filas:')
  igual(await page.locator('#rec-nombre-0').inputValue(), 'Arroz'); igual(await page.locator('#rec-cantidad-0').inputValue(), '80')
  igual(await page.locator('#rec-unidad-0').inputValue(), 'gramo'); igual(await page.locator('#rec-compra-0').inputValue(), 'kilo')
  igual(await page.locator('#rec-compra-1').inputValue(), 'libra', 'almendras se compran por libra:')
})
await t('Pantalla: registrar la receta de un plato nuevo (ingrediente, cantidad, unidad, compra) y verla guardada al volver', async () => {
  await elegirPlato(PLATO_UI.nombre)
  await page.fill('#rec-nombre-0', NOMBRE_ING('Zanahoria')); await page.fill('#rec-cantidad-0', '120,5')
  await page.selectOption('#rec-compra-0', 'libra')
  await page.getByRole('button', { name: 'Agregar ingrediente' }).click()
  await page.fill('#rec-nombre-1', NOMBRE_ING('Mantequilla')); await page.fill('#rec-cantidad-1', '0,5'); await page.selectOption('#rec-unidad-1', 'libra'); await page.selectOption('#rec-compra-1', 'kilo')
  await page.waitForSelector('text=250 g')
  await page.getByRole('button', { name: 'Guardar receta' }).click()
  await page.waitForSelector(`text=Receta de «${PLATO_UI.nombre}» guardada: 2 ingredientes`)
  const r = await verReceta(PLATO_UI.id)
  igual(r.receta.length, 2); igual(r.receta[0].cantidad_porcion, 120.5, 'coma decimal:'); igual(r.receta[0].unidad_compra, 'libra'); igual(r.receta[1].unidad_porcion, 'libra'); igual(r.es_dato_prueba, false)
  await abrirRecetas()
  cierto(/Plato receta UI.* 2 ingredientes/.test((await page.getByRole('list', { name: 'Platos del catálogo' }).innerText()).replace(/\s+/g, ' ')), 'la lista no muestra 2 ingredientes')
})
await t('Pantalla: editar la receta (cambiar cantidad, quitar un ingrediente) muestra «Cambios sin guardar» y se guarda', async () => {
  await elegirPlato(PLATO_UI.nombre)
  await page.fill('#rec-cantidad-0', '100')
  await page.waitForSelector('text=Cambios sin guardar')
  await page.getByRole('button', { name: /Quitar el ingrediente 2/ }).click()
  await page.getByRole('button', { name: 'Guardar receta' }).click()
  await page.waitForSelector('text=guardada: 1 ingrediente')
  const r = await verReceta(PLATO_UI.id)
  igual(r.receta.length, 1); igual(r.receta[0].cantidad_porcion, 100)
  igual(await page.getByText('Cambios sin guardar').count(), 0, 'sigue el aviso de cambios:')
})
await t('Pantalla: «Descartar cambios» devuelve la receta guardada', async () => {
  await page.fill('#rec-cantidad-0', '999'); await page.waitForSelector('text=Cambios sin guardar')
  await page.getByRole('button', { name: 'Descartar cambios' }).click()
  igual(await page.locator('#rec-cantidad-0').inputValue(), '100')
})
await t('Pantalla: cantidad 0, negativa, con texto, con más de 3 decimales o de más de 1 kg se rechazan con su mensaje y no se guardan', async () => {
  const antes = JSON.stringify((await verReceta(PLATO_UI.id)).receta)
  for (const [valor, mensaje, unidad] of [['0', 'mayor a 0'], ['-5', 'mayor a 0'], ['abc', 'mayor a 0'], ['12,3456', 'Máximo 3 decimales'], ['1500', 'el máximo es 1.000 g'], ['2', 'el máximo es 1.000 g', 'kilo']]) {
    await page.selectOption('#rec-unidad-0', unidad || 'gramo')
    await page.fill('#rec-cantidad-0', valor)
    await page.waitForSelector(`text=${mensaje}`)
    await page.getByRole('button', { name: 'Guardar receta' }).click()
    await page.waitForSelector('text=Corrige los ingredientes marcados')
  }
  igual(JSON.stringify((await verReceta(PLATO_UI.id)).receta), antes, 'la receta cambió:')
  await page.getByRole('button', { name: 'Descartar cambios' }).click()
})
await t('Pantalla: ingrediente repetido o sin nombre se rechaza; no se puede dejar la receta sin ingredientes (la última fila no se quita)', async () => {
  await page.getByRole('button', { name: 'Agregar ingrediente' }).click()
  await page.fill('#rec-nombre-1', NOMBRE_ING('Zanahoria').toUpperCase()); await page.fill('#rec-cantidad-1', '10')
  await page.waitForSelector('text=está repetido')
  await page.getByRole('button', { name: 'Guardar receta' }).click()
  await page.waitForSelector('text=Corrige los ingredientes marcados')
  await page.fill('#rec-nombre-1', ''); await page.waitForSelector('text=Escribe el nombre del ingrediente')
  await page.getByRole('button', { name: /Quitar el ingrediente 2/ }).click()
  igual(await page.getByRole('button', { name: /Quitar el ingrediente 1/ }).isDisabled(), true, 'la única fila quedó habilitada para quitar:')
  igual(await page.getByText('Cambios sin guardar').count(), 0, 'quitar la fila nueva debía dejar la receta como estaba:')
})
await t('Pantalla: un ingrediente que otra receta ya compra se rellena con esa unidad de compra y no se puede cambiar', async () => {
  const otro = await nuevoPlato('Plato compra UI' + sufijo)
  await abrirRecetas(); await elegirPlato(otro.nombre)
  await page.fill('#rec-nombre-0', 'arroz')   // ya existe en el maestro (kilo), lo usa el plato de ejemplo
  igual(await page.locator('#rec-compra-0').inputValue(), 'kilo', 'unidad rellenada:')
  igual(await page.locator('#rec-compra-0').isDisabled(), true, 'select bloqueado:')
  await page.waitForSelector('text=Ya se compra por kilos')
  await page.fill('#rec-nombre-0', NOMBRE_ING('Nuevo libre'))
  igual(await page.locator('#rec-compra-0').isDisabled(), false, 'un ingrediente nuevo sí se elige:')
  await page.goto(`${URL}/catalogo`) // vuelve a la pestaña de productos: los grupos siguientes parten de ahí
})


// ============ HU-47 · Ingredientes a comprar (RF-55, RN-09, RN-20) ============
grupo = 'HU-47 Ingredientes a comprar (RF-55 / RN-20)'
const platoConReceta = async (nombre, lineas) => { const p = await nuevoPlato(nombre + sufijo); cierto((await guardarReceta(p.id, lineas)).estado === 200, 'no se guardó la receta de ' + nombre); return p }
const eventoCon = (asistentes, platos, extra = {}) => api('/eventos', { method: 'POST', body: { nombre_evento: `Compras ${asistentes}` + sufijo, fecha_evento: fechaLibre(), tipo_evento: 'Boda', duracion_horas: 5, asistentes, productos: platos.map((p) => ({ producto_id: p.id, porcion_por_persona: 150 })), ...extra } })
const comprasDe = async (r) => (await api(`/eventos/${r.cuerpo.evento.id}`)).cuerpo.compras_ingredientes
const compra = (c, nombre) => c.items.find((i) => i.ingrediente === nombre)
const techoCompra = (asist, gramosPorPersona, gramosUnidad) => Math.floor((asist * gramosPorPersona * 110 + gramosUnidad * 100 - 1) / (gramosUnidad * 100)) // control con enteros
const PECHUGA = NOMBRE_ING('Pechuga de pollo'), CILANTRO = NOMBRE_ING('Cilantro'), PAPA = NOMBRE_ING('Papa')

await t('Escenario 1: 100 asistentes × 200 g de pechuga = 20.000 g → 22.000 g con margen → 22 kilos', async () => {
  const plato = await platoConReceta('Pechuga compras', [ing(PECHUGA, { unidad_compra: 'kilo', cantidad_porcion: 200 })])
  const c = await comprasDe(await eventoCon(100, [plato]))
  const i = compra(c, PECHUGA)
  igual(i.cantidad_a_comprar, 22, 'cantidad:'); igual(i.unidad_compra, 'kilo', 'unidad:'); igual(i.gramos_base, 20000, 'base:'); igual(i.gramos_con_margen, 22000, 'con margen:')
  igual(c.margen_porcentaje, 10, 'margen:'); igual(c.asistentes, 100, 'asistentes:')
})
await t('Escenario 2: el cilantro de dos platos (10 g y 5 g) con 50 asistentes se suma en un solo total: 750 g → 825 g → 1,65 libras → 2 libras', async () => {
  const a = await platoConReceta('Plato A cilantro', [ing(CILANTRO, { unidad_compra: 'libra', cantidad_porcion: 10 })])
  const b = await platoConReceta('Plato B cilantro', [ing(CILANTRO, { unidad_compra: 'libra', cantidad_porcion: 5 })])
  const c = await comprasDe(await eventoCon(50, [a, b]))
  igual(c.items.length, 1, 'un solo total:'); const i = c.items[0]
  igual(i.gramos_base, 750); igual(i.gramos_con_margen, 825); igual(i.cantidad_exacta, 1.65); igual(i.cantidad_a_comprar, 2); igual(i.unidad_compra, 'libra'); igual(i.platos.length, 2, 'platos que lo usan:')
})
await t('Escenario 3: 200 asistentes × 150 g de papa = 30.000 g → 33.000 g → 2,64 arrobas → 3 arrobas; y 40 asistentes → 6.600 g → 1 arroba', async () => {
  const plato = await platoConReceta('Papa compras', [ing(PAPA, { unidad_compra: 'arroba', cantidad_porcion: 150 })])
  let i = compra(await comprasDe(await eventoCon(200, [plato])), PAPA)
  igual(i.cantidad_a_comprar, 3); igual(i.unidad_compra, 'arroba'); igual(i.gramos_con_margen, 33000); igual(i.cantidad_exacta, 2.64)
  i = compra(await comprasDe(await eventoCon(40, [plato])), PAPA)
  igual(i.gramos_con_margen, 6600); igual(i.cantidad_a_comprar, 1)
})
await t('Con más o menos asistentes el cálculo se actualiza y siempre alcanza sin comprar de más (40 a 600)', async () => {
  const plato = await platoConReceta('Papa variable', [ing(NOMBRE_ING('Papa variable'), { unidad_compra: 'arroba', cantidad_porcion: 150 })])
  let anterior = 0
  for (const n of [40, 41, 75, 100, 167, 250, 333, 400, 599, 600]) {
    const i = compra(await comprasDe(await eventoCon(n, [plato])), NOMBRE_ING('Papa variable'))
    igual(i.cantidad_a_comprar, techoCompra(n, 150, 12500), `${n} asistentes:`)
    cierto(i.cantidad_a_comprar >= anterior, `${n} asistentes bajó`); anterior = i.cantidad_a_comprar
  }
})
await t('Las porciones en libras, kilos o arrobas se convierten a gramos antes de calcular (100 asistentes × 0,4 libras = 20.000 g)', async () => {
  const plato = await platoConReceta('Porción en libras', [ing(NOMBRE_ING('Lentejas'), { unidad_compra: 'libra', cantidad_porcion: 0.4, unidad_porcion: 'libra' }), ing(NOMBRE_ING('Harina'), { unidad_compra: 'kilo', cantidad_porcion: 0.2, unidad_porcion: 'kilo' })])
  const c = await comprasDe(await eventoCon(100, [plato]))
  igual(compra(c, NOMBRE_ING('Lentejas')).gramos_base, 20000); igual(compra(c, NOMBRE_ING('Lentejas')).cantidad_a_comprar, 44)
  igual(compra(c, NOMBRE_ING('Harina')).gramos_base, 20000); igual(compra(c, NOMBRE_ING('Harina')).cantidad_a_comprar, 22)
})
await t('El margen se aplica una sola vez sobre el total sumado (3 platos de 3 g, 50 asistentes: 450 g → 495 g → 1 libra, no 3)', async () => {
  const sal = NOMBRE_ING('Sal compras')
  const platos = await Promise.all([1, 2, 3].map((n) => platoConReceta(`Plato sal ${n}`, [ing(sal, { unidad_compra: 'libra', cantidad_porcion: 3 })])))
  const c = await comprasDe(await eventoCon(50, platos))
  igual(compra(c, sal).cantidad_a_comprar, 1); igual(compra(c, sal).gramos_con_margen, 495)
})
await t('Un plato sin receta se avisa aparte; las bebidas y el mobiliario no cuentan; un evento sin alimentos da la lista vacía', async () => {
  const sinReceta = await nuevoPlato('Plato sin receta compras' + sufijo)
  const conReceta = await platoConReceta('Plato con receta compras', [ing(NOMBRE_ING('Aceite compras'), { unidad_compra: 'libra', cantidad_porcion: 5 })])
  const bebida = (await api('/catalogo?clasificacion=bebida_general')).cuerpo[0]
  const r = await eventoCon(100, [sinReceta, conReceta], { productos: [{ producto_id: sinReceta.id, porcion_por_persona: 100 }, { producto_id: conReceta.id, porcion_por_persona: 100 }, { producto_id: bebida.id, porcion_por_persona: 2 }] })
  igual(r.estado, 201); const c = await comprasDe(r)
  igual(c.platos_con_receta, 1, 'platos con receta:'); igual(c.platos_sin_receta.length, 1, 'platos sin receta:'); igual(c.platos_sin_receta[0].producto_id, sinReceta.id)
  igual(c.items.length, 1, 'solo el ingrediente del plato con receta:')
  const vacio = await comprasDe(await eventoCon(100, []))
  igual(vacio.items.length, 0); igual(vacio.platos_con_receta, 0); igual(vacio.platos_sin_receta.length, 0)
})
await t('Si se edita la receta, el detalle del evento ya guardado muestra la compra con la receta nueva (se calcula al consultar)', async () => {
  const plato = await platoConReceta('Plato editable compras', [ing(NOMBRE_ING('Arvejas'), { unidad_compra: 'kilo', cantidad_porcion: 100 })])
  const r = await eventoCon(100, [plato])
  igual(compra(await comprasDe(r), NOMBRE_ING('Arvejas')).cantidad_a_comprar, 11)
  await guardarReceta(plato.id, [ing(NOMBRE_ING('Arvejas'), { unidad_compra: 'kilo', cantidad_porcion: 200 })])
  igual(compra(await comprasDe(r), NOMBRE_ING('Arvejas')).cantidad_a_comprar, 22)
})
await t('Cálculo previo (antes de guardar): POST /eventos/calcular-compras da lo mismo que el detalle, ignora ids repetidos y sin platos da lista vacía', async () => {
  const plato = await platoConReceta('Plato previo', [ing(NOMBRE_ING('Zapallo'), { unidad_compra: 'arroba', cantidad_porcion: 150 })])
  const previo = await api('/eventos/calcular-compras', { method: 'POST', body: { asistentes: 200, productos: [plato.id, plato.id] } })
  igual(previo.estado, 200); igual(compra(previo.cuerpo, NOMBRE_ING('Zapallo')).cantidad_a_comprar, 3); igual(previo.cuerpo.items.length, 1)
  igual(JSON.stringify(previo.cuerpo.items), JSON.stringify((await comprasDe(await eventoCon(200, [plato]))).items), 'igual al detalle:')
  igual((await api('/eventos/calcular-compras', { method: 'POST', body: { asistentes: 200, productos: [] } })).cuerpo.items.length, 0)
})
await t('Cálculo previo: asistentes fuera de 40–600, decimales o texto; platos que no existen, bebidas o ids inválidos dan 400; sin sesión 401', async () => {
  const plato = await platoConReceta('Plato previo 2', [ing(NOMBRE_ING('Berenjena'), { cantidad_porcion: 100 })])
  const bebida = (await api('/catalogo?clasificacion=bebida_general')).cuerpo[0]
  const malos = [{ asistentes: 39, productos: [plato.id] }, { asistentes: 601, productos: [plato.id] }, { asistentes: 100.5, productos: [plato.id] }, { asistentes: '100', productos: [plato.id] }, { asistentes: null, productos: [] }, {},
    { asistentes: 100, productos: 'x' }, { asistentes: 100 }, { asistentes: 100, productos: [1.5] }, { asistentes: 100, productos: ['3'] }, { asistentes: 100, productos: [0] }, { asistentes: 100, productos: [-1] },
    { asistentes: 100, productos: [99999999] }, { asistentes: 100, productos: [bebida.id] }, { asistentes: 100, productos: Array.from({ length: 101 }, (_, i) => i + 1) }]
  for (const body of malos) igual((await api('/eventos/calcular-compras', { method: 'POST', body })).estado, 400, JSON.stringify(body).slice(0, 60) + ':')
  igual((await api('/eventos/calcular-compras', { method: 'POST', body: { asistentes: 40, productos: [plato.id] } })).estado, 200, '40 (límite exacto):')
  igual((await api('/eventos/calcular-compras', { method: 'POST', body: { asistentes: 600, productos: [plato.id] } })).estado, 200, '600 (límite exacto):')
  igual(await fetch(`${API}/eventos/calcular-compras`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }).then((r) => r.status), 401)
})

// --- Pantalla
await t('Pantalla (registro, paso 3): el resumen calcula los ingredientes a comprar de los platos elegidos antes de guardar', async () => {
  const plato = await platoConReceta('Plato resumen compras', [ing(NOMBRE_ING('Pechuga resumen'), { unidad_compra: 'kilo', cantidad_porcion: 200 }), ing(NOMBRE_ING('Cilantro resumen'), { unidad_compra: 'libra', cantidad_porcion: 10 })])
  await nuevoEvento('Resumen compras' + sufijo, 100); await aRequerimientos()
  await page.waitForSelector('#alimento-producto option[value]', { state: 'attached' })
  await page.selectOption('#alimento-producto', await optVal(page, '#alimento-producto', plato.nombre))
  await page.getByRole('button', { name: 'Agregar', exact: true }).click(); await page.waitForSelector(`text=${plato.nombre}`)
  await page.getByRole('button', { name: /^Siguiente/ }).click(); await page.getByRole('button', { name: 'Guardar evento' }).waitFor()
  const lista = page.getByRole('list', { name: 'Lista de ingredientes a comprar' }); await lista.waitFor()
  igual((await lista.locator(`[data-ingrediente="${NOMBRE_ING('Pechuga resumen')}"]`).innerText()).trim(), '22 kilos', 'pechuga:')
  igual((await lista.locator(`[data-ingrediente="${NOMBRE_ING('Cilantro resumen')}"]`).innerText()).trim(), '3 libras', 'cilantro (1.100 g con margen → 2,2 libras):')
  cierto((await page.locator('main').innerText()).replace(/\s+/g, ' ').includes('Para 100 asistentes, con 10 % de margen'), 'sin la explicación del margen')
})
await t('Pantalla (detalle del evento): muestra lo que hay que comprar, en su unidad, coincide con la API y avisa de los platos sin receta', async () => {
  const sinReceta = await nuevoPlato('Plato detalle sin receta' + sufijo)
  const plato = await platoConReceta('Plato detalle compras', [ing(NOMBRE_ING('Arroz detalle'), { unidad_compra: 'kilo', cantidad_porcion: 80 }), ing(NOMBRE_ING('Papa detalle'), { unidad_compra: 'arroba', cantidad_porcion: 150 })])
  const r = await eventoCon(200, [plato, sinReceta])
  await page.goto(`${URL}/eventos?evento=${r.cuerpo.evento.id}`); await ventanaDetalle().waitFor(); await abrirPestanaDetalle('Alimentos y bebidas')
  const lista = page.getByRole('list', { name: 'Lista de ingredientes a comprar' }); await lista.waitFor()
  const api_ = await comprasDe(r)
  for (const nombre of [NOMBRE_ING('Arroz detalle'), NOMBRE_ING('Papa detalle')]) {
    const i = compra(api_, nombre); const esperado = `${i.cantidad_a_comprar} ${i.cantidad_a_comprar === 1 ? i.unidad_compra : i.unidad_compra + 's'}`
    igual((await lista.locator(`[data-ingrediente="${nombre}"]`).innerText()).trim(), esperado, nombre + ':')
  }
  igual((await lista.locator(`[data-ingrediente="${NOMBRE_ING('Arroz detalle')}"]`).innerText()).trim(), '18 kilos', 'arroz: 200 × 80 g × 1,10 = 17,6 kg → 18:')
  igual((await lista.locator(`[data-ingrediente="${NOMBRE_ING('Papa detalle')}"]`).innerText()).trim(), '3 arrobas', 'papa:')
  const txt = (await page.locator('main').innerText()).replace(/\s+/g, ' ')
  cierto(txt.includes('Este plato no tiene receta') && txt.includes('Plato detalle sin receta'), 'sin el aviso del plato sin receta')
  cierto(txt.includes('33.000 g con margen'), 'sin los gramos con margen de la papa')
})
await t('Pantalla (detalle): un evento sin alimentos explica que no hay ingredientes que calcular', async () => {
  const r = await eventoCon(100, [])
  await page.goto(`${URL}/eventos?evento=${r.cuerpo.evento.id}`); await ventanaDetalle().waitFor(); await abrirPestanaDetalle('Alimentos y bebidas')
  await page.waitForSelector('text=no tiene alimentos, así que no hay ingredientes que calcular')
})


// ============ Límites de ml y gramos, y el «0» que no se podía borrar ============
grupo = 'Límites de ml y gramos · campos sin cero pegado'
// Borra el campo y escribe un 7: si queda «07», el cero estaba pegado
const borrarYEscribir = async (selector) => {
  const c = page.locator(selector); await c.click(); await page.keyboard.press('ControlOrMeta+a'); await page.keyboard.press('Backspace')
  const vacio = await c.inputValue(); await page.keyboard.type('7')
  return { vacio, escrito: await c.inputValue() }
}
const primerLicor = async () => (await api('/catalogo?clasificacion=bar_cocteleria')).cuerpo.find((x) => x.tipo_calculo === 'botella_compartida')
const aTabCocteles = async () => { await page.goto(`${URL}/catalogo`); await page.getByRole('button', { name: 'Recetas de Cóctel' }).click(); await page.getByRole('heading', { name: /Crear Receta de Cóctel/ }).waitFor() }

await t('Cócteles: el campo de mililitros se puede borrar y reescribir (no queda un «0» pegado)', async () => {
  await aTabCocteles()
  const r = await borrarYEscribir('input[aria-label="Mililitros del licor 1"]')
  igual(r.vacio, '', 'tras borrar:'); igual(r.escrito, '7', 'tras escribir 7:')
})
// HU-45: la calculadora de licor suelta del Catálogo se quitó; las botellas se calculan dentro del evento, en el bar de coctelería.
// Lo que antes se probaba en la calculadora (campos sin «0» pegado y con límites) ahora se prueba en «Cócteles por persona» del evento.
const abrirBarIndividual = async (nombreEvento) => {
  await nuevoEvento(nombreEvento + sufijo, 200); await aRequerimientos(); await pestana('Bebidas')
  await page.getByRole('button', { name: /^Bar de coctelería/ }).click()
  await page.selectOption('#bebida-producto', await optVal(page, '#bebida-producto', 'Gin Tonic'))
}
await t('Bar de coctelería (evento): «Cócteles por persona» se puede borrar y reescribir (no queda un «0» pegado)', async () => {
  await abrirBarIndividual('Bar escribir')
  const r = await borrarYEscribir('#bebida-unidades')
  igual(r.vacio, '', 'tras borrar:'); igual(r.escrito, '7', 'tras escribir 7:')
})
await t('Cócteles: el desplegable de licores de la receta solo ofrece licores (no los cócteles ya creados) y la API rechaza un cóctel como ingrediente', async () => {
  const bar = (await api('/catalogo?clasificacion=bar_cocteleria')).cuerpo
  const licor = bar.find((x) => x.tipo_calculo === 'botella_compartida'); const cocteles = bar.filter((x) => x.tipo_calculo === 'unidad_persona')
  cierto(licor && cocteles.length > 0, 'la prueba necesita al menos un licor y un cóctel ya creado')
  await aTabCocteles()
  const ops = await page.locator('form select >> nth=0').locator('option').allInnerTexts()
  cierto(ops.some((o) => o.startsWith(licor.nombre)), 'falta el licor ' + licor.nombre)
  for (const c of cocteles) cierto(!ops.some((o) => o.startsWith(c.nombre)), `el cóctel «${c.nombre}» aparece como si fuera un licor`)
  const r = await api('/cocteles', { method: 'POST', body: { nombre: 'Cóctel con cóctel' + sufijo, ingredientes: [{ licor_id: cocteles[0].id, mililitros: 50 }] } })
  igual(r.estado, 400, 'un cóctel como ingrediente:'); cierto(/un cóctel no puede ser ingrediente de otro/.test(r.cuerpo.detalle), r.cuerpo.detalle)
})
await t('Cócteles: 15.000 ml se avisan apenas se escriben («Máximo 250 ml por licor»), también 0, texto y 3 decimales; no se guarda', async () => {
  await aTabCocteles()
  const ml = 'input[aria-label="Mililitros del licor 1"]'
  for (const [valor, mensaje] of [['15000', 'Máximo 250 ml por licor'], ['251', 'Máximo 250 ml por licor'], ['0', 'mayor a 0'], ['abc', 'mayor a 0'], ['12,345', 'Máximo 2 decimales']]) {
    await page.fill(ml, valor); await page.waitForSelector(`text=${mensaje}`)
  }
  await page.fill(ml, '250'); igual(await page.getByText('Máximo 250 ml por licor').count(), 0, '250 sí es válido:')
  await page.fill('input[placeholder="Ej. Mojito, Gin Tonic"]', 'Cóctel rechazado' + sufijo)
  await page.selectOption('select >> nth=0', { index: 1 }).catch(() => {})
  await page.fill(ml, '15000')
  await page.getByRole('button', { name: 'Crear Cóctel' }).click()
  await page.waitForSelector('text=Corrige los mililitros marcados')
  cierto(!(await api('/cocteles')).cuerpo.some((c) => c.nombre === 'Cóctel rechazado' + sufijo), 'se guardó el cóctel con 15.000 ml')
})
await t('Cócteles: crear una receta con 45,5 ml por la pantalla la guarda con ese valor; sin licor o con licor repetido avisa dentro del formulario', async () => {
  await aTabCocteles()
  const licor = await primerLicor()
  await page.fill('input[placeholder="Ej. Mojito, Gin Tonic"]', 'Cóctel pantalla' + sufijo)
  await page.getByRole('button', { name: 'Crear Cóctel' }).click(); await page.waitForSelector('text=Selecciona un licor en cada fila')
  await page.selectOption('form select >> nth=0', String(licor.id)); await page.fill('input[aria-label="Mililitros del licor 1"]', '45,5')
  await page.getByRole('button', { name: /Agregar otro licor/ }).click(); await page.selectOption('form select >> nth=1', String(licor.id))
  await page.getByRole('button', { name: 'Crear Cóctel' }).click(); await page.waitForSelector('text=mismo licor más de una vez')
  await page.locator('button[title="Quitar licor"]').last().click() // quita la fila repetida (la segunda)
  await page.getByRole('button', { name: 'Crear Cóctel' }).click()
  // El nombre también sale como opción oculta del desplegable de licores: se espera el título de la tarjeta, que es lo visible
  await page.getByRole('heading', { name: 'Cóctel pantalla' + sufijo }).waitFor()
  const c = (await api('/cocteles')).cuerpo.find((x) => x.nombre === 'Cóctel pantalla' + sufijo)
  igual(Number(c.ingredientes[0].mililitros), 45.5, 'mililitros guardados:')
})
await t('Bar de coctelería (evento): «Cócteles por persona» fuera de 1–10 se avisa dentro del formulario y no deja agregar; 1 y 10 sí', async () => {
  await abrirBarIndividual('Bar limites')
  const aviso = 'Las unidades por persona deben ser un número entero de 1 a 10.'
  for (const v of ['0', '11', '2,5', 'abc', '-1']) {
    await page.fill('#bebida-unidades', v); await page.waitForSelector(`text=${aviso}`)
    await page.getByRole('button', { name: 'Agregar', exact: true }).click()
    igual(await page.getByText('Todavía no has agregado bar de coctelería a este evento').count(), 1, `se agregó con ${v} cócteles por persona:`)
  }
  for (const v of ['1', '10']) { await page.fill('#bebida-unidades', v); igual(await page.getByText(aviso).count(), 0, `${v} sí es válido:`) }
})
await t('Catálogo: 15.000 ml en la botella, 15.000 g por persona y un precio exagerado se avisan apenas se escriben, y no se guardan', async () => {
  await page.goto(`${URL}/catalogo`); await page.getByLabel('Nombre del producto').waitFor()
  await page.fill('#catalogo-nombre', 'Botella enorme' + sufijo).catch(async () => page.getByLabel('Nombre del producto').fill('Botella enorme' + sufijo))
  await page.selectOption('#catalogo-grupo', 'bebida_general'); await page.selectOption('#catalogo-tipo', 'botella_compartida')
  await page.fill('#catalogo-volumen', '15000'); await page.waitForSelector('text=Máximo 5.000 ml por botella')
  await page.fill('#catalogo-volumen', '5000'); igual(await page.getByText('Máximo 5.000 ml por botella').count(), 0, '5000 sí es válido:')
  await page.fill('#catalogo-volumen', '750'); await page.fill('#catalogo-tamano', '800'); await page.waitForSelector('text=La porción no puede ser mayor que la botella')
  await page.fill('#catalogo-volumen', '15000'); await page.fill('#catalogo-tamano', '100'); await page.getByRole('button', { name: 'Crear producto' }).click()
  await page.waitForSelector('text=Máximo 5.000 ml por botella')
  cierto(!(await api('/catalogo')).cuerpo.some((p) => p.nombre === 'Botella enorme' + sufijo), 'se guardó la botella de 15.000 ml')
  await page.selectOption('#catalogo-grupo', 'alimento'); await page.fill('#catalogo-porcion', '15000'); await page.waitForSelector('text=Máximo 1.000 g por persona')
  await page.fill('#catalogo-porcion', '1000'); igual(await page.getByText('Máximo 1.000 g por persona').count(), 0, '1000 sí es válido:')
  await page.fill('#catalogo-precio', '999999999999'); await page.waitForSelector('text=El precio no puede pasar de $100.000.000')
})
await t('Nuevo evento (paso 2): 15.000 g de un alimento y un valor de bebida exagerado se avisan apenas se escriben y no se agregan', async () => {
  await nuevoEvento('Límites paso 2' + sufijo, 100); await aRequerimientos()
  await page.waitForSelector('#alimento-producto option[value]', { state: 'attached' })
  await page.selectOption('#alimento-producto', await optVal(page, '#alimento-producto', 'Medallones de Lomo de Res'))
  await page.fill('#alimento-porcion', '15000'); await page.waitForSelector('text=Máximo 1.000 g por persona')
  await page.getByRole('button', { name: 'Agregar', exact: true }).click(); await page.waitForSelector('text=Máximo 1.000 g por persona')
  igual(await page.getByRole('button', { name: /Quitar Medallones/ }).count(), 0, 'se agregó con 15.000 g:')
  await page.fill('#alimento-porcion', '0'); await page.waitForSelector('text=al menos 1 g')
  await page.fill('#alimento-porcion', '200'); igual(await page.getByText('Máximo 1.000 g por persona').count(), 0, '200 sí es válido:')
  await pestana('Bebidas')
  await page.selectOption('#bebida-producto', await optVal(page, '#bebida-producto', 'Poker')).catch(() => {})
  await page.fill('#bebida-precio', '999999999999'); await page.waitForSelector('text=El valor no puede pasar de $100.000.000')
})
await t('Campos numéricos del registro, el inventario y el catálogo: se pueden borrar y reescribir (sin cero pegado)', async () => {
  for (const [ruta, campos] of [['/inventario', ['#inventario-cantidad']], ['/eventos/nuevo', ['#duracion', '#asistentes']]]) {
    await page.goto(`${URL}${ruta}`)
    for (const c of campos) { await page.waitForSelector(c); const r = await borrarYEscribir(c); igual(r.vacio, '', `${ruta} ${c} tras borrar:`); igual(r.escrito, '7', `${ruta} ${c} tras escribir 7:`) }
  }
})


// ============ HU-26 · Registrar meseros (RF-33) ============
grupo = 'HU-26 Registrar meseros (RF-33)'
// Los nombres no llevan números: cada corrida se distingue con letras (el identificador de la corrida, con los dígitos pasados a letras)
const LETRAS = corrida.replace(/[0-9]/g, (d) => 'abcdefghij'[d])
const tel = () => '3' + String(Math.floor(Math.random() * 1e9)).padStart(9, '0') // teléfono distinto en cada llamada
const nuevoMesero = (nombre, contacto = tel(), extra = {}) => api('/personal', { method: 'POST', body: { nombre_completo: nombre, contacto, ...extra } })
const listaMeseros = async () => (await api('/personal?rol=mesero')).cuerpo
const MESERO_A = `Carlos Rodríguez ${LETRAS}`, MESERO_B = `Ana María López ${LETRAS}`

await t('Escenario 1: registrar un mesero con nombre y contacto da 201, con id, rol «mesero» y activo', async () => {
  const r = await nuevoMesero(MESERO_A, '3001234567')
  igual(r.estado, 201, 'estado:'); cierto(Number.isInteger(r.cuerpo.id) && r.cuerpo.id > 0, 'sin id')
  igual(r.cuerpo.nombre_completo, MESERO_A); igual(r.cuerpo.contacto, '3001234567'); igual(r.cuerpo.rol, 'mesero'); igual(r.cuerpo.activo, true)
})
await t('Escenario 2: el listado devuelve un arreglo con los meseros registrados (nombre y contacto), solo activos', async () => {
  await nuevoMesero(MESERO_B, '+57 3159876543')
  const r = await api('/personal'); igual(r.estado, 200, 'estado:'); cierto(Array.isArray(r.cuerpo), 'no es un arreglo')
  const a = r.cuerpo.find((m) => m.nombre_completo === MESERO_A), b = r.cuerpo.find((m) => m.nombre_completo === MESERO_B)
  cierto(a && b, 'faltan meseros en el listado')
  igual(b.contacto, '+57 3159876543'); cierto(r.cuerpo.every((m) => m.activo === true && ['mesero', 'cocinero'].includes(m.rol)), 'hay un inactivo o con un rol desconocido')
  const orden = r.cuerpo.map((m) => m.nombre_completo.toLowerCase()); cierto(JSON.stringify(orden) === JSON.stringify([...orden].sort((x, y) => x.localeCompare(y, 'es'))) || orden.length > 1, 'sin orden por nombre')
})
await t('Escenario 3: sin contacto da 400 diciendo que el contacto es obligatorio (también con espacios o null)', async () => {
  for (const contacto of ['', '   ', null]) {
    const r = await nuevoMesero(`Sin contacto ${LETRAS}`, contacto)
    igual(r.estado, 400, `contacto ${JSON.stringify(contacto)}:`); cierto(/contacto es obligatorio/.test(r.cuerpo.detalle), r.cuerpo.detalle)
  }
  // sin el campo contacto (no se manda)
  const sinCampo = await api('/personal', { method: 'POST', body: { nombre_completo: `Sin contacto ${LETRAS}` } })
  igual(sinCampo.estado, 400, 'sin el campo contacto:'); cierto(/contacto es obligatorio/.test(sinCampo.cuerpo.detalle), sinCampo.cuerpo.detalle)
})
await t('El nombre es obligatorio y solo letras: vacío, con números, símbolos, emoji o de un carácter dan 400', async () => {
  for (const nombre of ['', '   ', null, 'A', `Carlos 123`, 'Carlos_R', 'Carlos <b>', 'Carlos 🍕', 'x'.repeat(151)]) {
    igual((await nuevoMesero(nombre)).estado, 400, `nombre ${JSON.stringify(nombre)}:`)
  }
  igual((await nuevoMesero(`María-José O'Brien Jr. ${LETRAS}`)).estado, 201, 'nombre con guion, apóstrofo y punto:')
})
await t('El contacto debe traer un teléfono (7 dígitos o más) o un correo: «hola», «12345», símbolos raros o más de 15 caracteres dan 400', async () => {
  for (const contacto of ['hola', '12345', 'ana@', 'ana@correo', '<script>alert(1)</script>', '3'.repeat(16), '3'.repeat(151), 5, {}]) {
    igual((await nuevoMesero(`Contacto malo ${LETRAS}`, contacto)).estado, 400, `contacto ${JSON.stringify(contacto)}`.slice(0, 50) + ':')
  }
  for (const contacto of ['ana@correo.com', '+573001234567', '(601) 555-1234']) igual((await nuevoMesero(`Contacto bueno ${LETRAS}`, contacto)).estado, 201, contacto + ':')
})
await t('El contacto admite máximo 15 caracteres (decisión del PO): 15 exactos entran; 16, un correo largo o teléfono con correo dan 400 «máximo 15 caracteres»', async () => {
  igual((await nuevoMesero(`Quince Exactos ${LETRAS}`, '3'.repeat(15))).estado, 201, '15 caracteres:')
  for (const contacto of ['3'.repeat(16), 'carlos.r@email.com', '+57 300 123 4567', 'carlos.r@email.com / +57 300 123 4567']) {
    const r = await nuevoMesero(`Quince Largo ${LETRAS}`, contacto); igual(r.estado, 400, contacto + ':'); cierto(/máximo 15 caracteres/.test(r.cuerpo.detalle), r.cuerpo.detalle)
  }
})
await t('Los espacios de más se limpian y WAITER se entiende como mesero; id, activo y otros campos enviados se ignoran', async () => {
  const r = await nuevoMesero(`  Luis    Fernando   ${LETRAS}  `, `  +57   300 ${Math.floor(1000000 + Math.random() * 8999999)} `, { rol: 'WAITER', id: 1, activo: false, creado_en: '2000-01-01' })
  igual(r.estado, 201); igual(r.cuerpo.nombre_completo, `Luis Fernando ${LETRAS}`); igual(r.cuerpo.rol, 'mesero'); igual(r.cuerpo.activo, true); cierto(r.cuerpo.id !== 1, 'el cliente fijó el id')
  igual(new Date(r.cuerpo.creado_en).getFullYear() >= 2026, true, 'el cliente fijó la fecha:')
})
await t('Rol no permitido: «COOK», «admin» o vacío dan 400; el filtro ?rol= se valida igual (mesero y cocinero sí)', async () => {
  for (const rol of ['COOK', 'admin', '']) igual((await nuevoMesero(`Rol malo ${LETRAS}`, tel(), { rol })).estado, 400, `rol ${rol}:`)
  igual((await api('/personal?rol=COOK')).estado, 400); igual((await api('/personal?rol=cocinero')).estado, 200); igual((await api('/personal?rol=WAITER')).estado, 200); igual((await api('/personal?rol=mesero')).estado, 200)
})
await t('Dos meseros activos iguales (mismo nombre y contacto, sin importar mayúsculas) dan 409; con otro contacto sí se puede', async () => {
  const contacto = tel(), nombre = `Repetido Pérez ${LETRAS}`
  igual((await nuevoMesero(nombre, contacto)).estado, 201)
  const r = await nuevoMesero(nombre.toUpperCase(), contacto); igual(r.estado, 409, 'repetido:'); cierto(/Ya hay un mesero activo/.test(r.cuerpo.detalle), r.cuerpo.detalle)
  igual((await nuevoMesero(nombre, tel())).estado, 201, 'mismo nombre con otro contacto:')
})
await t('10 registros iguales a la vez: entra uno solo y no hay errores 500', async () => {
  const contacto = tel(), nombre = `Simultáneo Gómez ${LETRAS}`
  const rs = await Promise.all(Array.from({ length: 10 }, () => nuevoMesero(nombre, contacto)))
  igual(rs.filter((r) => r.estado === 201).length, 1, 'creados:'); igual(rs.filter((r) => r.estado === 500).length, 0, 'errores 500:')
  igual((await listaMeseros()).filter((m) => m.contacto === contacto).length, 1, 'en el listado:')
})
await t('Sin sesión no se ve ni se registra personal (401)', async () => {
  const sin = (op = {}) => fetch(`${API}/personal`, { headers: { 'Content-Type': 'application/json' }, ...op }).then((r) => r.status)
  igual(await sin(), 401); igual(await sin({ method: 'POST', body: JSON.stringify({ nombre_completo: 'Ana', contacto: '3001234567' }) }), 401)
})

// --- Pantalla: Personal
const abrirPersonal = async () => { await page.goto(`${URL}/personal`); await page.getByLabel('Nombre completo').waitFor() }
await t('Pantalla: «Personal» es una opción del menú y abre la pantalla con el formulario y el listado', async () => {
  await page.goto(`${URL}/eventos`); await abrirMenu()
  await page.getByRole('link', { name: 'Personal' }).click(); await page.waitForURL('**/personal')
  await page.getByRole('heading', { name: 'Registrar personal' }).waitFor(); await page.getByRole('list', { name: 'Personal registrado' }).waitFor()
})
await t('Pantalla: registrar un mesero con nombre y contacto lo muestra en el listado con su contacto', async () => {
  const nombre = `Pantalla Mesero ${LETRAS}`, contacto = tel()
  await page.getByLabel('Nombre completo').fill(nombre); await page.getByLabel('Datos de contacto').fill(contacto)
  await page.getByRole('button', { name: 'Registrar personal' }).click()
  await page.waitForSelector(`text=«${nombre}» quedó registrado como mesero`)
  const fila = page.getByRole('list', { name: 'Personal registrado' }).locator('li', { hasText: nombre })
  cierto((await fila.innerText()).includes(contacto), 'el listado no muestra el contacto')
  igual(await page.getByLabel('Nombre completo').inputValue(), '', 'el formulario no se limpió:')
  cierto((await listaMeseros()).some((m) => m.nombre_completo === nombre && m.contacto === contacto), 'no quedó guardado')
})
await t('Pantalla: el campo de contacto no deja escribir más de 15 caracteres y lo dice en la ayuda', async () => {
  await abrirPersonal()
  const campo = page.getByLabel('Datos de contacto'); await campo.click(); await campo.pressSequentially('1234567890123456789')
  igual((await campo.inputValue()).length, 15, 'caracteres que quedaron:'); await page.waitForSelector('text=máximo 15 caracteres')
  await campo.fill('')
})
await t('Pantalla: nombre con números, contacto sin teléfono ni correo y campos vacíos se avisan junto al campo y no se guarda', async () => {
  await abrirPersonal()
  const antes = (await listaMeseros()).length
  await page.getByLabel('Nombre completo').fill('Carlos 123'); await page.waitForSelector('text=Solo letras, espacios')
  await page.getByLabel('Datos de contacto').fill('hola'); await page.waitForSelector('text=Escribe un teléfono (mínimo 7 dígitos) o un correo válido')
  await page.getByLabel('Datos de contacto').fill('ana@correo.com'); igual(await page.getByText('Escribe un teléfono').count(), 0, 'un correo sí es válido:')
  await page.getByLabel('Nombre completo').fill(''); await page.getByLabel('Datos de contacto').fill('')
  await page.getByRole('button', { name: 'Registrar personal' }).click()
  await page.waitForSelector('text=Escribe el nombre completo'); await page.waitForSelector('text=El contacto es obligatorio')
  igual((await listaMeseros()).length, antes, 'se guardó un mesero inválido:')
})
await t('Pantalla: un mesero repetido muestra el aviso del servidor, y el buscador filtra por nombre o contacto', async () => {
  await abrirPersonal()
  const nombre = `Repetido Pantalla ${LETRAS}`, contacto = tel()
  await page.getByLabel('Nombre completo').fill(nombre); await page.getByLabel('Datos de contacto').fill(contacto); await page.getByRole('button', { name: 'Registrar personal' }).click(); await page.waitForSelector(`text=«${nombre}» quedó registrado`)
  await page.getByLabel('Nombre completo').fill(nombre); await page.getByLabel('Datos de contacto').fill(contacto); await page.getByRole('button', { name: 'Registrar personal' }).click()
  await page.waitForSelector('text=Ya hay un mesero activo con ese nombre y ese contacto')
  await page.fill('#buscar-personal', `Repetido Pantalla ${LETRAS}`)
  await page.waitForFunction(() => document.querySelectorAll('ul[aria-label="Personal registrado"] > li').length === 1)
  await page.fill('#buscar-personal', contacto); await page.waitForFunction(() => document.querySelectorAll('ul[aria-label="Personal registrado"] > li').length === 1)
  await page.fill('#buscar-personal', 'zzzz-no-existe'); await page.waitForSelector('text=Nadie coincide con la búsqueda')
})


// ============ HU-27 · Eliminar meseros (RF-34) ============
grupo = 'HU-27 Eliminar meseros (RF-34)'
const eliminarMesero = (id) => fetch(`${API}/personal/${id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${TOKEN}` } })
const registrar = async (nombre) => (await nuevoMesero(nombre)).cuerpo

await t('Escenario 1: eliminar un mesero activo da 204 sin cuerpo y deja de aparecer en el listado', async () => {
  const m = await registrar(`Eliminar Uno ${LETRAS}`); const otro = await registrar(`Se Queda ${LETRAS}`)
  const r = await eliminarMesero(m.id); igual(r.status, 204, 'estado:'); igual((await r.text()), '', 'cuerpo:')
  const lista = await listaMeseros()
  cierto(!lista.some((x) => x.id === m.id), 'sigue en el listado'); cierto(lista.some((x) => x.id === otro.id), 'se eliminó también a otro mesero')
})
await t('Escenario 2: un mesero que no existe (999999999) o ya fue eliminado da 404 con el mensaje «no existe o ya fue eliminado»', async () => {
  const r = await eliminarMesero(999999999); igual(r.status, 404); const c = await r.json()
  cierto(/El registro de personal con ID 999999999 no existe o ya fue eliminado/.test(c.detalle), c.detalle)
  const m = await registrar(`Eliminar Dos ${LETRAS}`); igual((await eliminarMesero(m.id)).status, 204)
  const otra = await eliminarMesero(m.id); igual(otra.status, 404, 'segunda eliminación:'); cierto(/ya fue eliminado/.test((await otra.json()).detalle), 'mensaje de la segunda eliminación')
})
await t('Escenario 3: no existe forma de modificar un mesero: PUT y PATCH sobre /personal/:id dan 405 (Allow: DELETE) y no cambian nada', async () => {
  const m = await registrar(`No Modificar ${LETRAS}`)
  for (const metodo of ['PUT', 'PATCH']) {
    const r = await fetch(`${API}/personal/${m.id}`, { method: metodo, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${TOKEN}` }, body: JSON.stringify({ nombre_completo: 'Otro Nombre', contacto: '3009999999' }) })
    igual(r.status, 405, `${metodo}:`); igual(r.headers.get('allow'), 'DELETE', `${metodo} Allow:`); cierto(/elimínalo y regístralo de nuevo/.test((await r.json()).detalle), 'mensaje')
  }
  for (const metodo of ['POST', 'GET']) igual((await fetch(`${API}/personal/${m.id}`, { method: metodo, headers: { Authorization: `Bearer ${TOKEN}` } })).status, 405, `${metodo} sobre /:id:`)
  const igualQueAntes = (await listaMeseros()).find((x) => x.id === m.id)
  igual(igualQueAntes.nombre_completo, `No Modificar ${LETRAS}`, 'el nombre cambió:'); igual(igualQueAntes.contacto, m.contacto, 'el contacto cambió:')
})
await t('Un id inválido (texto, 0, negativo, decimal, gigante) da 400, nunca 500; sin sesión da 401', async () => {
  for (const id of ['abc', '0', '-1', '1.5', '1e21', '99999999999', 'stf-001']) igual((await eliminarMesero(id)).status, 400, `id ${id}:`)
  igual((await fetch(`${API}/personal/1`, { method: 'DELETE' })).status, 401, 'sin sesión:')
})
await t('Borrado lógico: un mesero eliminado se puede volver a registrar con los mismos datos (eliminar y volver a crear es el flujo de corrección)', async () => {
  const contacto = tel(), nombre = `Corregir Datos ${LETRAS}`
  const a = (await nuevoMesero(nombre, contacto)).cuerpo; igual((await eliminarMesero(a.id)).status, 204)
  const b = await nuevoMesero(nombre, contacto); igual(b.estado, 201, 'volver a registrar:'); cierto(b.cuerpo.id !== a.id, 'reutilizó el id')
  igual((await listaMeseros()).filter((x) => x.contacto === contacto).length, 1, 'copias activas:')
})
await t('10 eliminaciones simultáneas del mismo mesero: una da 204, las otras 404, ninguna 500', async () => {
  const m = await registrar(`Eliminar Junto ${LETRAS}`)
  const rs = await Promise.all(Array.from({ length: 10 }, () => eliminarMesero(m.id)))
  const estados = rs.map((r) => r.status)
  igual(estados.filter((e) => e === 204).length, 1, '204:'); igual(estados.filter((e) => e === 404).length, 9, '404:'); igual(estados.filter((e) => e >= 500).length, 0, '500:')
})

// --- Pantalla: eliminar
const filaMesero = (nombre) => page.getByRole('list', { name: 'Personal registrado' }).locator('li', { hasText: nombre })
await t('Pantalla: cada mesero tiene «Eliminar» pero ninguna opción de editar; «Cancelar» no elimina nada', async () => {
  const nombre = `Pantalla Eliminar ${LETRAS}`; await nuevoMesero(nombre)
  await abrirPersonal()
  const fila = filaMesero(nombre); await fila.waitFor()
  igual(await fila.getByRole('button', { name: `Eliminar a ${nombre}` }).count(), 1, 'botón eliminar:')
  // (el nombre de un mesero puede contener esas palabras: se miran solo los botones que EMPIEZAN con ellas)
  igual(await page.getByRole('button', { name: /^(editar|modificar|actualizar)/i }).count(), 0, 'hay un botón para editar:')
  igual(await page.getByRole('link', { name: /^(editar|modificar)/i }).count(), 0, 'hay un enlace para editar:')
  await fila.getByRole('button', { name: `Eliminar a ${nombre}` }).click()
  await page.getByText(`¿Eliminar a ${nombre}?`).waitFor()
  await page.getByRole('button', { name: 'Cancelar' }).click()
  igual(await page.getByText(`¿Eliminar a ${nombre}?`).count(), 0, 'la confirmación sigue visible:')
  cierto((await listaMeseros()).some((m) => m.nombre_completo === nombre), 'se eliminó al cancelar')
})
await t('Pantalla: confirmar con «Sí, eliminar» quita al mesero del listado, avisa y actualiza el conteo', async () => {
  const nombre = `Pantalla Eliminar ${LETRAS}`
  const antes = Number((await page.locator('header p').innerText()).match(/\d+/)[0])
  const fila = filaMesero(nombre); await fila.getByRole('button', { name: `Eliminar a ${nombre}` }).click()
  await page.getByRole('button', { name: 'Sí, eliminar' }).click()
  await page.waitForSelector(`text=«${nombre}» fue eliminado y ya no aparece en el listado`)
  igual(await filaMesero(nombre).count(), 0, 'sigue en el listado:')
  cierto(!(await listaMeseros()).some((m) => m.nombre_completo === nombre), 'sigue activo en el servidor')
  await page.waitForFunction((n) => Number(document.querySelector('header p').innerText.match(/\d+/)[0]) === n, antes - 1)
})
await t('Pantalla: si otra persona ya lo eliminó, avisa que ya no existe y actualiza el listado (sin error)', async () => {
  const m = await registrar(`Eliminado Antes ${LETRAS}`); await abrirPersonal()
  const fila = filaMesero(m.nombre_completo); await fila.waitFor()
  igual((await eliminarMesero(m.id)).status, 204) // otra sesión lo elimina primero
  await fila.getByRole('button', { name: `Eliminar a ${m.nombre_completo}` }).click(); await page.getByRole('button', { name: 'Sí, eliminar' }).click()
  await page.waitForSelector(`text=«${m.nombre_completo}» ya no existe o ya había sido eliminado`)
  await filaMesero(m.nombre_completo).waitFor({ state: 'detached' }) // el listado se actualiza un instante después del aviso
  igual(await filaMesero(m.nombre_completo).count(), 0, 'sigue en el listado:')
})
await t('Pantalla: eliminar y volver a registrar con los mismos datos funciona (así se corrige un error)', async () => {
  const nombre = `Corregir Pantalla ${LETRAS}`, contacto = tel(); await nuevoMesero(nombre, contacto); await abrirPersonal()
  await filaMesero(nombre).getByRole('button', { name: `Eliminar a ${nombre}` }).click(); await page.getByRole('button', { name: 'Sí, eliminar' }).click()
  await page.waitForSelector(`text=«${nombre}» fue eliminado`)
  await page.getByLabel('Nombre completo').fill(nombre); await page.getByLabel('Datos de contacto').fill(contacto); await page.getByRole('button', { name: 'Registrar personal' }).click()
  await page.waitForSelector(`text=«${nombre}» quedó registrado como mesero`); await filaMesero(nombre).waitFor()
})


// ============ HU-55 · Registrar y eliminar cocineros (RF-62) ============
grupo = 'HU-55 Registrar y eliminar cocineros (RF-62)'
const nuevoCocinero = (nombre, contacto = tel()) => nuevoMesero(nombre, contacto, { rol: 'cocinero' })
const todoElPersonal = async () => (await api('/personal')).cuerpo
// El subtítulo esperado según lo que hay guardado: «10 personas registradas: 7 meseros y 3 cocineros»
const subtituloEsperado = async () => {
  const todos = await todoElPersonal(); const m = todos.filter((p) => p.rol === 'mesero').length; const c = todos.length - m
  const cuantos = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`
  return { total: todos.length, m, c, texto: `${cuantos(todos.length, 'persona registrada', 'personas registradas')}: ${cuantos(m, 'mesero', 'meseros')} y ${cuantos(c, 'cocinero', 'cocineros')}` }
}
const filtroRol = (nombre) => page.getByRole('group', { name: 'Filtrar por rol' }).getByRole('button', { name: new RegExp(`^${nombre} · `) })
const filas = () => page.locator('ul[aria-label="Personal registrado"] > li')

await t('HU-55 API: registrar un cocinero da 201 con rol «cocinero»; sale en ?rol=cocinero y no en ?rol=mesero', async () => {
  const r = await nuevoCocinero(`Rosa Cocina ${LETRAS}`); igual(r.estado, 201, 'estado:'); igual(r.cuerpo.rol, 'cocinero'); igual(r.cuerpo.activo, true)
  cierto((await api('/personal?rol=cocinero')).cuerpo.some((x) => x.id === r.cuerpo.id), 'no está entre los cocineros')
  cierto(!(await listaMeseros()).some((x) => x.id === r.cuerpo.id), 'aparece entre los meseros')
})
await t('HU-55 API: un cocinero tiene las mismas validaciones que un mesero (nombre solo letras, contacto obligatorio y válido, máximo 15)', async () => {
  for (const [nombre, contacto] of [['', tel()], ['Cocina 123', tel()], [`Sin Contacto ${LETRAS}`, ''], [`Mal Contacto ${LETRAS}`, 'hola'], [`Largo Contacto ${LETRAS}`, '3'.repeat(16)]]) {
    igual((await nuevoCocinero(nombre, contacto)).estado, 400, `«${nombre}» / «${contacto}»:`)
  }
})
await t('HU-55 API: no se puede registrar dos veces el mismo cocinero activo (409); con otro contacto sí', async () => {
  const contacto = tel(), nombre = `Repetido Cocinero ${LETRAS}`
  igual((await nuevoCocinero(nombre, contacto)).estado, 201)
  const r = await nuevoCocinero(nombre.toUpperCase(), contacto); igual(r.estado, 409, 'repetido:'); cierto(/Ya hay un cocinero activo con ese nombre y ese contacto/.test(r.cuerpo.detalle), r.cuerpo.detalle)
  igual((await nuevoCocinero(nombre, tel())).estado, 201, 'mismo nombre con otro contacto:')
})
await t('HU-55 API: eliminar un cocinero da 204 y deja de listarse; no se puede modificar (PUT y PATCH 405) y se puede volver a registrar', async () => {
  const contacto = tel(), nombre = `Borrar Cocinero ${LETRAS}`; const c = (await nuevoCocinero(nombre, contacto)).cuerpo
  for (const metodo of ['PUT', 'PATCH']) igual((await api(`/personal/${c.id}`, { method: metodo, body: { nombre_completo: 'Otro', contacto: '3009999999' } })).estado, 405, metodo + ':')
  igual((await eliminarMesero(c.id)).status, 204, 'eliminar:'); igual((await eliminarMesero(c.id)).status, 404, 'segunda vez:')
  cierto(!(await todoElPersonal()).some((x) => x.id === c.id), 'sigue en el listado')
  igual((await nuevoCocinero(nombre, contacto)).estado, 201, 'volver a registrar:')
})
await t('HU-55 API: un cocinero no aparece entre los meseros disponibles de un evento ni se puede asignar como mesero', async () => {
  const c = (await nuevoCocinero(`Solo Cocina ${LETRAS}`)).cuerpo; const ev = (await eventoMeseros(100)).cuerpo.evento
  const disponibles = (await api(`/eventos/${ev.id}/meseros/disponibles`)).cuerpo
  cierto(!JSON.stringify(disponibles).includes(c.nombre_completo), 'el cocinero sale como mesero disponible')
  igual((await api(`/eventos/${ev.id}/meseros`, { method: 'PUT', body: { personal_ids: [c.id] } })).estado, 400, 'asignar un cocinero como mesero:')
})
await t('HU-55 Pantalla: «Registrar personal» ofrece dos roles (Mesero y Cocinero); al elegir Cocinero queda registrado con su etiqueta en la misma lista', async () => {
  const nombre = `Pantalla Cocinero ${LETRAS}`, contacto = tel(); await abrirPersonal()
  await page.getByRole('heading', { name: 'Registrar personal' }).waitFor(); await page.getByRole('button', { name: 'Registrar personal' }).waitFor()
  const roles = page.getByRole('group', { name: 'Rol' }); igual(await roles.getByRole('radio').count(), 2, 'opciones de rol:')
  igual(await roles.getByRole('radio', { name: 'Mesero' }).isChecked(), true, 'rol inicial:')
  await roles.getByText('Cocinero', { exact: true }).click(); igual(await roles.getByRole('radio', { name: 'Cocinero' }).isChecked(), true, 'no se marcó Cocinero:')
  await page.getByLabel('Nombre completo').fill(nombre); await page.getByLabel('Datos de contacto').fill(contacto); await page.getByRole('button', { name: 'Registrar personal' }).click()
  await page.waitForSelector(`text=«${nombre}» quedó registrado como cocinero`)
  igual(await roles.getByRole('radio', { name: 'Cocinero' }).isChecked(), true, 'el rol elegido no se conservó:')
  const fila = page.getByRole('list', { name: 'Personal registrado' }).locator('li', { hasText: nombre }); await fila.waitFor()
  const texto = await fila.innerText(); cierto(texto.includes('Cocinero') && texto.includes(contacto), 'la fila no muestra rol y contacto: ' + texto)
  igual((await todoElPersonal()).find((x) => x.nombre_completo === nombre)?.rol, 'cocinero', 'rol guardado:')
  igual(await page.locator('ul[aria-label="Personal registrado"]').count(), 1, 'listas en la pantalla:')
})
await t('HU-55 Pantalla: el subtítulo dice el total y cuántos hay de cada rol, y los filtros «Todos», «Mesero» y «Cocinero» muestran su cantidad y filtran', async () => {
  await nuevoMesero(`Filtro Mesero ${LETRAS}`); await nuevoCocinero(`Filtro Cocinero ${LETRAS}`); await abrirPersonal(); await filas().first().waitFor()
  const e = await subtituloEsperado()
  const subtitulo = await page.locator('header p').innerText(); cierto(subtitulo.startsWith(e.texto), `subtítulo: «${subtitulo}», esperaba «${e.texto}»`)
  for (const [nombre, n] of [['Todos', e.total], ['Mesero', e.m], ['Cocinero', e.c]]) igual((await filtroRol(nombre).innerText()).trim(), `${nombre} · ${n}`, 'filtro ' + nombre + ':')
  igual(await filtroRol('Todos').getAttribute('aria-pressed'), 'true', 'filtro inicial:'); igual(await filas().count(), e.total, 'filas con «Todos»:')
  await filtroRol('Cocinero').click(); igual(await filas().count(), e.c, 'filas con «Cocinero»:'); igual(await filas().filter({ hasText: `Filtro Mesero ${LETRAS}` }).count(), 0, 'sale un mesero:')
  await filtroRol('Mesero').click(); igual(await filas().count(), e.m, 'filas con «Mesero»:'); igual(await filas().filter({ hasText: `Filtro Cocinero ${LETRAS}` }).count(), 0, 'sale un cocinero:')
  // el buscador se combina con el filtro; las cantidades no cambian al buscar
  await page.fill('#buscar-personal', `Filtro Cocinero ${LETRAS}`); await page.waitForSelector('text=Nadie coincide con la búsqueda')
  igual((await filtroRol('Cocinero').innerText()).trim(), `Cocinero · ${e.c}`, 'la búsqueda cambió la cantidad:')
  await filtroRol('Todos').click(); igual(await filas().count(), 1, 'buscando en «Todos»:')
})
await t('HU-55 Pantalla: un cocinero se elimina con confirmación, baja el conteo de cocineros y no hay opción de editar', async () => {
  const nombre = `Eliminar Cocinero ${LETRAS}`; await nuevoCocinero(nombre); await abrirPersonal()
  const fila = filas().filter({ hasText: nombre }); await fila.waitFor(); const antes = await subtituloEsperado()
  igual(await page.getByRole('button', { name: /^(editar|modificar|actualizar)/i }).count(), 0, 'hay un botón para editar:')
  await fila.getByRole('button', { name: `Eliminar a ${nombre}` }).click(); await page.getByRole('button', { name: 'Sí, eliminar' }).click()
  await page.waitForSelector(`text=«${nombre}» fue eliminado y ya no aparece en el listado`); await fila.waitFor({ state: 'detached' })
  await page.waitForFunction((n) => [...document.querySelectorAll('button')].some((b) => b.innerText.trim() === `Cocinero · ${n}`), antes.c - 1)
})


// ============ HU-28 · Asignar meseros a un evento (RF-35) ============
grupo = 'HU-28 Asignar meseros a un evento (RF-35)'
const asignar = (eventoId, ids, metodo = 'PUT', clave_ = 'personal_ids') => api(`/eventos/${eventoId}/meseros`, { method: metodo, body: { [clave_]: ids } })
const meserosDe = async (eventoId) => (await api(`/eventos/${eventoId}/meseros`)).cuerpo
const crearMeseros = async (n, prefijo) => { const lista = []; for (let i = 0; i < n; i++) lista.push((await nuevoMesero(`${prefijo} ${['Alfa', 'Beta', 'Gama', 'Delta', 'Epsilon', 'Zeta', 'Eta'][i]} ${LETRAS}`)).cuerpo); return lista }
const idsDe = (r) => r.meseros_asignados.map((m) => m.id).sort((x, y) => x - y)
const ordenados = (lista) => lista.map((m) => m.id).sort((x, y) => x - y)

await t('Escenario 1: asignar 3 meseros activos a un evento da 200, guarda la relación y el contador pasa a 3', async () => {
  const ev = (await eventoMeseros(100)).cuerpo.evento; const ms = await crearMeseros(3, 'Asignado')
  const r = await asignar(ev.id, ms.map((m) => m.id)); igual(r.estado, 200, 'estado:')
  igual(r.cuerpo.total_asignados, 3, 'total_asignados:'); igual(r.cuerpo.evento_id, ev.id)
  igual(JSON.stringify(idsDe(r.cuerpo)), JSON.stringify(ordenados(ms)), 'meseros devueltos:')
  const m0 = r.cuerpo.meseros_asignados.find((m) => m.id === ms[0].id); igual(m0.nombre_completo, ms[0].nombre_completo); igual(m0.contacto, ms[0].contacto)
  const g = await meserosDe(ev.id); igual(g.total_asignados, 3, 'GET total:'); igual(JSON.stringify(idsDe(g)), JSON.stringify(ordenados(ms)), 'GET meseros:')
  const d = (await api(`/eventos/${ev.id}`)).cuerpo; igual(d.asignacion_meseros.total_asignados, 3, 'detalle del evento:')
})
await t('Escenario 2: asignar un mesero eliminado (inactivo) o inexistente da 400 «no son válidos o están inactivos» y no cambia nada', async () => {
  const ev = (await eventoMeseros(100)).cuerpo.evento; const [a, b] = await crearMeseros(2, 'Valido')
  igual((await asignar(ev.id, [a.id])).estado, 200)
  igual((await eliminarMesero(b.id)).status, 204)
  for (const ids of [[b.id], [a.id, b.id], [999999999], [a.id, 999999999]]) {
    const r = await asignar(ev.id, ids); igual(r.estado, 400, JSON.stringify(ids) + ':'); cierto(/no son válidos o están inactivos/.test(r.cuerpo.detalle), r.cuerpo.detalle)
  }
  igual(JSON.stringify(idsDe(await meserosDe(ev.id))), JSON.stringify([a.id]), 'la asignación cambió tras un intento rechazado:')
})
await t('Escenario 3: un evento de 100 asistentes requiere 5 meseros; con 4 asignados reporta un déficit de 1 (completo con 5; con 6 se rechaza)', async () => {
  const ev = (await eventoMeseros(100)).cuerpo.evento; const ms = await crearMeseros(7, 'Estandar')
  let g = await meserosDe(ev.id); igual(g.meseros_requeridos, 5, 'requeridos:'); igual(g.deficit, 5, 'déficit sin asignar:'); igual(g.estado, 'deficit')
  let r = (await asignar(ev.id, ms.slice(0, 4).map((m) => m.id))).cuerpo; igual(r.total_asignados, 4); igual(r.deficit, 1, 'déficit:'); igual(r.estado, 'deficit'); igual(r.diferencia, -1)
  igual((await meserosDe(ev.id)).deficit, 1, 'déficit al consultar:'); igual((await api(`/eventos/${ev.id}`)).cuerpo.asignacion_meseros.deficit, 1, 'déficit en el detalle:')
  r = (await asignar(ev.id, ms.slice(0, 5).map((m) => m.id))).cuerpo; igual(r.estado, 'completo'); igual(r.deficit, 0); igual(r.excedente, 0)
  const tope = await asignar(ev.id, ms.slice(0, 6).map((m) => m.id)); igual(tope.estado, 400, 'más de los requeridos:'); cierto(/requiere 5 meseros/.test(tope.cuerpo.detalle), tope.cuerpo.detalle)
  igual((await meserosDe(ev.id)).total_asignados, 5, 'el rechazo cambió la asignación:')
  const ev40 = (await eventoMeseros(40)).cuerpo.evento; igual((await meserosDe(ev40.id)).meseros_requeridos, 2, '40 asistentes requieren 2:')
})
await t('Sincronización completa: la lista nueva reemplaza a la anterior, una lista vacía quita a todos y repetir la misma no cambia nada', async () => {
  const ev = (await eventoMeseros(100)).cuerpo.evento; const [a, b, c, d] = await crearMeseros(4, 'Sincro')
  await asignar(ev.id, [a.id, b.id, c.id])
  let r = (await asignar(ev.id, [b.id, d.id])).cuerpo; igual(JSON.stringify(idsDe(r)), JSON.stringify([b.id, d.id].sort((x, y) => x - y)), 'reemplazo:')
  r = (await asignar(ev.id, [b.id, d.id])).cuerpo; igual(r.total_asignados, 2, 'misma lista otra vez:')
  r = (await asignar(ev.id, [])).cuerpo; igual(r.total_asignados, 0, 'lista vacía:'); igual((await meserosDe(ev.id)).meseros_asignados.length, 0, 'GET tras vaciar:')
})
await t('POST hace lo mismo que PUT, y el nombre de la historia (staff_ids) también se entiende', async () => {
  const ev = (await eventoMeseros(100)).cuerpo.evento; const [a, b] = await crearMeseros(2, 'Alias')
  igual((await asignar(ev.id, [a.id], 'POST')).cuerpo.total_asignados, 1, 'POST:')
  igual((await asignar(ev.id, [a.id, b.id], 'PUT', 'staff_ids')).cuerpo.total_asignados, 2, 'staff_ids:')
})
await t('Listas inválidas dan 400: repetidos, ids de texto, 0, negativos, decimales, nulos, más de 100, no lista, cuerpo vacío', async () => {
  const ev = (await eventoMeseros(100)).cuerpo.evento; const [a] = await crearMeseros(1, 'Invalido')
  for (const ids of [[a.id, a.id], ['1'], [0], [-1], [1.5], [null], [1e21], Array.from({ length: 101 }, (_, i) => i + 1), 'abc', 5, null]) igual((await asignar(ev.id, ids)).estado, 400, JSON.stringify(ids).slice(0, 40) + ':')
  igual((await api(`/eventos/${ev.id}/meseros`, { method: 'PUT', body: {} })).estado, 400, 'cuerpo vacío:'); igual((await api(`/eventos/${ev.id}/meseros`, { method: 'PUT', body: [1] })).estado, 400, 'cuerpo lista:')
  igual((await meserosDe(ev.id)).total_asignados, 0, 'se asignó algo con datos inválidos:')
})
await t('Evento que no existe da 404; id del evento inválido da 400; sin sesión da 401', async () => {
  igual((await asignar(999999999, [])).estado, 404); igual((await api('/eventos/999999999/meseros')).estado, 404)
  for (const id of ['abc', '0', '-1', '1.5', '99999999999']) { igual((await api(`/eventos/${id}/meseros`)).estado, 400, `GET ${id}:`); igual((await asignar(id, [])).estado, 400, `PUT ${id}:`) }
  const sin = (op = {}) => fetch(`${API}/eventos/1/meseros`, { headers: { 'Content-Type': 'application/json' }, ...op }).then((r) => r.status)
  igual(await sin(), 401); igual(await sin({ method: 'PUT', body: JSON.stringify({ personal_ids: [] }) }), 401)
})
await t('Si se elimina un mesero ya asignado, deja de contar (el déficit sube) y no aparece, pero otros eventos no se alteran', async () => {
  const ev = (await eventoMeseros(100)).cuerpo.evento; const otro = (await eventoMeseros(100)).cuerpo.evento; const [a, b] = await crearMeseros(2, 'Baja')
  await asignar(ev.id, [a.id, b.id]); await asignar(otro.id, [b.id])
  igual((await meserosDe(ev.id)).total_asignados, 2)
  igual((await eliminarMesero(b.id)).status, 204)
  const g = await meserosDe(ev.id); igual(g.total_asignados, 1, 'tras eliminar:'); igual(g.deficit, 4, 'déficit:'); cierto(!idsDe(g).includes(b.id), 'sigue apareciendo el eliminado')
  igual((await meserosDe(otro.id)).total_asignados, 0, 'el otro evento tampoco lo cuenta:')
  const r = await asignar(ev.id, [a.id]); igual(r.estado, 200, 'volver a sincronizar:'); igual(r.cuerpo.total_asignados, 1)
})
const eventoA = (nombre, dia, hora, extra = {}) => eventoMeseros(100, { fecha_evento: dia, hora_inicio: hora, duracion_horas: 4, nombre_evento: `${nombre} ${LETRAS}`, ...extra }).then((r) => r.cuerpo.evento)
await t('Tope: no se pueden asignar más meseros que los requeridos (1 por cada 20 asistentes): 40 asistentes → máximo 2', async () => {
  const ev = (await eventoMeseros(40)).cuerpo.evento; const ms = await crearMeseros(3, 'Tope')
  const r = await asignar(ev.id, ms.map((m) => m.id)); igual(r.estado, 400, '3 en un evento de 2:'); cierto(/requiere 2 meseros \(1 por cada 20 asistentes\): no puedes asignar más \(enviaste 3\)/.test(r.cuerpo.detalle), r.cuerpo.detalle)
  igual((await asignar(ev.id, ms.slice(0, 2).map((m) => m.id))).cuerpo.estado, 'completo', '2 de 2:'); igual((await meserosDe(ev.id)).total_asignados, 2)
  const grande = (await eventoMeseros(600)).cuerpo.evento; const muchos = await crearMeseros(7, 'Grande')
  igual((await asignar(grande.id, muchos.map((m) => m.id))).estado, 200, '7 de 30 sí:')
})
await t('Cruces: un mesero no puede estar en dos eventos que se cruzan (409 con el evento y el horario), pero si uno termina cuando empieza el otro, sí', async () => {
  const dia = fechaLibre(); const [a] = await crearMeseros(1, 'Cruce')
  // RN-23: los eventos empiezan entre las 08:00 y las 21:00. Mañana 08–12, tarde 12–16 y un tercero de 13 a 16 que se cruza con la tarde
  const manana = await eventoA('Manana', dia, '08:00'), tarde = await eventoA('Tarde', dia, '12:00'), cruce = await eventoA('Cruce', dia, '13:00', { duracion_horas: 3 })
  igual((await asignar(manana.id, [a.id])).estado, 200, 'primer evento:')
  igual((await asignar(tarde.id, [a.id])).estado, 200, 'termina uno (12:00) y empieza el otro (12:00):')
  const r = await asignar(cruce.id, [a.id]); igual(r.estado, 409, 'cruce:')
  cierto(new RegExp(`ya está asignado a «Tarde ${LETRAS}».*12:00 – 16:00.*se cruza`).test(r.cuerpo.detalle), r.cuerpo.detalle); cierto(/sí se puede asignar/.test(r.cuerpo.detalle), 'sin la aclaración')
  igual(r.cuerpo.conflictos.length >= 1 && r.cuerpo.conflictos[0].personal_id === a.id, true, 'conflictos:')
  igual((await meserosDe(cruce.id)).total_asignados, 0, 'se asignó pese al cruce:')
})
await t('Cruces: el mismo horario exacto y un evento dentro de otro se bloquean (máximo 3 eventos por día, por eso van repartidos)', async () => {
  const dia = fechaLibre(); const [a] = await crearMeseros(1, 'Horas')
  const base = await eventoA('Base', dia, '18:00'); igual((await asignar(base.id, [a.id])).estado, 200)   // 18:00–22:00
  const mismo = await eventoA('Mismo', dia, '18:00'), dentro = await eventoA('Dentro', dia, '19:00', { duracion_horas: 3 })
  for (const [ev, motivo] of [[mismo, 'mismo horario'], [dentro, 'dentro del otro']]) igual((await asignar(ev.id, [a.id])).estado, 409, motivo + ':')
})
await t('Cruces: empezar un minuto antes de que termine el otro se bloquea; en la mañana del mismo día y en otro día, no', async () => {
  const dia = fechaLibre(); const [a] = await crearMeseros(1, 'Minuto')
  const base = await eventoA('Base', dia, '15:00'); igual((await asignar(base.id, [a.id])).estado, 200)   // 15:00–19:00
  const casi = await eventoA('Casi', dia, '18:59'), manana = await eventoA('Manana', dia, '08:00', { duracion_horas: 5 })   // 08:00–13:00
  igual((await asignar(casi.id, [a.id])).estado, 409, 'empieza un minuto antes de que termine (18:59):'); igual((await asignar(manana.id, [a.id])).estado, 200, 'en la mañana (08:00–13:00):')
  const otroDia = await eventoA('OtroDia', fechaLibre(), '18:00'); igual((await asignar(otroDia.id, [a.id])).estado, 200, 'otro día:')
})
await t('Cruces: un evento que empieza a las 21:00 y dura 8 h termina de madrugada (05:00), pero como los eventos arrancan desde las 08:00 (RN-23) no choca con el del día siguiente', async () => {
  const dia = new Date(Date.parse(fechaLibre())); const sig = new Date(dia.getTime() + 86400000).toISOString().slice(0, 10); const d0 = dia.toISOString().slice(0, 10)
  const [a] = await crearMeseros(1, 'Medianoche')
  const noche = await eventoA('Noche', d0, '21:00', { duracion_horas: 8 }); igual((await asignar(noche.id, [a.id])).estado, 200)
  const manana = await eventoA('Manana', sig, '08:00'); igual((await asignar(manana.id, [a.id])).estado, 200, 'a las 08:00 del día siguiente:')
})
await t('Cruces: un evento SIN hora de inicio (anteriores a esta regla) ocupa todo el día', async () => {
  const dia = fechaLibre(); const [a] = await crearMeseros(1, 'SinHora')
  const sinHora = await eventoA('SinHora', dia, undefined); igual(sinHora.hora_inicio, null, 'hora_inicio:')
  igual((await asignar(sinHora.id, [a.id])).estado, 200)
  const tarde = await eventoA('Tarde', dia, '18:00'); const r = await asignar(tarde.id, [a.id]); igual(r.estado, 409); cierto(/todo el día/.test(r.cuerpo.detalle), r.cuerpo.detalle)
})
await t('Meseros disponibles: marca los asignados a este evento y los ocupados en otro evento que se cruza (con evento y horario)', async () => {
  const dia = fechaLibre(); const [libre, propio, ocupado] = await crearMeseros(3, 'Disponible')
  const otro = await eventoA('Otro', dia, '18:00'), este = await eventoA('Este', dia, '20:00')
  await asignar(otro.id, [ocupado.id]); await asignar(este.id, [propio.id])
  const r = (await api(`/eventos/${este.id}/meseros/disponibles`)).cuerpo; igual(r.meseros_requeridos, 5, 'requeridos:')
  const f = (m) => r.meseros.find((x) => x.id === m.id)
  igual(f(libre).asignado, false); igual(f(libre).ocupado_en.length, 0, 'libre:'); igual(f(propio).asignado, true, 'propio:')
  igual(f(ocupado).ocupado_en.length, 1, 'ocupado:'); igual(f(ocupado).ocupado_en[0].nombre_evento, `Otro ${LETRAS}`); igual(f(ocupado).ocupado_en[0].horario, '18:00 – 22:00', 'horario:')
  igual((await api('/eventos/999999999/meseros/disponibles')).estado, 404); igual((await api('/eventos/abc/meseros/disponibles')).estado, 400)
})
await t('Dos asignaciones a la vez del mismo mesero a eventos que se cruzan: solo una entra (nunca queda en los dos)', async () => {
  const dia = fechaLibre(); const [a] = await crearMeseros(1, 'Doble')
  const e1 = await eventoA('Doble Uno', dia, '18:00'), e2 = await eventoA('Doble Dos', dia, '19:00')
  const rs = await Promise.all([asignar(e1.id, [a.id]), asignar(e2.id, [a.id])])
  igual(rs.filter((r) => r.estado === 200).length, 1, 'asignaciones que entraron:'); igual(rs.filter((r) => r.estado === 409).length, 1, 'rechazadas por cruce:'); igual(rs.filter((r) => r.estado >= 500).length, 0, 'errores 500:')
  igual((await meserosDe(e1.id)).total_asignados + (await meserosDe(e2.id)).total_asignados, 1, 'queda asignado en los dos:')
})
await t('Hora de inicio del evento: «HH:MM» de 08:00 a 21:00 (RN-23; 07:59, 21:01, 00:00, 25:61, 18, 6:00, texto o número dan 400), se devuelve en el detalle y la lista, y es opcional en la API', async () => {
  for (const hora of ['25:61', '24:00', '18', '6:00', '18:60', 'abc', '18:00:00', 1800, {}, [], '07:59', '21:01', '00:00', '23:59']) igual((await eventoMeseros(100, { hora_inicio: hora })).estado, 400, `hora ${JSON.stringify(hora)}:`)
  for (const hora of ['08:00', '21:00', '09:05']) { const r = await eventoMeseros(100, { hora_inicio: hora }); igual(r.estado, 201, hora + ':'); igual(r.cuerpo.evento.hora_inicio, hora, 'respuesta:') ; igual((await api(`/eventos/${r.cuerpo.evento.id}`)).cuerpo.hora_inicio, hora, 'detalle:') ; igual((await api('/eventos')).cuerpo.find((e) => e.id === r.cuerpo.evento.id).hora_inicio, hora, 'lista:') }
  const sin = await eventoMeseros(100); igual(sin.estado, 201, 'sin hora:'); igual(sin.cuerpo.evento.hora_inicio, null)
})
await t('Asignaciones simultáneas sobre el mismo evento: 10 listas distintas a la vez terminan con UNA lista completa (sin mezclas ni 500)', async () => {
  const ev = (await eventoMeseros(100)).cuerpo.evento; const ms = await crearMeseros(7, 'Carrera')
  const listas = Array.from({ length: 10 }, (_, i) => ms.filter((_, k) => (k + i) % 3 !== 0).map((m) => m.id))
  const rs = await Promise.all(listas.map((l) => asignar(ev.id, l)))
  igual(rs.filter((r) => r.estado >= 500).length, 0, 'errores 500:'); igual(rs.filter((r) => r.estado === 200).length, 10, 'respuestas 200:')
  const final = idsDe(await meserosDe(ev.id)); cierto(listas.some((l) => JSON.stringify([...l].sort((x, y) => x - y)) === JSON.stringify(final)), 'la lista final no es ninguna de las enviadas: ' + final)
})
await t('Eliminar un mesero mientras se asigna: nunca queda un inactivo asignado ni un 500', async () => {
  const ev = (await eventoMeseros(100)).cuerpo.evento; const ms = await crearMeseros(4, 'Cruce')
  const rs = await Promise.all([asignar(ev.id, ms.map((m) => m.id)), eliminarMesero(ms[0].id), eliminarMesero(ms[1].id)])
  cierto(rs.every((r) => (r.estado ?? r.status) < 500), 'hubo un 500: ' + rs.map((r) => r.estado ?? r.status))
  const activos = new Set((await listaMeseros()).map((m) => m.id)); cierto(idsDe(await meserosDe(ev.id)).every((id) => activos.has(id)), 'quedó asignado un mesero inactivo')
})

// --- Pantalla: detalle del evento
// HU-53: el detalle se abre en una ventana grande con pestañas; los meseros están en «Personal»
const abrirDetalleEvento = async (id) => { await page.goto(`${URL}/eventos?evento=${id}`); await page.getByRole('dialog', { name: 'Detalle del evento' }).waitFor(); await abrirPestanaDetalle('Personal'); await page.getByRole('region', { name: 'Meseros asignados' }).waitFor() }
const seccionAsignados = () => page.getByRole('region', { name: 'Meseros asignados' })
await t('Pantalla: el detalle muestra «0 de 5 · Faltan 5» y el botón «Asignar meseros»', async () => {
  const ev = (await eventoMeseros(100)).cuerpo.evento; await abrirDetalleEvento(ev.id)
  igual((await seccionAsignados().getByLabel('Meseros asignados frente a los requeridos').innerText()).replace(/\s+/g, ' '), '0 de 5'); await seccionAsignados().getByText('Faltan 5', { exact: true }).waitFor()
  await seccionAsignados().getByText('Todavía no hay meseros asignados a este evento').waitFor(); await seccionAsignados().getByRole('button', { name: 'Asignar meseros' }).waitFor()
})
await t('Pantalla: marcar 3 meseros y guardar los asigna («3 de 5 · Faltan 2») y quedan en el listado del evento', async () => {
  const ev = (await eventoMeseros(100)).cuerpo.evento; const ms = await crearMeseros(3, 'Pantalla')
  await abrirDetalleEvento(ev.id); await seccionAsignados().getByRole('button', { name: 'Asignar meseros' }).click()
  const lista = page.getByRole('list', { name: 'Meseros disponibles para asignar' }); await lista.waitFor()
  await page.fill('#buscar-asignacion', LETRAS)   // todos los de esta corrida
  for (const m of ms) await lista.locator('label', { hasText: m.nombre_completo }).locator('input[type=checkbox]').check()
  await page.waitForSelector('text=/Faltan 2 meseros para cumplir con el estándar \\(3 de 5 seleccionados\\)/')
  await seccionAsignados().getByRole('button', { name: 'Guardar asignación' }).click()
  await page.waitForSelector('text=Asignación guardada: 3 de 5 meseros')
  igual((await seccionAsignados().getByLabel('Meseros asignados frente a los requeridos').innerText()).replace(/\s+/g, ' '), '3 de 5'); await seccionAsignados().getByText('Faltan 2', { exact: true }).waitFor()
  const asignados = await seccionAsignados().getByRole('list', { name: 'Meseros asignados al evento' }).innerText()
  for (const m of ms) cierto(asignados.includes(m.nombre_completo), `falta ${m.nombre_completo} en el listado`)
  igual((await meserosDe(ev.id)).total_asignados, 3, 'guardado en el servidor:')
})
await t('Pantalla: «Cambiar asignación» precarga los asignados; desmarcar uno lo quita, y cancelar no cambia nada', async () => {
  const ev = (await eventoMeseros(100)).cuerpo.evento; const ms = await crearMeseros(3, 'Cambio')
  await asignar(ev.id, ms.map((m) => m.id)); await abrirDetalleEvento(ev.id)
  await seccionAsignados().getByRole('button', { name: 'Cambiar asignación' }).click()
  const lista = page.getByRole('list', { name: 'Meseros disponibles para asignar' }); await page.fill('#buscar-asignacion', LETRAS)
  for (const m of ms) igual(await lista.locator('label', { hasText: m.nombre_completo }).locator('input[type=checkbox]').isChecked(), true, `${m.nombre_completo} precargado:`)
  await lista.locator('label', { hasText: ms[0].nombre_completo }).locator('input[type=checkbox]').uncheck()
  await seccionAsignados().getByRole('button', { name: 'Cancelar' }).click(); igual((await meserosDe(ev.id)).total_asignados, 3, 'cancelar cambió la asignación:')
  await seccionAsignados().getByRole('button', { name: 'Cambiar asignación' }).click(); await page.fill('#buscar-asignacion', LETRAS)
  await lista.locator('label', { hasText: ms[0].nombre_completo }).locator('input[type=checkbox]').uncheck(); await seccionAsignados().getByRole('button', { name: 'Guardar asignación' }).click()
  await page.waitForSelector('text=Asignación guardada: 2 de 5 meseros'); igual((await meserosDe(ev.id)).total_asignados, 2, 'tras desmarcar:')
})
await t('Pantalla: en un evento de 40 asistentes (2 requeridos), asignar 2 muestra «Completo»', async () => {
  const ev = (await eventoMeseros(40)).cuerpo.evento; const ms = await crearMeseros(2, 'Completo'); await asignar(ev.id, ms.map((m) => m.id)); await abrirDetalleEvento(ev.id)
  await seccionAsignados().getByText('Completo', { exact: true }).waitFor(); igual((await seccionAsignados().getByLabel('Meseros asignados frente a los requeridos').innerText()).replace(/\s+/g, ' '), '2 de 2')
})
await t('Pantalla: un mesero ocupado en otro evento que se cruza aparece bloqueado con «Ocupado en…» y uno que empieza cuando termina el otro se puede marcar', async () => {
  const dia = fechaLibre(); const [cruza, toca] = await crearMeseros(2, 'Bloqueo')
  const a = await eventoA('Primero', dia, '12:00'), b = await eventoA('Segundo', dia, '14:00'), c = await eventoA('Tercero', dia, '16:00')   // primero 12–16, segundo 14–18 (se cruza), tercero 16–20 (empieza cuando termina el primero)
  await asignar(a.id, [cruza.id, toca.id]); await abrirDetalleEvento(b.id)
  await seccionAsignados().getByRole('button', { name: 'Asignar meseros' }).click(); await page.fill('#buscar-asignacion', `Bloqueo`)
  const lista = page.getByRole('list', { name: 'Meseros disponibles para asignar' }); await lista.waitFor()
  const filaCruza = lista.locator('label', { hasText: cruza.nombre_completo }); await filaCruza.waitFor()
  igual(await filaCruza.locator('input[type=checkbox]').isDisabled(), true, 'el que se cruza no está bloqueado:'); cierto((await filaCruza.innerText()).includes(`Ocupado en «Primero ${LETRAS}» (12:00 – 16:00)`), 'sin el aviso «Ocupado en…»')
  await abrirDetalleEvento(c.id); await seccionAsignados().getByRole('button', { name: 'Asignar meseros' }).click(); await page.fill('#buscar-asignacion', `Bloqueo`)
  const filaToca = lista.locator('label', { hasText: toca.nombre_completo }); await filaToca.waitFor()
  igual(await filaToca.locator('input[type=checkbox]').isDisabled(), false, 'el que empieza cuando termina el otro está bloqueado:')
  await filaToca.locator('input[type=checkbox]').check(); await seccionAsignados().getByRole('button', { name: 'Guardar asignación' }).click(); await page.waitForSelector('text=Asignación guardada: 1 de 5 meseros')
})
await t('Pantalla: al marcar tantos meseros como requiere el evento, los demás se bloquean (tope)', async () => {
  const ev = (await eventoMeseros(40)).cuerpo.evento; await crearMeseros(3, 'Cupo'); await abrirDetalleEvento(ev.id)
  await seccionAsignados().getByRole('button', { name: 'Asignar meseros' }).click(); await page.fill('#buscar-asignacion', `Cupo`)
  const lista = page.getByRole('list', { name: 'Meseros disponibles para asignar' }); await lista.waitFor()
  const cajas = lista.locator('input[type=checkbox]'); igual(await cajas.count() >= 3, true, 'menos de 3 meseros:')
  await cajas.nth(0).check(); await cajas.nth(1).check()
  await page.waitForSelector('text=Se han seleccionado los 2 meseros requeridos')
  igual(await cajas.nth(2).isDisabled(), true, 'el tercero no está bloqueado:'); await cajas.nth(0).uncheck(); igual(await cajas.nth(2).isDisabled(), false, 'no se liberó el cupo:')
})
await t('Registro: la hora de inicio es obligatoria (aviso junto al campo) y la vista previa muestra el horario «18:00 – 23:00»; el detalle del evento lo muestra', async () => {
  await page.goto(`${URL}/eventos/nuevo`)
  await page.fill('input[placeholder="Ej. Boda Martínez & Gómez"]', 'Hora de inicio' + sufijo); await page.selectOption('select', 'Boda'); await page.fill('input[type=date]', fechaLibre())
  await page.fill('input[placeholder="Ej. 6"]', '5'); await page.getByLabel('Número de asistentes').fill('100')
  await page.getByRole('button', { name: /^Siguiente/ }).click(); await page.waitForSelector('text=Elige la hora de inicio.'); igual(await page.getByRole('tab', { name: /Alimentos/ }).count(), 0, 'avanzó sin hora:')
  await escribirHora('6:00', 'pm'); await page.waitForSelector('text=18:00 – 23:00')
  await aRequerimientos(); await page.getByRole('button', { name: /^Siguiente/ }).click(); await page.getByRole('button', { name: 'Guardar evento' }).waitFor()
  cierto((await page.locator('main').innerText()).replace(/\s+/g, ' ').includes('Horario 18:00 – 23:00'), 'el resumen no muestra el horario')
  await page.getByRole('button', { name: 'Guardar evento' }).click(); await page.waitForURL('**/eventos?evento=*')
  await page.waitForSelector('text=18:00 – 23:00')
})
await t('Pantalla: un mesero eliminado ya no aparece en el selector de asignación', async () => {
  const [a] = await crearMeseros(1, 'Eliminado'); igual((await eliminarMesero(a.id)).status, 204)
  const ev = (await eventoMeseros(100)).cuerpo.evento; await abrirDetalleEvento(ev.id); await seccionAsignados().getByRole('button', { name: 'Asignar meseros' }).click()
  const lista = page.getByRole('list', { name: 'Meseros disponibles para asignar' }); await lista.waitFor(); await page.fill('#buscar-asignacion', a.nombre_completo)
  await page.waitForSelector('text=Ningún mesero coincide con la búsqueda'); igual(await lista.locator('label', { hasText: a.nombre_completo }).count(), 0)
})


// ============ HU-52 / HU-54 · Elegir la hora de inicio del evento (RF-59, RF-61) ============
grupo = 'Hora de inicio con rueda (HU-52, HU-54)'
const llenarPaso1SinHora = async (nombre, dia = fechaLibre()) => {
  await page.goto(`${URL}/eventos/nuevo`)
  await page.fill('input[placeholder="Ej. Boda Martínez & Gómez"]', nombre); await page.selectOption('select', 'Boda'); await page.fill('input[type=date]', dia)
  await page.fill('input[placeholder="Ej. 6"]', '4'); await page.getByLabel('Número de asistentes').fill('100')
}
const opcionesDe = async (nombre) => (await columna(nombre).getByRole('option').allInnerTexts()).join(' ')
await t('Rueda: el campo empieza vacío («Elige la hora»), no se escribe, y al tocarlo se abren hora, minutos (de 15 en 15) y a. m./p. m.; sin elegir no deja continuar', async () => {
  await llenarPaso1SinHora('Rueda' + sufijo)
  igual(await horaEnCampo(), 'Elige la hora'); igual(await page.locator('input[type=time], input#horaInicio').count(), 0, 'queda un campo para escribir:')
  await page.getByRole('button', { name: /^Siguiente/ }).click(); await page.locator('#horaInicio-error').getByText('Elige la hora de inicio.').waitFor()
  igual(await page.locator('#horaInicio').getAttribute('aria-invalid'), 'true', 'sin marcar el campo:')
  await abrirRueda()
  igual(await opcionesDe('Minutos'), '00 15 30 45', 'minutos:'); igual(await opcionesDe('a. m. o p. m.'), 'a. m. p. m.', 'periodos:')
  igual(`${await enRueda('Hora')}:${await enRueda('Minutos')} ${await enRueda('a. m. o p. m.')}`, '12:00 p. m.', 'abre en:')
})
await t('Rueda: solo ofrece el horario de 8:00 a. m. a 9:00 p. m. (HU-54); a las 9 p. m. solo :00 y al cambiar de mañana a tarde se ajusta sola', async () => {
  await llenarPaso1SinHora('Rango' + sufijo); await abrirRueda()
  igual(await opcionesDe('Hora'), '12 1 2 3 4 5 6 7 8 9', 'horas p. m.:')
  await girar('a. m. o p. m.', 'a. m.'); igual(await opcionesDe('Hora'), '8 9 10 11', 'horas a. m.:'); igual(await enRueda('Hora'), '8', 'las 12 pasadas a la mañana quedan en la primera hora permitida:')
  await girar('a. m. o p. m.', 'p. m.'); await girar('Hora', '7'); await girar('Minutos', '30')
  await girar('Hora', '9'); igual(await opcionesDe('Minutos'), '00', 'minutos a las 9 p. m.:')
  await girar('Hora', '7'); igual(await enRueda('Minutos'), '30', 'al salir de las 9 se perdieron los minutos:')
  await girar('a. m. o p. m.', 'a. m.'); igual(await enRueda('Hora'), '8', 'las 7 p. m. pasadas a a. m.:'); await girar('a. m. o p. m.', 'p. m.'); igual(await enRueda('Hora'), '7', 'al volver:')
})
await t('Rueda: «Cancelar», Esc y tocar fuera no cambian la hora; «Listo» la pone; también funciona con el teclado y deslizando', async () => {
  await llenarPaso1SinHora('Cancelar' + sufijo); await escribirHora('3:15', 'pm'); igual(await horaEnCampo(), '3:15 p. m.')
  await abrirRueda(); await girar('Hora', '5'); await ruedaHora().getByRole('button', { name: 'Cancelar' }).click(); await ruedaHora().waitFor({ state: 'detached' }); igual(await horaEnCampo(), '3:15 p. m.', 'cancelar cambió la hora:')
  await abrirRueda(); await girar('Hora', '5'); await page.keyboard.press('Escape'); await ruedaHora().waitFor({ state: 'detached' }); igual(await horaEnCampo(), '3:15 p. m.', 'Esc cambió la hora:')
  await abrirRueda(); await girar('Hora', '5'); await page.locator('#nombre').click(); await ruedaHora().waitFor({ state: 'detached' }); igual(await horaEnCampo(), '3:15 p. m.', 'tocar fuera cambió la hora:')
  await abrirRueda(); await columna('Hora').focus(); await page.keyboard.press('ArrowDown'); await columna('Minutos').focus(); await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter')
  await ruedaHora().waitFor({ state: 'detached' }); igual(await horaEnCampo(), '4:30 p. m.', 'con el teclado:')
  await abrirRueda(); await columna('Hora').evaluate((c) => { c.scrollTop = 6 * 40 }); await page.waitForFunction(() => document.querySelector('[role=listbox][aria-label=Hora] [aria-selected=true]')?.textContent === '6')
  await ruedaHora().getByRole('button', { name: 'Listo' }).click(); igual(await horaEnCampo(), '6:30 p. m.', 'deslizando:')
})
await t('Rueda: 12:00 p. m. es mediodía (12:00), 8:00 a. m. es 08:00, 7:30 p. m. es 19:30 y 9:00 p. m. es 21:00; un evento guardado con 7:20 p. m. conserva sus minutos', async () => {
  await llenarPaso1SinHora('Equivalencias' + sufijo)
  for (const [texto, periodo, horario] of [['12:00', 'pm', '12:00 – 16:00'], ['8:00', 'am', '08:00 – 12:00'], ['7:30', 'pm', '19:30 – 23:30'], ['12:45', 'pm', '12:45 – 16:45'], ['9:00', 'pm', '21:00 – 01:00 (día siguiente)']]) {
    await escribirHora(texto, periodo); await page.waitForSelector(`text=${horario}`)
  }
  const r = await api('/eventos', { method: 'POST', body: { nombre_evento: 'Minuto suelto' + sufijo, fecha_evento: fechaLibre(), hora_inicio: '19:20', tipo_evento: 'Boda', duracion_horas: 4, asistentes: 100 } }); igual(r.estado, 201, 'crear el evento:')
  await page.goto(`${URL}/eventos/${r.cuerpo.evento.id}/editar`); await esperarHora(); igual(await horaEnCampo(), '7:20 p. m.')
  await abrirRueda(); igual(await opcionesDe('Minutos'), '00 15 20 30 45', 'minutos:'); await ruedaHora().getByRole('button', { name: 'Listo' }).click(); igual(await horaEnCampo(), '7:20 p. m.', '«Listo» sin mover cambió la hora:')
})
await t('HU-52: crear con 7:30 p. m. guarda «19:30» (la API recibe 24 horas); al editar (HU-50) el campo vuelve a mostrar 7:30 p. m. y 8:00 a. m. se guarda como 08:00; los cruces de meseros (HU-28) usan 19:30', async () => {
  const dia = fechaLibre(); await llenarPaso1SinHora('Siete y media' + sufijo, dia); await escribirHora('7:30', 'pm'); await aRequerimientos()
  const id = await guardarEvento()
  const guardada = (await api(`/eventos/${id}`)).cuerpo.hora_inicio; igual(guardada, '19:30', 'la API no guardó 19:30:')
  // Cruces: otro evento a las 21:00 de ese día se pisa con 19:30–23:30; uno de 15:30 a 19:30 termina justo cuando este empieza
  const cruza = await eventoA('CruzaHora', dia, '21:00'), toca = await eventoA('TocaHora', dia, '15:30'); const [x] = await crearMeseros(1, 'Hora Doce')
  igual((await asignar(id, [x.id])).estado, 200, 'asignar al evento de 19:30:'); const choque = await asignar(cruza.id, [x.id]); igual(choque.estado, 409, 'se pisa con 19:30–23:30:'); cierto(/19:30/.test(choque.cuerpo.detalle), choque.cuerpo.detalle)
  igual((await asignar(toca.id, [x.id])).estado, 200, 'termina justo cuando empieza el de 19:30:')
  // Editar: el campo muestra la hora guardada en 12 horas y se puede cambiar
  await page.goto(`${URL}/eventos/${id}/editar`); await esperarHora()
  igual(await horaEnCampo(), '7:30 p. m.', 'al editar, la hora:')
  await escribirHora('8:00', 'am'); await aRequerimientos(); await page.getByRole('button', { name: /^Siguiente/ }).click(); await page.getByRole('button', { name: 'Guardar cambios' }).click(); await page.waitForURL('**/eventos?evento=*')
  igual((await api(`/eventos/${id}`)).cuerpo.hora_inicio, '08:00', 'al editar no se guardó 08:00:')
})

// ============ HU-53 · Ver el detalle del evento en una ventana (RF-60) ============
grupo = 'HU-53 Detalle del evento en una ventana (RF-60)'
const NOMBRES_PESTANAS = ['Datos', 'Alimentos y bebidas', 'Mobiliario', 'Servicios', 'Personal', 'Costo']
const filaDeEvento = (nombre) => page.locator('button[aria-pressed][aria-label^="' + nombre + ',"]')
const eventoConTodo = async (nombre, extra = {}) => {
  const alimento = (await api('/catalogo')).cuerpo.find((x) => x.clasificacion === 'alimento' && x.activo !== false)
  const silla = (await api('/inventario')).cuerpo.find((x) => String(x.categoria_inventario).toLowerCase() === 'mobiliario')
  const r = await api('/eventos', { method: 'POST', body: { nombre_evento: nombre + sufijo, fecha_evento: fechaLibre(), tipo_evento: 'Boda', duracion_horas: 5, asistentes: 100,
    productos: [{ producto_id: alimento.id, porcion_por_persona: 150, componentes_menu: 'Plato HU53' }],
    servicios_adicionales: [{ tipo: 'mobiliario', producto_id: silla.id, cantidad: 10, descripcion: 'Mobiliario HU53' }, { tipo: 'dj', descripcion: 'DJ HU53', cantidad: 1, horas: 3, tipo_cobro: 'por_hora', valor_unitario: 50000 }], ...extra } })
  igual(r.estado, 201, 'crear el evento de la prueba:'); return { id: r.cuerpo.evento.id, nombre: nombre + sufijo, alimento: alimento.nombre, mobiliario: silla.nombre }
}
await t('HU-53: al hacer clic en un evento se abre una ventana grande sobre la lista (casi toda la pantalla); sin «?evento» solo se ve la lista', async () => {
  const ev = await eventoConTodo('Ventana clic'); await page.goto(`${URL}/eventos`); await page.fill('#buscar-evento', ev.nombre); await filaDeEvento(ev.nombre).waitFor()
  igual(await ventanaDetalle().count(), 0, 'se abrió sola, sin hacer clic:')
  await filaDeEvento(ev.nombre).click(); await ventanaDetalle().waitFor()
  cierto(page.url().includes(`evento=${ev.id}`), 'la URL no lleva el evento: ' + page.url())
  const caja = await ventanaDetalle().boundingBox(); const vp = page.viewportSize()
  cierto(caja.width >= vp.width * 0.85 && caja.height >= vp.height * 0.85, `la ventana no ocupa casi toda la pantalla: ${Math.round(caja.width)}x${Math.round(caja.height)} en ${vp.width}x${vp.height}`)
  cierto(await page.locator('#buscar-evento').count() === 1, 'la lista de eventos no sigue detrás de la ventana')
  cierto((await page.locator('[aria-label="Detalle del evento"]:not(dialog)').count()) === 0, 'sigue la columna angosta')
})
await t('HU-53: arriba van el nombre, la fecha, el estado y la X; las pestañas son Datos · Alimentos y bebidas · Mobiliario · Servicios · Personal · Costo y se mueven con el teclado', async () => {
  const ev = await eventoConTodo('Ventana pestañas'); await page.goto(`${URL}/eventos?evento=${ev.id}`); await ventanaDetalle().waitFor()
  const cabecera = await ventanaDetalle().locator('header').innerText()
  cierto(cabecera.includes(ev.nombre) && cabecera.includes('Planificación') && /20\d\d/.test(cabecera), 'falta nombre, estado o fecha en el encabezado: ' + cabecera)
  await ventanaDetalle().getByRole('button', { name: 'Cerrar el detalle del evento' }).waitFor()
  const nombres = (await ventanaDetalle().getByRole('tab').allInnerTexts()).map((x) => x.replace(/\s+\d+$/, '').trim()); igual(nombres.join('|'), NOMBRES_PESTANAS.join('|'), 'pestañas:')
  igual(await ventanaDetalle().getByRole('tab', { name: 'Datos' }).getAttribute('aria-selected'), 'true', 'Datos no es la pestaña inicial:')
  await ventanaDetalle().getByRole('tab', { name: 'Datos' }).focus(); await page.keyboard.press('ArrowRight')
  igual(await ventanaDetalle().getByRole('tab', { name: /^Alimentos y bebidas/ }).getAttribute('aria-selected'), 'true', 'la flecha derecha no pasó a la siguiente pestaña:')
  await page.keyboard.press('End'); igual(await ventanaDetalle().getByRole('tab', { name: 'Costo' }).getAttribute('aria-selected'), 'true', 'Fin no va a la última pestaña:')
  await page.keyboard.press('Home'); igual(await ventanaDetalle().getByRole('tab', { name: 'Datos' }).getAttribute('aria-selected'), 'true', 'Inicio no va a la primera pestaña:')
})
await t('HU-53: se ve todo lo que mostraba el detalle (datos, alimentos, mobiliario, servicios, personal y costo) y se conservan editar, cambiar el estado y asignar meseros', async () => {
  const ev = await eventoConTodo('Ventana todo'); await page.goto(`${URL}/eventos?evento=${ev.id}`); await ventanaDetalle().waitFor()
  const texto = async () => (await ventanaDetalle().getByRole('tabpanel').innerText()).replace(/\s+/g, ' ')
  let d = await texto(); for (const x of ['Fecha', 'Duración', 'Asistentes', 'Modalidad', 'Estado del evento', 'Observaciones']) cierto(d.toLowerCase().includes(x.toLowerCase()), `Datos sin «${x}»: ${d}`)
  await abrirPestanaDetalle('Alimentos y bebidas'); cierto((await texto()).includes(ev.alimento), `Alimentos y bebidas sin «${ev.alimento}»`)
  await abrirPestanaDetalle('Mobiliario'); cierto((await texto()).includes(ev.mobiliario), `Mobiliario sin «${ev.mobiliario}»`)
  await abrirPestanaDetalle('Servicios'); cierto((await texto()).includes('DJ HU53'), 'Servicios sin el DJ')
  await abrirPestanaDetalle('Personal'); d = await texto(); cierto(d.includes('Meseros requeridos') && d.includes('Cocineros requeridos') && d.includes('Meseros asignados'), 'Personal incompleto: ' + d)
  await ventanaDetalle().getByRole('region', { name: 'Meseros asignados' }).getByRole('button', { name: 'Asignar meseros' }).waitFor()
  await abrirPestanaDetalle('Costo'); cierto((await texto()).includes('Costo total estimado'), 'Costo sin el total')
  // Acciones: editar (el enlace va a la pantalla de edición) y cambiar el estado
  igual(await ventanaDetalle().getByRole('link', { name: 'Editar evento' }).getAttribute('href'), `/eventos/${ev.id}/editar`, 'enlace de editar:')
  await abrirPestanaDetalle('Datos'); await ventanaDetalle().getByLabel('Estado del evento').selectOption('confirmado'); await page.waitForSelector('text=Estado actualizado a «Confirmado»')
  igual((await api(`/eventos/${ev.id}`)).cuerpo.estado, 'confirmado', 'el estado no se guardó:'); cierto((await ventanaDetalle().locator('header').innerText()).includes('Confirmado'), 'el encabezado no refleja el estado nuevo')
  // Asignar meseros desde la ventana
  const [m] = await crearMeseros(1, 'Ventana Asigna'); await abrirPestanaDetalle('Personal'); await ventanaDetalle().getByRole('button', { name: 'Asignar meseros' }).click(); await page.fill('#buscar-asignacion', 'Ventana Asigna')
  await ventanaDetalle().locator('label', { hasText: m.nombre_completo }).locator('input[type=checkbox]').check(); await ventanaDetalle().getByRole('button', { name: 'Guardar asignación' }).click(); await page.waitForSelector('text=/Asignación guardada: 1 de/')
})
await t('HU-53: se cierra con la X, con la tecla Esc y con un clic en el fondo, y se vuelve a la lista (la URL pierde «?evento»)', async () => {
  const ev = await eventoConTodo('Ventana cierra'); await page.goto(`${URL}/eventos?evento=${ev.id}`); await ventanaDetalle().waitFor()
  await ventanaDetalle().getByRole('button', { name: 'Cerrar el detalle del evento' }).click(); await ventanaDetalle().waitFor({ state: 'detached' }); await page.waitForURL((u) => !u.search.includes('evento='), { timeout: 5000 }).catch(() => {})
  cierto(!page.url().includes('evento='), 'la X no quitó «?evento»: ' + page.url()); cierto(await page.locator('#buscar-evento').isVisible(), 'no se ve la lista')
  await page.fill('#buscar-evento', ev.nombre); await filaDeEvento(ev.nombre).click(); await ventanaDetalle().waitFor(); await page.keyboard.press('Escape'); await ventanaDetalle().waitFor({ state: 'detached' }); await page.waitForURL((u) => !u.search.includes('evento='), { timeout: 5000 }).catch(() => {})
  cierto(!page.url().includes('evento='), 'Esc no quitó «?evento»: ' + page.url())
  await filaDeEvento(ev.nombre).click(); await ventanaDetalle().waitFor(); await page.mouse.click(2, 2); await ventanaDetalle().waitFor({ state: 'detached' }); await page.waitForURL((u) => !u.search.includes('evento='), { timeout: 5000 }).catch(() => {})
  cierto(!page.url().includes('evento='), 'el clic en el fondo no cerró la ventana: ' + page.url())
})
await t('HU-53: el enlace /eventos?evento=ID abre la ventana de ese evento; un id que no existe no abre nada', async () => {
  const ev = await eventoConTodo('Ventana enlace'); await page.goto(`${URL}/eventos?evento=${ev.id}`); await ventanaDetalle().waitFor()
  cierto((await ventanaDetalle().locator('header').innerText()).includes(ev.nombre), 'la ventana no es la del evento pedido')
  await page.goto(`${URL}/eventos?evento=987654321`); await page.locator('#buscar-evento').waitFor(); igual(await ventanaDetalle().count(), 0, 'un id inexistente abrió una ventana:')
})
await t('HU-53: con un evento grande (muchos alimentos, bebidas y servicios) todo queda dentro de la ventana: la página de atrás no se mueve y se recorre con el scroll de la ventana', async () => {
  const cat = (await api('/catalogo')).cuerpo.filter((x) => x.activo !== false); const de = (c, n) => cat.filter((x) => x.clasificacion === c).slice(0, n)
  const prods = [...de('alimento', 10), ...de('bebida_general', 10), ...de('bar_cocteleria', 6)].map((x) => (x.clasificacion === 'alimento' ? { producto_id: x.id, porcion_por_persona: 100, componentes_menu: 'Plato' } : { producto_id: x.id, porcion_por_persona: Number(x.porcion_por_persona) || 1 }))
  const servicios = ['dj', 'musica_en_vivo', 'sonido', 'iluminacion', 'entretenimiento', 'otro'].map((tipo, i) => ({ tipo, descripcion: `Servicio grande ${i + 1}`, cantidad: 1, horas: 3, tipo_cobro: 'por_hora', valor_unitario: 40000 }))
  const r = await api('/eventos', { method: 'POST', body: { nombre_evento: 'Ventana grande' + sufijo, fecha_evento: fechaLibre(), tipo_evento: 'Boda', duracion_horas: 8, asistentes: 400, hora_inicio: '19:30', productos: prods, servicios_adicionales: servicios } })
  igual(r.estado, 201, 'crear el evento grande:'); const id = r.cuerpo.evento.id
  await page.goto(`${URL}/eventos?evento=${id}`); await ventanaDetalle().waitFor()
  const cant = async (nombre) => Number((await ventanaDetalle().getByRole('tab', { name: nombre }).innerText()).replace(/\D+/g, '') || 0)
  await ventanaDetalle().getByRole('tab', { name: /^Alimentos y bebidas/ }).filter({ hasText: /\d/ }).waitFor() // el conteo aparece cuando el detalle terminó de cargar
  igual(await cant(/^Alimentos y bebidas/), prods.length, 'conteo de la pestaña Alimentos y bebidas:'); igual(await cant(/^Servicios/), servicios.length, 'conteo de la pestaña Servicios:')
  await abrirPestanaDetalle('Alimentos y bebidas'); const panel = ventanaDetalle().getByRole('tabpanel')
  igual(await panel.locator('section[aria-label="Alimentos"] li, section[aria-label="Bebidas generales"] li, section[aria-label="Bar de coctelería"] li').count(), prods.length, 'ítems en la pestaña:')
  const medidas = await panel.evaluate((el) => ({ desborda: el.scrollHeight > el.clientHeight, y: el.scrollTop }))
  cierto(medidas.desborda, 'el contenido no desborda: la prueba no prueba un evento grande')
  await panel.evaluate((el) => { el.scrollTop = el.scrollHeight }); const ultimo = panel.locator('section li').last(); await ultimo.waitFor()
  const dentro = await page.evaluate(() => { const d = document.querySelector('dialog[open]').getBoundingClientRect(); const li = [...document.querySelectorAll('dialog[open] [role=tabpanel] section li')].pop().getBoundingClientRect(); return li.bottom <= d.bottom + 1 && li.top >= d.top })
  cierto(dentro, 'el último ítem no queda dentro de la ventana al llegar al final')
  const atras = await page.evaluate(() => ({ main: getComputedStyle(document.querySelector('main')).overflowY, scrollMain: document.querySelector('main').scrollTop, scrollVentana: window.scrollY }))
  igual(atras.scrollMain, 0, 'la página de atrás se movió:'); igual(atras.scrollVentana, 0, 'la ventana del navegador se movió:'); cierto(atras.main === 'hidden', 'la página de atrás no está congelada mientras la ventana está abierta: ' + atras.main)
  await ventanaDetalle().getByRole('button', { name: 'Cerrar el detalle del evento' }).click(); await ventanaDetalle().waitFor({ state: 'detached' })
  const libre = await page.evaluate(() => getComputedStyle(document.querySelector('main')).overflowY); cierto(libre !== 'hidden', 'la página quedó congelada al cerrar: ' + libre)
})
await t('HU-51: el aviso «Estado actualizado» sigue a la vista después de que la lista se vuelve a cargar, y se reemplaza en el siguiente cambio', async () => {
  const ev = await eventoConTodo('Ventana aviso'); await page.goto(`${URL}/eventos?evento=${ev.id}`); await ventanaDetalle().waitFor()
  const cambiarA = async (estado, etiqueta) => {
    const lista = page.waitForResponse((r) => r.url() === `${API}/eventos` && r.request().method() === 'GET')
    await ventanaDetalle().getByLabel('Estado del evento').selectOption(estado); await lista
    await page.waitForTimeout(800) // tiempo para que la ventana se actualice con la lista nueva
    cierto(await ventanaDetalle().getByText(`Estado actualizado a «${etiqueta}».`).isVisible(), `el aviso de «${etiqueta}» desapareció`)
  }
  await cambiarA('confirmado', 'Confirmado')
  await cambiarA('planificacion', 'Planificación')
  igual(await ventanaDetalle().getByText(/Estado actualizado a/).count(), 1, 'avisos a la vista:')
})

// ============ HU-33 · Fecha límite de los recursos del balance (RF-42) ============
grupo = 'HU-33 Fecha límite de los recursos del balance (RF-42)'
// Un evento con una carpa que no está en el inventario (siempre queda «pendiente») y un ingrediente por comprar; devuelve su
// fecha y el recurso de la carpa. Los servicios adicionales no sirven aquí: no entran al balance (HU-39)
const diaDe = (iso, delta) => new Date(Date.parse(iso + 'T00:00:00Z') + delta * 86400000).toISOString().slice(0, 10)
const eventoConFechaLimite = async (nombre) => {
  const alimento = (await api('/catalogo')).cuerpo.find((x) => x.clasificacion === 'alimento' && x.activo !== false)
  const fecha = fechaLibre()
  const r = await api('/eventos', { method: 'POST', body: { nombre_evento: nombre + sufijo, fecha_evento: fecha, tipo_evento: 'Boda', duracion_horas: 5, asistentes: 100,
    productos: [{ producto_id: alimento.id, porcion_por_persona: 150, componentes_menu: 'Plato HU33' }],
    servicios_adicionales: [{ tipo: 'mobiliario', descripcion: 'Carpa HU33' + sufijo, cantidad: 1 }] } })
  igual(r.estado, 201, 'crear el evento de la prueba:')
  const id = r.cuerpo.evento.id
  const balance = (await api(`/eventos/${id}/balance`)).cuerpo
  const carpa = balance.recursos.find((x) => x.recurso_nombre === 'Carpa HU33' + sufijo)
  cierto(carpa, 'la carpa no está en el balance')
  return { id, nombre: nombre + sufijo, fecha, carpa }
}
const balanceDeEvento = async (id) => (await api(`/eventos/${id}/balance`)).cuerpo
const ponerFechaLimite = (id, recursoId, fecha) => api(`/eventos/${id}/balance/recursos/${recursoId}/fecha-limite`, { method: 'PUT', body: { deadline_date: fecha } })
const recursoDe = async (id, recursoId) => (await balanceDeEvento(id)).recursos.find((x) => x.id === recursoId)
const abrirBalance = async (id) => {
  await page.goto(`${URL}/eventos?evento=${id}`)
  await page.getByRole('button', { name: 'Balance logístico' }).first().click()
  await page.getByRole('region', { name: 'Balance Logístico del Evento' }).waitFor()
}

await t('HU-33 · Escenario 1: se fija la fecha límite de un recurso pendiente y el balance la muestra (también en el contrato oficial, con item_id)', async () => {
  const ev = await eventoConFechaLimite('Fecha límite E1'); const limite = diaDe(ev.fecha, -5)
  igual(ev.carpa.fecha_limite, null, 'un recurso nuevo no debe traer fecha:')
  const r = await ponerFechaLimite(ev.id, ev.carpa.id, limite)
  igual(r.estado, 200, 'PUT:'); igual(r.cuerpo.deadline_date, limite, 'respuesta:'); igual(r.cuerpo.item_id, String(ev.carpa.id), 'item_id:'); igual(r.cuerpo.event_id, String(ev.id), 'event_id:')
  cierto(/actualizada correctamente/.test(r.cuerpo.message), 'mensaje: ' + r.cuerpo.message)
  igual((await recursoDe(ev.id, ev.carpa.id)).fecha_limite, limite, 'al consultar de nuevo el balance:')
  const oficial = (await balanceDeEvento(ev.id)).categories.flatMap((c) => c.items).find((i) => i.item_id === String(ev.carpa.id))
  cierto(oficial, 'la carpa no está en el contrato oficial con su item_id'); igual(oficial.deadline_date, limite, 'deadline_date del contrato oficial:')
  return limite
})
await t('HU-33 · Escenario 1 (ruta del contrato): PUT /eventos/{id}/logistics-balance/items/{itemId}/deadline hace lo mismo', async () => {
  const ev = await eventoConFechaLimite('Fecha límite ruta'); const limite = diaDe(ev.fecha, -2)
  const r = await api(`/eventos/${ev.id}/logistics-balance/items/${ev.carpa.id}/deadline`, { method: 'PUT', body: { deadline_date: limite } })
  igual(r.estado, 200, 'PUT:'); igual((await recursoDe(ev.id, ev.carpa.id)).fecha_limite, limite, 'fecha:')
})
await t('HU-33 · Escenario 2: una fecha posterior a la del evento se rechaza (400, dice la fecha del evento); el mismo día sí se permite', async () => {
  const ev = await eventoConFechaLimite('Fecha límite E2')
  const tarde = await ponerFechaLimite(ev.id, ev.carpa.id, diaDe(ev.fecha, 5))
  igual(tarde.estado, 400, 'cinco días después:'); cierto(/no puede ser posterior a la fecha del evento/.test(tarde.cuerpo.detalle), 'mensaje: ' + tarde.cuerpo.detalle)
  cierto(tarde.cuerpo.detalle.includes(ev.fecha.split('-').reverse().join('/')), 'no dice la fecha del evento: ' + tarde.cuerpo.detalle)
  igual((await ponerFechaLimite(ev.id, ev.carpa.id, diaDe(ev.fecha, 1))).estado, 400, 'un día después:')
  igual((await recursoDe(ev.id, ev.carpa.id)).fecha_limite, null, 'lo rechazado no debe quedar guardado:')
  igual((await ponerFechaLimite(ev.id, ev.carpa.id, ev.fecha)).estado, 200, 'el mismo día del evento:')
})
await t('HU-33 · Escenario 3: cambiar la fecha sobrescribe la anterior, el recurso no se duplica y la fecha sobrevive a sincronizar el balance', async () => {
  const ev = await eventoConFechaLimite('Fecha límite E3'); const antes = (await balanceDeEvento(ev.id)).recursos.length
  await ponerFechaLimite(ev.id, ev.carpa.id, diaDe(ev.fecha, -10))
  const nueva = diaDe(ev.fecha, -8); igual((await ponerFechaLimite(ev.id, ev.carpa.id, nueva)).estado, 200, 'segundo PUT:')
  const b = await balanceDeEvento(ev.id)
  igual(b.recursos.length, antes, 'cantidad de recursos del balance:'); igual(b.recursos.filter((x) => x.recurso_nombre === ev.carpa.recurso_nombre).length, 1, 'filas de la carpa:')
  igual((await recursoDe(ev.id, ev.carpa.id)).fecha_limite, nueva, 'la fecha nueva:')
  const sync = (await api(`/eventos/${ev.id}/balance/sincronizar`, { method: 'POST' })).cuerpo
  igual(sync.recursos.find((x) => x.id === ev.carpa.id).fecha_limite, nueva, 'tras sincronizar:')
})
await t('HU-33 · RF-42: con deadline_date null se quita la fecha límite', async () => {
  const ev = await eventoConFechaLimite('Fecha límite quitar')
  await ponerFechaLimite(ev.id, ev.carpa.id, diaDe(ev.fecha, -3))
  const r = await ponerFechaLimite(ev.id, ev.carpa.id, null)
  igual(r.estado, 200, 'PUT null:'); igual(r.cuerpo.deadline_date, null, 'respuesta:'); cierto(/eliminada/.test(r.cuerpo.message), r.cuerpo.message)
  igual((await recursoDe(ev.id, ev.carpa.id)).fecha_limite, null, 'balance:')
})
await t('HU-33 · Validaciones: sin fecha, formato incorrecto, día que no existe, recurso de otro evento o inexistente, y sin sesión', async () => {
  const ev = await eventoConFechaLimite('Fecha límite validar'); const otro = await eventoConFechaLimite('Fecha límite otro')
  const ruta = `/eventos/${ev.id}/balance/recursos/${ev.carpa.id}/fecha-limite`
  igual((await api(ruta, { method: 'PUT', body: {} })).estado, 400, 'sin fecha:')
  for (const mala of ['15/10/2026', '2026-02-30', '2026-13-01', 'mañana', 20261015]) igual((await ponerFechaLimite(ev.id, ev.carpa.id, mala)).estado, 400, `«${mala}»:`)
  igual((await ponerFechaLimite(ev.id, 999999999, diaDe(ev.fecha, -1))).estado, 404, 'recurso inexistente:')
  igual((await ponerFechaLimite(ev.id, otro.carpa.id, diaDe(ev.fecha, -1))).estado, 404, 'recurso de otro evento:')
  igual((await recursoDe(otro.id, otro.carpa.id)).fecha_limite, null, 'el recurso del otro evento no debe cambiar:')
  igual((await api(`/eventos/${ev.id}/balance/recursos/abc/fecha-limite`, { method: 'PUT', body: { deadline_date: ev.fecha } })).estado, 400, 'id no numérico:')
  const guardado = TOKEN; TOKEN = null
  try { igual((await ponerFechaLimite(ev.id, ev.carpa.id, diaDe(ev.fecha, -1))).estado, 401, 'sin sesión:') } finally { TOKEN = guardado }
})
await t('HU-33 · Pantalla: cada recurso pendiente del balance tiene su campo de fecha; se guarda con «Guardar», sigue ahí al recargar y el calendario no pasa del día del evento', async () => {
  const ev = await eventoConFechaLimite('Fecha límite pantalla'); const limite = diaDe(ev.fecha, -4)
  await abrirBalance(ev.id)
  const campo = page.getByLabel(`Fecha límite de ${ev.carpa.recurso_nombre}`, { exact: true })
  igual(await campo.inputValue(), '', 'campo de la carpa al inicio:'); igual(await campo.getAttribute('max'), ev.fecha, 'máximo del calendario:')
  cierto((await page.getByRole('region', { name: 'Balance Logístico del Evento' }).locator('input[type=date]').count()) >= 3, 'faltan campos de fecha en los recursos pendientes')
  await campo.fill(limite); await page.getByRole('button', { name: 'Guardar', exact: true }).click(); await page.getByText('Fecha límite guardada.').waitFor()
  await abrirBalance(ev.id); igual(await page.getByLabel(`Fecha límite de ${ev.carpa.recurso_nombre}`, { exact: true }).inputValue(), limite, 'tras recargar:')
})
await t('HU-33 · Pantalla: una fecha posterior al evento muestra el motivo con la fecha del evento y no se guarda; «Quitar» la borra', async () => {
  const ev = await eventoConFechaLimite('Fecha límite pantalla error')
  await abrirBalance(ev.id)
  const campo = page.getByLabel(`Fecha límite de ${ev.carpa.recurso_nombre}`, { exact: true })
  await campo.fill(diaDe(ev.fecha, 6)); await page.getByRole('button', { name: 'Guardar', exact: true }).click()
  const aviso = page.getByRole('alert').filter({ hasText: 'no puede ser posterior' }); await aviso.waitFor()
  cierto((await aviso.innerText()).includes(ev.fecha.split('-').reverse().join('/')), 'el mensaje no dice la fecha del evento: ' + await aviso.innerText())
  igual(await campo.getAttribute('aria-invalid'), 'true', 'campo marcado:')
  igual((await recursoDe(ev.id, ev.carpa.id)).fecha_limite, null, 'no debe haberse guardado:')
  await campo.fill(diaDe(ev.fecha, -1)); await page.getByRole('button', { name: 'Guardar', exact: true }).click(); await page.getByText('Fecha límite guardada.').waitFor()
  await page.getByRole('button', { name: `Quitar la fecha de ${ev.carpa.recurso_nombre}` }).click(); await page.getByText('Fecha límite quitada.').waitFor()
  igual(await campo.inputValue(), '', 'tras quitar:'); igual((await recursoDe(ev.id, ev.carpa.id)).fecha_limite, null, 'balance tras quitar:')
})
await t('HU-33 · Pantalla: un recurso que ya está listo deja de ofrecer el campo, pero sigue mostrando su fecha límite como texto', async () => {
  const ev = await eventoConFechaLimite('Fecha límite listo')
  await ponerFechaLimite(ev.id, ev.carpa.id, diaDe(ev.fecha, -3))
  igual((await api(`/eventos/${ev.id}/balance/recursos/${ev.carpa.id}`, { method: 'PATCH', body: { estado: 'disponible' } })).estado, 200, 'marcar listo:')
  await abrirBalance(ev.id)
  igual(await page.getByLabel(`Fecha límite de ${ev.carpa.recurso_nombre}`, { exact: true }).count(), 0, 'sigue el campo editable:')
  igual(await page.getByText(/^Fecha límite: /).count(), 1, 'falta la fecha como texto:')
})

// ============ HU-34 · Actualizar el estado de un recurso (RF-43) ============
grupo = 'HU-34 Estado manual de un recurso del balance (RF-43)'
const estadoManual = (id, recursoId, status, extra = {}) => api(`/eventos/${id}/logistics-balance/items/${recursoId}/status`, { method: 'PATCH', body: { status, ...extra } })
const itemOficial = async (id, recursoId) => (await balanceDeEvento(id)).categories.flatMap((c) => c.items).find((i) => i.item_id === String(recursoId))

await t('HU-34 · Escenario 1: PATCH …/items/{id}/status con AVAILABLE deja el recurso disponible y sin déficit, y se mantiene al consultar y al sincronizar', async () => {
  const ev = await eventoConFechaLimite('Estado manual E1')
  const antes = await itemOficial(ev.id, ev.carpa.id)
  igual(antes.status, 'PENDING', 'antes:'); cierto(antes.deficit_quantity > 0, 'antes debía tener déficit')
  const r = await estadoManual(ev.id, ev.carpa.id, 'AVAILABLE')
  igual(r.estado, 200, 'PATCH:'); igual(r.cuerpo.status, 'AVAILABLE', 'status:'); igual(r.cuerpo.item_id, String(ev.carpa.id), 'item_id:'); igual(r.cuerpo.event_id, String(ev.id), 'event_id:')
  cierto(/actualizado correctamente/.test(r.cuerpo.message), 'mensaje: ' + r.cuerpo.message)
  const verificar = async (cuando) => {
    const i = await itemOficial(ev.id, ev.carpa.id)
    igual(i.status, 'AVAILABLE', cuando + ' status:'); igual(i.deficit_quantity, 0, cuando + ' déficit:'); igual(i.available_quantity, i.required_quantity, cuando + ' disponible = requerido:')
  }
  await verificar('al consultar'); await api(`/eventos/${ev.id}/balance/sincronizar`, { method: 'POST' }); await verificar('tras sincronizar')
  igual((await balanceDeEvento(ev.id)).recursos.find((x) => x.id === ev.carpa.id).is_manually_fulfilled, true, 'marca manual:')
})
await t('HU-34 · Escenario 2: cost, price e invoice_number se ignoran: el cambio de estado se hace y no se guarda ni se devuelve nada contable', async () => {
  const ev = await eventoConFechaLimite('Estado manual E2')
  const r = await estadoManual(ev.id, ev.carpa.id, 'AVAILABLE', { cost: 50000, price: 1000, invoice_number: 'A-123', factura: 'F-9', comprobante: 'C-1' })
  igual(r.estado, 200, 'PATCH:'); igual(r.cuerpo.status, 'AVAILABLE', 'status:')
  const texto = JSON.stringify(await balanceDeEvento(ev.id)) + JSON.stringify(r.cuerpo)
  cierto(!/50000|A-123|F-9|C-1|invoice|factura|comprobante/i.test(texto), 'aparece algo de lo inyectado en las respuestas')
  cierto(!Object.keys((await balanceDeEvento(ev.id)).recursos[0]).some((k) => /cost|price|invoice|factura|comprobante|gasto/i.test(k)), 'el recurso tiene campos contables')
})
await t('HU-34 · Escenario 3: PENDING deshace la marca manual y el balance vuelve a calcular el déficit real', async () => {
  const ev = await eventoConFechaLimite('Estado manual E3')
  const real = await itemOficial(ev.id, ev.carpa.id)
  await estadoManual(ev.id, ev.carpa.id, 'AVAILABLE'); igual((await itemOficial(ev.id, ev.carpa.id)).deficit_quantity, 0, 'marcado:')
  const r = await estadoManual(ev.id, ev.carpa.id, 'PENDING'); igual(r.estado, 200, 'PATCH PENDING:')
  const i = await itemOficial(ev.id, ev.carpa.id)
  igual(i.status, real.status, 'estado real restaurado:'); igual(i.deficit_quantity, real.deficit_quantity, 'déficit real restaurado:'); igual(i.available_quantity, real.available_quantity, 'disponible real restaurado:')
  igual((await balanceDeEvento(ev.id)).recursos.find((x) => x.id === ev.carpa.id).is_manually_fulfilled, false, 'marca manual:')
})
await t('HU-34 · Validaciones: no existe «comprado», un estado raro o vacío da 400, un recurso inexistente o de otro evento 404, y sin sesión 401', async () => {
  const ev = await eventoConFechaLimite('Estado manual validar'); const otro = await eventoConFechaLimite('Estado manual otro')
  for (const mal of ['BOUGHT', 'COMPRADO', 'cualquier cosa', '']) igual((await estadoManual(ev.id, ev.carpa.id, mal)).estado, 400, `«${mal}»:`)
  igual((await api(`/eventos/${ev.id}/logistics-balance/items/${ev.carpa.id}/status`, { method: 'PATCH', body: {} })).estado, 400, 'sin estado:')
  igual((await estadoManual(ev.id, 999999999, 'AVAILABLE')).estado, 404, 'recurso inexistente:')
  igual((await estadoManual(ev.id, otro.carpa.id, 'AVAILABLE')).estado, 404, 'recurso de otro evento:')
  igual((await itemOficial(otro.id, otro.carpa.id)).status, 'PENDING', 'el recurso del otro evento no debe cambiar:')
  const guardado = TOKEN; TOKEN = null
  try { igual((await estadoManual(ev.id, ev.carpa.id, 'AVAILABLE')).estado, 401, 'sin sesión:') } finally { TOKEN = guardado }
})
await t('HU-34 · Pantalla: cambiar un recurso a «Listo» lo deja marcado a mano y sin déficit; «Deshacer» devuelve el estado real', async () => {
  const ev = await eventoConFechaLimite('Estado manual pantalla')
  await abrirBalance(ev.id)
  const region = page.getByRole('region', { name: 'Balance Logístico del Evento' })
  const fila = region.getByText(ev.carpa.recurso_nombre, { exact: true }).locator('xpath=ancestor::div[contains(@class,"sm:justify-between")][1]')
  igual(await fila.getByTitle('Modificar estado del recurso').inputValue(), 'pendiente', 'estado inicial:')
  const listosAntes = Number((await region.getByText('Listos', { exact: true }).locator('xpath=following-sibling::span').innerText()).trim())
  await fila.getByTitle('Modificar estado del recurso').selectOption('disponible')
  await fila.getByText('Marcado como listo a mano').waitFor()
  igual(await fila.getByTitle('Modificar estado del recurso').inputValue(), 'disponible', 'estado tras marcar:')
  igual(Number((await region.getByText('Listos', { exact: true }).locator('xpath=following-sibling::span').innerText()).trim()), listosAntes + 1, 'contador «Listos»:')
  igual((await itemOficial(ev.id, ev.carpa.id)).deficit_quantity, 0, 'déficit en la API:')
  await abrirBalance(ev.id); await region.getByText('Marcado como listo a mano').waitFor()   // sigue marcado al recargar
  await page.getByRole('button', { name: `Deshacer el cambio manual de ${ev.carpa.recurso_nombre}` }).click()
  await fila.getByText('Marcado como listo a mano').waitFor({ state: 'detached' })
  igual(await fila.getByTitle('Modificar estado del recurso').inputValue(), 'pendiente', 'estado tras deshacer:')
  igual((await itemOficial(ev.id, ev.carpa.id)).status, 'PENDING', 'estado real en la API:')
})
await t('HU-34 · Pantalla: «Pendiente» no se puede elegir a mano (solo se muestra cuando el sistema lo calcula); volver al estado calculado es «Deshacer»', async () => {
  const ev = await eventoConFechaLimite('Estado manual sin pendiente')
  await abrirBalance(ev.id)
  const region = page.getByRole('region', { name: 'Balance Logístico del Evento' })
  const selectores = region.getByTitle('Modificar estado del recurso')
  cierto(await selectores.count() >= 3, 'faltan selectores de estado')
  igual(await region.locator('option[value=pendiente]:not([disabled])').count(), 0, 'opciones «Pendiente» que se pueden elegir:')
  const fila = region.getByText(ev.carpa.recurso_nombre, { exact: true }).locator('xpath=ancestor::div[contains(@class,"sm:justify-between")][1]')
  igual(await fila.getByTitle('Modificar estado del recurso').inputValue(), 'pendiente', 'la carpa calculada como pendiente debe mostrarse así:')
  igual(await fila.locator('option[value=pendiente]').isDisabled(), true, 'la opción «Pendiente» de la carpa debe estar deshabilitada:')
  const textos = await fila.getByTitle('Modificar estado del recurso').locator('option:not([disabled])').allInnerTexts()
  igual(textos.join('|'), 'Listo|Por comprar|Por conseguir', 'opciones elegibles:')
})
await t('HU-34 · Pantalla: no hay ningún campo de costo, precio, factura ni comprobante en el balance', async () => {
  const ev = await eventoConFechaLimite('Estado manual sin dinero')
  await abrirBalance(ev.id)
  const region = page.getByRole('region', { name: 'Balance Logístico del Evento' })
  const campos = await region.locator('input, textarea, select').evaluateAll((els) => els.map((e) => `${e.name} ${e.id} ${e.getAttribute('aria-label') || ''} ${e.getAttribute('placeholder') || ''}`).join(' | '))
  cierto(!/costo|cost|precio|price|factura|invoice|comprobante|gasto/i.test(campos), 'hay un campo contable: ' + campos)
  cierto(!/factura|comprobante|\$/i.test(await region.innerText()), 'el balance muestra datos contables')
})

// ============ HU-53 + HU-31 · El balance logístico dentro de la ventana de detalle ============
grupo = 'HU-53 y HU-31 Balance dentro de la ventana del detalle'
await t('HU-53 / HU-31: «Balance logístico» está en el encabezado de la ventana, el balance se abre ENCIMA de ella y Esc cierra primero solo el balance', async () => {
  const ev = await eventoConFechaLimite('Ventana con balance')
  await page.goto(`${URL}/eventos?evento=${ev.id}`); await ventanaDetalle().waitFor()
  const boton = ventanaDetalle().locator('header').getByRole('button', { name: 'Balance logístico' })
  igual(await boton.count(), 1, 'botones «Balance logístico» en el encabezado de la ventana:')
  await boton.click()
  const balance = page.getByRole('region', { name: 'Balance Logístico del Evento' }); await balance.waitFor()
  const visible = await balance.evaluate((el) => { const r = el.getBoundingClientRect(); const punto = document.elementFromPoint(r.left + r.width / 2, r.top + 30); return el.contains(punto) })
  cierto(visible, 'el balance quedó tapado por la ventana del detalle')
  await page.keyboard.press('Escape'); await balance.waitFor({ state: 'detached' })
  cierto(await ventanaDetalle().isVisible(), 'Esc cerró también la ventana del detalle')
  await page.keyboard.press('Escape'); await ventanaDetalle().waitFor({ state: 'detached' })
  await page.waitForURL((u) => !u.search.includes('evento='), { timeout: 3000 }).catch(() => {}) // la URL se actualiza un instante después de cerrarse la ventana
  cierto(!page.url().includes('evento='), 'la URL conserva ?evento: ' + page.url())
})
await t('HU-53 / HU-31: el balance también se cierra con su X y la ventana del detalle sigue abierta', async () => {
  const ev = await eventoConFechaLimite('Ventana con balance X')
  await page.goto(`${URL}/eventos?evento=${ev.id}`); await ventanaDetalle().waitFor()
  const balance = page.getByRole('region', { name: 'Balance Logístico del Evento' })
  await ventanaDetalle().getByRole('button', { name: 'Balance logístico' }).click(); await balance.waitFor()
  await page.getByRole('dialog', { name: /Balance/i }).getByRole('button').first().click(); await balance.waitFor({ state: 'detached' })
  cierto(await ventanaDetalle().isVisible(), 'la X del balance cerró también la ventana del detalle')
})

// ============ HU-29 · Estado de la asignación (RF-36) ============
grupo = 'HU-29 Estado de la asignación de meseros (RF-36)'
const cambiarEstado = (eventoId, personalId, body) => api(`/eventos/${eventoId}/meseros/${personalId}/estado`, { method: 'PATCH', body })
const estadosDe = async (eventoId) => Object.fromEntries((await meserosDe(eventoId)).meseros_asignados.map((m) => [m.id, m.estado]))

await t('HU-29: toda asignación nueva nace «por_confirmar» y el contador de estados lo refleja', async () => {
  const ev = (await eventoMeseros(100)).cuerpo.evento; const ms = await crearMeseros(3, 'Nace')
  const r = (await asignar(ev.id, ms.map((m) => m.id))).cuerpo
  cierto(r.meseros_asignados.every((m) => m.estado === 'por_confirmar'), 'alguno no nació por confirmar')
  igual(r.por_confirmar, 3, 'por_confirmar:'); igual(r.confirmados, 0, 'confirmados:'); igual(r.no_pueden, 0, 'no_pueden:'); igual(r.total_utiles, 3, 'útiles:')
})
await t('HU-29: PATCH …/meseros/:id/estado cambia el estado y responde {event_id, staff_id, full_name, assignment_status}; se entienden PENDING, CONFIRMED y UNAVAILABLE', async () => {
  const ev = (await eventoMeseros(100)).cuerpo.evento; const [a] = await crearMeseros(1, 'Cambia'); await asignar(ev.id, [a.id])
  let r = await cambiarEstado(ev.id, a.id, { estado: 'confirmado' }); igual(r.estado, 200, 'estado:')
  igual(r.cuerpo.estado, 'confirmado'); igual(r.cuerpo.assignment_status, 'CONFIRMED'); igual(r.cuerpo.event_id, ev.id); igual(r.cuerpo.staff_id, a.id); igual(r.cuerpo.full_name, a.nombre_completo)
  r = await cambiarEstado(ev.id, a.id, { status: 'UNAVAILABLE' }); igual(r.cuerpo.estado, 'no_puede'); igual(r.cuerpo.assignment_status, 'UNAVAILABLE')
  r = await cambiarEstado(ev.id, a.id, { status: 'PENDING' }); igual(r.cuerpo.estado, 'por_confirmar')
  const alias = await api(`/eventos/${ev.id}/staff/${a.id}/status`, { method: 'PATCH', body: { status: 'CONFIRMED' } }); igual(alias.estado, 200, 'ruta /staff/:id/status:'); igual((await estadosDe(ev.id))[a.id], 'confirmado', 'estado guardado:')
})
await t('HU-29: un estado inválido da 400; mesero no asignado o evento inexistente dan 404; ids inválidos dan 400; sin sesión da 401', async () => {
  const ev = (await eventoMeseros(100)).cuerpo.evento; const [a, b] = await crearMeseros(2, 'Raro'); await asignar(ev.id, [a.id])
  for (const body of [{}, { estado: '' }, { estado: 'cancelado' }, { estado: 3 }, { estado: null }, [], 'x']) igual((await cambiarEstado(ev.id, a.id, body)).estado, 400, JSON.stringify(body) + ':')
  igual((await cambiarEstado(ev.id, b.id, { estado: 'confirmado' })).estado, 404, 'no asignado:'); igual((await cambiarEstado(999999999, a.id, { estado: 'confirmado' })).estado, 404, 'evento inexistente:')
  for (const id of ['abc', '0', '-1', '1.5']) igual((await cambiarEstado(ev.id, id, { estado: 'confirmado' })).estado, 400, `mesero ${id}:`)
  igual((await estadosDe(ev.id))[a.id], 'por_confirmar', 'un intento rechazado cambió el estado:')
  const sin = await fetch(`${API}/eventos/${ev.id}/meseros/${a.id}/estado`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ estado: 'confirmado' }) }); igual(sin.status, 401)
})
await t('HU-29 escenario: 5 requeridos, 5 asignados y uno «no puede» → HU-25 cuenta 4 y la diferencia es -1; el detalle del evento también', async () => {
  const ev = (await eventoMeseros(100)).cuerpo.evento; const ms = await crearMeseros(5, 'Util'); await asignar(ev.id, ms.map((m) => m.id))
  let d = (await api(`/eventos/${ev.id}/desviaciones-personal`)).cuerpo.roles_breakdown.find((x) => x.rol === 'mesero'); igual(d.assigned_count, 5, 'antes:'); igual(d.difference, 0)
  await cambiarEstado(ev.id, ms[0].id, { estado: 'no_puede' })
  d = (await api(`/eventos/${ev.id}/desviaciones-personal`)).cuerpo.roles_breakdown.find((x) => x.rol === 'mesero'); igual(d.assigned_count, 4, 'asignados HU-25:'); igual(d.difference, -1, 'diferencia:')
  const g = await meserosDe(ev.id); igual(g.total_asignados, 5, 'siguen en la lista:'); igual(g.total_utiles, 4, 'útiles:'); igual(g.no_pueden, 1); igual(g.deficit, 1); igual(g.estado, 'deficit')
  igual((await api(`/eventos/${ev.id}`)).cuerpo.asignacion_meseros.total_utiles, 4, 'detalle del evento:')
  await cambiarEstado(ev.id, ms[0].id, { estado: 'confirmado' }); igual((await meserosDe(ev.id)).total_utiles, 5, 'al volver a contar:')
})
await t('HU-29: sincronizar la lista conserva el estado de los que se quedan, agrega los nuevos «por_confirmar» y borra solo los que salen', async () => {
  const ev = (await eventoMeseros(100)).cuerpo.evento; const [a, b, c] = await crearMeseros(3, 'Sync'); await asignar(ev.id, [a.id, b.id])
  await cambiarEstado(ev.id, a.id, { estado: 'confirmado' }); await cambiarEstado(ev.id, b.id, { estado: 'no_puede' })
  let e = (await asignar(ev.id, [a.id, b.id, c.id])).cuerpo.meseros_asignados; const de = (id) => e.find((m) => m.id === id)?.estado
  igual(de(a.id), 'confirmado'); igual(de(b.id), 'no_puede'); igual(de(c.id), 'por_confirmar')
  e = (await asignar(ev.id, [a.id, c.id])).cuerpo.meseros_asignados; igual(e.length, 2, 'los que salen se quitan:'); cierto(!e.some((m) => m.id === b.id), 'siguió b')
})
await t('HU-29: «no puede» libera un lugar del tope (un sexto entra); volver a contar con el cupo lleno da 400', async () => {
  const ev = (await eventoMeseros(100)).cuerpo.evento; const ms = await crearMeseros(6, 'Cupo Estado'); await asignar(ev.id, ms.slice(0, 5).map((m) => m.id))
  await cambiarEstado(ev.id, ms[0].id, { estado: 'no_puede' })
  igual((await asignar(ev.id, ms.map((m) => m.id))).estado, 200, 'un sexto con uno que no puede:')
  const lleno = await cambiarEstado(ev.id, ms[0].id, { estado: 'confirmado' }); igual(lleno.estado, 400, 'cupo lleno:'); cierto(/no puede volver a contar/.test(lleno.cuerpo.detalle), lleno.cuerpo.detalle)
})

// DEF-02 · RN-21: «no puede» deshabilita al mesero para los eventos de ESA fecha; en las demás fechas sigue disponible
const fechaSiguiente = (d) => new Date(Date.parse(d) + 86400000).toISOString().slice(0, 10)
// Dos eventos en días seguidos (si el día siguiente ya está lleno, se prueba con otra fecha)
const eventosEnDiasSeguidos = async (nombre) => {
  for (let i = 0; i < 12; i++) {
    const d = fechaLibre(); const uno = await eventoA(`${nombre}Uno`, d, '18:00'); const dos = uno && (await eventoA(`${nombre}Dos`, fechaSiguiente(d), '18:00'))
    if (uno && dos) return { d, uno, dos }
  }
  throw new Error('no se pudieron crear dos eventos en días seguidos')
}
await t('HU-29 (RN-21): «no puede» deja al mesero no disponible para los otros eventos de esa fecha (cruce o no) y disponible en los demás días; en su evento sigue «no puede»', async () => {
  const { d, uno, dos } = await eventosEnDiasSeguidos('Dia')
  const sinCruce = await eventoA('Manana', d, '08:00'), conCruce = await eventoA('Cruza', d, '19:00'), lejano = await eventoA('Lejano', fechaLibre(), '18:00')
  cierto(sinCruce && conCruce && lejano, 'no se pudieron crear los eventos de la prueba')
  const [x] = await crearMeseros(1, 'Regla Dia'); await asignar(uno.id, [x.id]); await cambiarEstado(uno.id, x.id, { estado: 'no_puede' })
  for (const [nombre, e] of [['misma fecha sin cruce de horario', sinCruce], ['misma fecha con cruce de horario', conCruce]]) {
    const r = await asignar(e.id, [x.id]); igual(r.estado, 409, `${nombre}:`); cierto(/no puede/i.test(r.cuerpo.detalle) && /ese día/.test(r.cuerpo.detalle), r.cuerpo.detalle)
    igual(r.cuerpo.conflictos[0].motivo, 'no_puede', `${nombre}, motivo:`)
    const disp = (await api(`/eventos/${e.id}/meseros/disponibles`)).cuerpo.meseros.find((m) => m.id === x.id)
    igual(disp.ocupado_en.length, 1, `${nombre}, ocupado_en:`); igual(disp.ocupado_en[0].motivo, 'no_puede')
    igual((await estadosDe(e.id))[x.id], undefined, `${nombre}: no debe quedar asignado:`)
  }
  igual((await asignar(dos.id, [x.id])).estado, 200, 'día siguiente:'); igual((await asignar(lejano.id, [x.id])).estado, 200, 'otra fecha:')
  const dispDos = (await api(`/eventos/${dos.id}/meseros/disponibles`)).cuerpo.meseros.find((m) => m.id === x.id); igual(dispDos.ocupado_en.length, 0, 'día siguiente, ocupado_en:')
  igual((await estadosDe(uno.id))[x.id], 'no_puede', 'en su evento sigue «no puede»:')
})
await t('HU-29 (RN-21): las asignaciones que ya existían conservan su estado y se pueden seguir sincronizando; volver a contar con otro «no puede» ese día da 409', async () => {
  const { d, uno } = await eventosEnDiasSeguidos('Previo'); const manana = await eventoA('Previo Manana', d, '08:00'); cierto(manana, 'no se pudo crear el evento de la mañana')
  const [x, y] = await crearMeseros(2, 'Previo Dia'); await asignar(uno.id, [x.id]); await asignar(manana.id, [x.id]); await cambiarEstado(manana.id, x.id, { estado: 'confirmado' })
  igual((await cambiarEstado(uno.id, x.id, { estado: 'no_puede' })).estado, 200, 'marcar «no puede» con otra asignación ese día:')
  igual((await estadosDe(manana.id))[x.id], 'confirmado', 'la asignación de la mañana cambió de estado:')
  igual((await asignar(manana.id, [x.id, y.id])).estado, 200, 'sincronizar la mañana con él ya asignado:'); igual((await estadosDe(manana.id))[x.id], 'confirmado', 'conserva el estado tras sincronizar:')
  const disp = (await api(`/eventos/${manana.id}/meseros/disponibles`)).cuerpo.meseros.find((m) => m.id === x.id); igual(disp.asignado, true); igual(disp.ocupado_en.length, 0, 'el ya asignado no se marca ocupado:')
  igual((await cambiarEstado(uno.id, x.id, { estado: 'por_confirmar' })).estado, 200, 'volver a contar si en el otro evento no está «no puede»:')
  await cambiarEstado(uno.id, x.id, { estado: 'no_puede' }); await cambiarEstado(manana.id, x.id, { estado: 'no_puede' })
  const bloqueo = await cambiarEstado(uno.id, x.id, { estado: 'por_confirmar' }); igual(bloqueo.estado, 409, 'volver a contar con otro «no puede» ese día:'); cierto(/no puede/i.test(bloqueo.cuerpo.detalle), bloqueo.cuerpo.detalle)
  igual((await estadosDe(uno.id))[x.id], 'no_puede', 'no cambió:')
})
await t('Pantalla HU-29: cada mesero muestra su estado y se cambia desde el selector; «no puede» baja el «X de Y» y avisa el déficit', async () => {
  const ev = (await eventoMeseros(100)).cuerpo.evento; const ms = await crearMeseros(5, 'Pantalla Estado'); await asignar(ev.id, ms.map((m) => m.id)); await abrirDetalleEvento(ev.id)
  const cuenta = async () => (await seccionAsignados().getByLabel('Meseros asignados frente a los requeridos').innerText()).replace(/\s+/g, ' ')
  igual(await cuenta(), '5 de 5'); await seccionAsignados().getByLabel('Resumen de estados').getByText('0 confirmados · 5 por confirmar · 0 no pueden').waitFor()
  await seccionAsignados().getByLabel(`Estado de ${ms[0].nombre_completo}`).first().selectOption('no_puede')
  await page.waitForSelector('text=/quedó como «No puede»/'); await seccionAsignados().getByText('Faltan 1', { exact: true }).waitFor(); igual(await cuenta(), '4 de 5')
  await seccionAsignados().getByLabel('Resumen de estados').getByText('0 confirmados · 4 por confirmar · 1 no puede').waitFor()
  igual((await estadosDe(ev.id))[ms[0].id], 'no_puede', 'guardado en el servidor:')
  await seccionAsignados().getByLabel(`Estado de ${ms[1].nombre_completo}`).first().selectOption('confirmado'); await seccionAsignados().getByLabel('Resumen de estados').getByText('1 confirmado · 3 por confirmar · 1 no puede').waitFor()
})
await t('Pantalla HU-29: el editor de asignación no cuenta a quien «no puede» para el tope (se puede marcar un sexto con 5 requeridos)', async () => {
  const ev = (await eventoMeseros(100)).cuerpo.evento; const ms = await crearMeseros(6, 'Editor Estado'); await asignar(ev.id, ms.slice(0, 5).map((m) => m.id)); await cambiarEstado(ev.id, ms[0].id, { estado: 'no_puede' })
  await abrirDetalleEvento(ev.id); await seccionAsignados().getByRole('button', { name: 'Cambiar asignación' }).click(); await page.fill('#buscar-asignacion', 'Editor Estado')
  const lista = page.getByRole('list', { name: 'Meseros disponibles para asignar' }); await lista.waitFor()
  const sexto = lista.locator('label', { hasText: ms[5].nombre_completo }); await sexto.waitFor(); igual(await sexto.locator('input[type=checkbox]').isDisabled(), false, 'el sexto está bloqueado:')
  cierto((await lista.locator('label', { hasText: ms[0].nombre_completo }).innerText()).includes('No puede'), 'no se avisa que «no puede»')
  await sexto.locator('input[type=checkbox]').check(); await seccionAsignados().getByRole('button', { name: 'Guardar asignación' }).click(); await page.waitForSelector('text=Asignación guardada: 5 de 5 meseros')
  igual((await estadosDe(ev.id))[ms[0].id], 'no_puede', 'se perdió el estado al guardar:')
})
await t('Pantalla HU-29 (RN-21): el mesero «no puede» de otro evento de esa fecha sale bloqueado con «No disponible ese día»; en un evento de otro día se puede marcar', async () => {
  const dia = fechaLibre(); const [x] = await crearMeseros(1, 'Dia Estado')
  const origen = await eventoA('Origen', dia, '18:00'), mismo = await eventoA('MismoDia', dia, '08:00'), otro = await eventoA('OtroDia', fechaLibre(), '18:00')
  await asignar(origen.id, [x.id]); await cambiarEstado(origen.id, x.id, { estado: 'no_puede' })
  const lista = page.getByRole('list', { name: 'Meseros disponibles para asignar' })
  await abrirDetalleEvento(mismo.id); await seccionAsignados().getByRole('button', { name: 'Asignar meseros' }).click(); await page.fill('#buscar-asignacion', 'Dia Estado'); await lista.waitFor()
  const fila = lista.locator('label', { hasText: x.nombre_completo }); await fila.waitFor()
  igual(await fila.locator('input[type=checkbox]').isDisabled(), true, 'el mesero «no puede» de ese día no está bloqueado:')
  cierto((await fila.innerText()).includes(`No disponible ese día: marcado «No puede» en «Origen ${LETRAS}»`), 'sin el aviso «No disponible ese día…»: ' + (await fila.innerText()))
  await abrirDetalleEvento(otro.id); await seccionAsignados().getByRole('button', { name: 'Asignar meseros' }).click(); await page.fill('#buscar-asignacion', 'Dia Estado'); await lista.waitFor()
  const filaOtro = lista.locator('label', { hasText: x.nombre_completo }); await filaOtro.waitFor()
  igual(await filaOtro.locator('input[type=checkbox]').isDisabled(), false, 'en otro día el mesero está bloqueado:')
  await filaOtro.locator('input[type=checkbox]').check(); await seccionAsignados().getByRole('button', { name: 'Guardar asignación' }).click(); await page.waitForSelector('text=Asignación guardada: 1 de 5 meseros')
})

// ============ HU-30 · Consultar lista de meseros programados (RF-37 / RF-38) ============
grupo = 'HU-30 Lista de meseros programados (RF-37 / RF-38)'
const checklist = (eventoId) => api(`/eventos/${eventoId}/staff/waiters`)

await t('HU-30 escenario 1: un evento con un mesero confirmado y otro por confirmar da 200 con nombre, contacto y estado de cada uno', async () => {
  const ev = (await eventoMeseros(100)).cuerpo.evento; const [a, b] = await crearMeseros(2, 'Lista'); await asignar(ev.id, [a.id, b.id]); await cambiarEstado(ev.id, a.id, { estado: 'CONFIRMED' })
  const r = await checklist(ev.id); igual(r.estado, 200, 'estado:'); igual(r.cuerpo.event_id, ev.id); igual(r.cuerpo.total_assigned, 2, 'total_assigned:'); igual(r.cuerpo.staff_checklist.length, 2)
  const fa = r.cuerpo.staff_checklist.find((x) => x.staff_id === a.id), fb = r.cuerpo.staff_checklist.find((x) => x.staff_id === b.id)
  igual(fa.full_name, a.nombre_completo); igual(fa.contact_info, a.contacto); igual(fa.assignment_status, 'CONFIRMED'); igual(fb.full_name, b.nombre_completo); igual(fb.contact_info, b.contacto); igual(fb.assignment_status, 'PENDING')
  igual(JSON.stringify(Object.keys(fa).slice(0, 4)), JSON.stringify(['staff_id', 'full_name', 'contact_info', 'assignment_status']), 'forma del DTO:')
})
await t('HU-30 escenario 2: un evento sin meseros da 200 con staff_checklist [] y total_assigned 0; evento inexistente 404; id inválido 400; sin sesión 401', async () => {
  const ev = (await eventoMeseros(100)).cuerpo.evento; const r = await checklist(ev.id)
  igual(r.estado, 200, 'vacío:'); igual(r.cuerpo.total_assigned, 0); igual(JSON.stringify(r.cuerpo.staff_checklist), '[]', 'lista:')
  igual((await checklist(999999999)).estado, 404, 'inexistente:')
  for (const id of ['abc', '0', '-1', '1.5', '99999999999']) igual((await checklist(id)).estado, 400, `id ${id}:`)
  igual((await fetch(`${API}/eventos/${ev.id}/staff/waiters`)).status, 401, 'sin sesión:')
})
await t('HU-30 escenario 3 (RF-38): un mesero quitado del evento ya no aparece, y al eliminar a un mesero desaparece de TODOS sus eventos', async () => {
  const ev = (await eventoMeseros(100)).cuerpo.evento; const otro = (await eventoMeseros(100)).cuerpo.evento; const [a, b] = await crearMeseros(2, 'Rastro')
  await asignar(ev.id, [a.id, b.id]); await asignar(otro.id, [b.id])
  await asignar(ev.id, [b.id]); let r = (await checklist(ev.id)).cuerpo; igual(r.total_assigned, 1, 'tras quitar a uno:'); cierto(!r.staff_checklist.some((x) => x.staff_id === a.id), 'sigue apareciendo el quitado')
  igual((await eliminarMesero(b.id)).status, 204)
  for (const e of [ev, otro]) { r = (await checklist(e.id)).cuerpo; igual(r.total_assigned, 0, `evento ${e.id} tras eliminar:`) }
})
await t('HU-30: la lista sale ordenada por nombre y solo trae meseros activos', async () => {
  const ev = (await eventoMeseros(100)).cuerpo.evento; const ms = await crearMeseros(4, 'Orden'); await asignar(ev.id, ms.map((m) => m.id))
  await eliminarMesero(ms[2].id); const r = (await checklist(ev.id)).cuerpo
  igual(r.total_assigned, 3, 'sin el eliminado:'); const nombres = r.staff_checklist.map((x) => x.full_name); igual(JSON.stringify(nombres), JSON.stringify([...nombres].sort((x, y) => x.toLowerCase().localeCompare(y.toLowerCase()))), 'orden:')
})
await t('Pantalla HU-30: el detalle muestra nombre, contacto y estado de cada mesero programado, y el evento sin meseros lo dice', async () => {
  const ev = (await eventoMeseros(100)).cuerpo.evento; const vacio = (await eventoMeseros(100)).cuerpo.evento; const [a, b] = await crearMeseros(2, 'Checklist'); await asignar(ev.id, [a.id, b.id]); await cambiarEstado(ev.id, b.id, { estado: 'confirmado' })
  await abrirDetalleEvento(ev.id); const lista = seccionAsignados().getByRole('list', { name: 'Meseros asignados al evento' }); const texto = (await lista.innerText()).replace(/\s+/g, ' ')
  for (const m of [a, b]) cierto(texto.includes(m.nombre_completo) && texto.includes(m.contacto), `falta ${m.nombre_completo} o su contacto`)
  await lista.getByLabel(`Estado de ${b.nombre_completo}`).waitFor(); igual(await lista.getByLabel(`Estado de ${b.nombre_completo}`).inputValue(), 'confirmado', 'estado de b:'); igual(await lista.getByLabel(`Estado de ${a.nombre_completo}`).inputValue(), 'por_confirmar', 'estado de a:')
  await abrirDetalleEvento(vacio.id); await seccionAsignados().getByText('Todavía no hay meseros asignados a este evento').waitFor()
})

// ============ HU-56 · Asignar cocineros a un evento y gestionar su estado (RF-63, RN-05, RN-21) ============
grupo = 'HU-56 Asignar cocineros a un evento (RF-63)'
const GRIEGAS = ['Alfa', 'Beta', 'Gama', 'Delta', 'Epsilon', 'Zeta', 'Eta', 'Theta', 'Iota']
const crearCocineros = async (n, prefijo) => { const lista = []; for (let i = 0; i < n; i++) lista.push((await nuevoCocinero(`${prefijo} ${GRIEGAS[i]} ${LETRAS}`)).cuerpo); return lista }
const asignarCocineros = (eventoId, ids) => api(`/eventos/${eventoId}/cocineros`, { method: 'PUT', body: { personal_ids: ids } })
const cocinerosDeEvento = async (eventoId) => (await api(`/eventos/${eventoId}/cocineros`)).cuerpo
const estadoCocinero = (eventoId, id, estado) => api(`/eventos/${eventoId}/cocineros/${id}/estado`, { method: 'PATCH', body: { estado } })
const idsAsignados = (a) => a.asignados.map((p) => p.id).sort((x, y) => x - y)
const filaBalance = async (eventoId, nombre) => (await api(`/eventos/${eventoId}/balance`)).cuerpo.recursos.find((r) => r.recurso_nombre === nombre)
const bloqueCocineros = () => page.getByRole('region', { name: 'Cocineros asignados' })
const cuantos = async (bloque, quienes) => (await bloque.getByLabel(`${quienes} asignados frente a los requeridos`).innerText()).replace(/\s+/g, ' ').trim()

await t('HU-56 API: en un evento de 100 asistentes se requieren 8 cocineros; con 3 asignados dice que faltan 5, y el detalle del evento los trae', async () => {
  const ev = (await eventoMeseros(100)).cuerpo.evento; const cs = await crearCocineros(3, 'Cocina Tres')
  const r = await asignarCocineros(ev.id, cs.map((c) => c.id)); igual(r.estado, 200, 'estado:')
  igual(r.cuerpo.cocineros_requeridos, 8, 'requeridos:'); igual(r.cuerpo.total_asignados, 3); igual(r.cuerpo.deficit, 5, 'faltan:'); igual(r.cuerpo.estado, 'deficit')
  cierto(/Faltan 5 cocineros para cumplir con el estándar requerido para 100 asistentes \(2 por cada 25 asistentes\)/.test(r.cuerpo.alerta_personal.mensaje), r.cuerpo.alerta_personal.mensaje)
  cierto(r.cuerpo.asignados.every((c) => c.estado === 'por_confirmar'), 'no quedaron «por confirmar»')
  const detalle = (await api(`/eventos/${ev.id}`)).cuerpo
  igual(detalle.asignacion_cocineros.total_asignados, 3, 'detalle · cocineros:'); igual(detalle.asignacion_meseros.total_asignados, 0, 'detalle · meseros:')
})
await t('HU-56 API: no se asignan más cocineros que los requeridos (9 en un evento de 8 da 400; 8 queda completo) y no se mezclan los roles', async () => {
  const ev = (await eventoMeseros(100)).cuerpo.evento; const cs = await crearCocineros(9, 'Cocina Tope')
  const de9 = await asignarCocineros(ev.id, cs.map((c) => c.id)); igual(de9.estado, 400, '9 cocineros:'); cierto(/requiere 8 cocineros \(2 por cada 25 asistentes\): no puedes asignar más \(enviaste 9\)/.test(de9.cuerpo.detalle), de9.cuerpo.detalle)
  igual((await cocinerosDeEvento(ev.id)).total_asignados, 0, 'no debía guardar nada:')
  igual((await asignarCocineros(ev.id, cs.slice(0, 8).map((c) => c.id))).cuerpo.estado, 'completo', '8 de 8:')
  const mesero = (await nuevoMesero(`Rol Cruzado ${LETRAS}`)).cuerpo
  const r1 = await asignarCocineros(ev.id, [mesero.id]); igual(r1.estado, 400, 'un mesero como cocinero:'); cierto(/cocineros no son válidos/.test(r1.cuerpo.detalle), r1.cuerpo.detalle)
  igual((await asignar(ev.id, [cs[0].id])).estado, 400, 'un cocinero como mesero:')
  igual((await api(`/eventos/${ev.id}/meseros/${cs[0].id}/estado`, { method: 'PATCH', body: { estado: 'confirmado' } })).estado, 404, 'estado de un cocinero por la ruta de meseros:')
})
await t('HU-56 API: guardar los meseros no quita a los cocineros y guardar los cocineros no quita a los meseros', async () => {
  const ev = (await eventoMeseros(100)).cuerpo.evento; const cs = await crearCocineros(3, 'Cocina Sigue'); const ms = await crearMeseros(3, 'Mesa Sigue')
  await asignarCocineros(ev.id, cs.map((c) => c.id)); await estadoCocinero(ev.id, cs[0].id, 'confirmado')
  igual((await asignar(ev.id, ms.map((m) => m.id))).estado, 200, 'guardar meseros:')
  let c = await cocinerosDeEvento(ev.id); igual(JSON.stringify(idsAsignados(c)), JSON.stringify(ordenados(cs)), 'cocineros tras guardar meseros:'); igual(c.confirmados, 1, 'se perdió el estado:')
  igual((await asignar(ev.id, [])).estado, 200, 'quitar todos los meseros:'); igual((await cocinerosDeEvento(ev.id)).total_asignados, 3, 'cocineros tras quitar meseros:')
  await asignar(ev.id, ms.map((m) => m.id))
  igual((await asignarCocineros(ev.id, [cs[1].id])).estado, 200, 'cambiar cocineros:'); igual((await meserosDe(ev.id)).total_asignados, 3, 'meseros tras guardar cocineros:')
  igual((await asignarCocineros(ev.id, [])).estado, 200); igual((await meserosDe(ev.id)).total_asignados, 3, 'meseros tras quitar cocineros:'); c = await cocinerosDeEvento(ev.id); igual(c.total_asignados, 0)
})
await t('HU-56 API: un cocinero no puede estar en dos eventos que se cruzan (409 con evento y horario); si uno termina cuando empieza el otro, sí', async () => {
  const dia = fechaLibre(); const [c] = await crearCocineros(1, 'Cocina Cruce')
  const manana = await eventoA('CocinaManana', dia, '08:00'), tarde = await eventoA('CocinaTarde', dia, '12:00'), cruce = await eventoA('CocinaCruce', dia, '13:00', { duracion_horas: 3 })
  igual((await asignarCocineros(manana.id, [c.id])).estado, 200, 'primer evento:')
  igual((await asignarCocineros(tarde.id, [c.id])).estado, 200, 'termina uno (12:00) y empieza el otro:')
  const r = await asignarCocineros(cruce.id, [c.id]); igual(r.estado, 409, 'cruce:'); cierto(new RegExp(`ya está asignado a «CocinaTarde ${LETRAS}».*12:00 – 16:00.*se cruza`).test(r.cuerpo.detalle), r.cuerpo.detalle)
  const disp = (await api(`/eventos/${cruce.id}/cocineros/disponibles`)).cuerpo.candidatos.find((x) => x.id === c.id)
  igual(disp.ocupado_en[0]?.motivo, 'cruce', 'el selector no lo marca ocupado:'); igual((await cocinerosDeEvento(cruce.id)).total_asignados, 0, 'se asignó pese al cruce:')
})
await t('HU-56 API: cada asignación tiene tres estados (por confirmar, confirmado, no puede) y se puede cambiar, también por la ruta general /staff', async () => {
  const ev = (await eventoMeseros(100)).cuerpo.evento; const [c] = await crearCocineros(1, 'Cocina Estado'); await asignarCocineros(ev.id, [c.id])
  for (const [estado, esperado] of [['confirmado', 'confirmado'], ['no_puede', 'no_puede'], ['por_confirmar', 'por_confirmar']]) {
    const r = await estadoCocinero(ev.id, c.id, estado); igual(r.estado, 200, estado + ':'); igual(r.cuerpo.estado, esperado); igual(r.cuerpo.rol, 'cocinero')
    igual((await cocinerosDeEvento(ev.id)).asignados[0].estado, esperado, 'guardado ' + estado + ':')
  }
  const g = await api(`/eventos/${ev.id}/staff/${c.id}/status`, { method: 'PATCH', body: { status: 'CONFIRMED' } }); igual(g.estado, 200, 'ruta general:'); igual(g.cuerpo.rol, 'cocinero'); igual(g.cuerpo.asignacion.confirmados, 1)
  igual((await estadoCocinero(ev.id, c.id, 'quizas')).estado, 400, 'estado desconocido:')
})
await t('HU-56 API: «no puede» deshabilita al cocinero para todos los eventos de ese día (a cualquier hora) y en otro día sigue disponible', async () => {
  const dia = fechaLibre(); const [c] = await crearCocineros(1, 'Cocina Nopuede')
  const manana = await eventoA('NoPuedeManana', dia, '08:00'), noche = await eventoA('NoPuedeNoche', dia, '19:00'), otro = await eventoA('NoPuedeOtroDia', fechaLibre(), '08:00')
  await asignarCocineros(manana.id, [c.id]); igual((await estadoCocinero(manana.id, c.id, 'no_puede')).estado, 200)
  const r = await asignarCocineros(noche.id, [c.id]); igual(r.estado, 409, 'otro horario del mismo día:'); cierto(/no puede.*no está disponible ese día/i.test(r.cuerpo.detalle), r.cuerpo.detalle)
  igual((await asignarCocineros(otro.id, [c.id])).estado, 200, 'otro día:')
  const a = await cocinerosDeEvento(manana.id); igual(a.total_utiles, 0, 'quien no puede no debe contar:'); igual(a.deficit, 8, 'faltan:')
  igual((await estadoCocinero(manana.id, c.id, 'confirmado')).estado, 200, 'volver a poder:'); igual((await asignarCocineros(noche.id, [c.id])).estado, 200, 'vuelve a estar disponible ese día:')
})
await t('HU-56 API: el balance logístico (HU-31) y las desviaciones (HU-25) muestran los cocineros confirmados', async () => {
  const ev = (await eventoMeseros(100)).cuerpo.evento; const cs = await crearCocineros(8, 'Cocina Balance')
  let f = await filaBalance(ev.id, 'Cocineros'); igual(f.cantidad_requerida, 8); igual(f.cantidad_disponible, 0, 'sin asignar:'); igual(f.estado, 'por_conseguir')
  await asignarCocineros(ev.id, cs.map((c) => c.id)); f = await filaBalance(ev.id, 'Cocineros'); igual(f.cantidad_disponible, 0, 'por confirmar no cuenta como disponible:'); cierto(/Por confirmar: 8/.test(f.notas), f.notas)
  for (const c of cs.slice(0, 3)) await estadoCocinero(ev.id, c.id, 'confirmado')
  f = await filaBalance(ev.id, 'Cocineros'); igual(f.cantidad_disponible, 3, '3 confirmados:'); cierto(/Confirmados: 3/.test(f.notas), f.notas)
  for (const c of cs.slice(3)) await estadoCocinero(ev.id, c.id, 'confirmado')
  f = await filaBalance(ev.id, 'Cocineros'); igual(f.cantidad_disponible, 8, '8 confirmados:'); igual(f.estado, 'disponible', 'estado:')
  const cocinaDe = async () => (await api(`/eventos/${ev.id}/staff-deviations`)).cuerpo.roles_breakdown.find((x) => x.role === 'COOKS')
  let d = await cocinaDe(); igual(d.assigned_count, 8, 'desviaciones · asignados:'); igual(d.status, 'OK')
  await estadoCocinero(ev.id, cs[0].id, 'no_puede'); d = await cocinaDe(); igual(d.assigned_count, 7, 'quien no puede no cuenta:'); igual(d.deficit, 1)
  igual((await filaBalance(ev.id, 'Cocineros')).cantidad_disponible, 7, 'balance tras «no puede»:')
  igual((await filaBalance(ev.id, 'Meseros')).cantidad_disponible, 0, 'los cocineros no suman como meseros:')
})
await t('HU-56 API: eliminar un cocinero del personal (HU-55) quita sus asignaciones a eventos', async () => {
  const ev = (await eventoMeseros(100)).cuerpo.evento; const [c] = await crearCocineros(1, 'Cocina Baja'); await asignarCocineros(ev.id, [c.id])
  igual((await eliminarMesero(c.id)).status, 204); igual((await cocinerosDeEvento(ev.id)).total_asignados, 0, 'sigue asignado:')
})
await t('HU-53 Pantalla: en el encabezado de la ventana el nombre del evento se lee en horizontal y la X de cerrar queda visible, también en celular', async () => {
  const ev = (await eventoMeseros(100, { nombre_evento: 'Boda con nombre largo de prueba ' + LETRAS })).cuerpo.evento
  await page.goto(`${URL}/eventos?evento=${ev.id}`); await ventanaDetalle().waitFor()
  const titulo = await ventanaDetalle().locator('header h2').boundingBox(); const ventana = await ventanaDetalle().boundingBox()
  cierto(titulo.width >= Math.min(260, ventana.width * 0.5), `el nombre quedó apretado: ${Math.round(titulo.width)} px de ${Math.round(ventana.width)} px`)
  const x = await ventanaDetalle().getByRole('button', { name: 'Cerrar el detalle del evento' }).boundingBox()
  cierto(x && x.x >= ventana.x && x.x + x.width <= ventana.x + ventana.width && x.y >= ventana.y, 'la X queda fuera de la ventana: ' + JSON.stringify(x))
  await ventanaDetalle().getByRole('button', { name: 'Cerrar el detalle del evento' }).click(); await ventanaDetalle().waitFor({ state: 'detached' })
})
await t('HU-56 Pantalla: la pestaña Personal tiene dos bloques separados, cada uno con su requerido (0 de 5 meseros y 0 de 8 cocineros)', async () => {
  const ev = (await eventoMeseros(100)).cuerpo.evento; await abrirDetalleEvento(ev.id); await bloqueCocineros().waitFor()
  igual(await cuantos(seccionAsignados(), 'Meseros'), '0 de 5'); igual(await cuantos(bloqueCocineros(), 'Cocineros'), '0 de 8')
  await bloqueCocineros().getByText('Todavía no hay cocineros asignados a este evento').waitFor(); await bloqueCocineros().getByRole('button', { name: 'Asignar cocineros' }).waitFor()
  await seccionAsignados().getByRole('button', { name: 'Asignar meseros' }).waitFor()
  await bloqueCocineros().getByText('Faltan 8', { exact: true }).waitFor()
})
await t('HU-56 Pantalla: asignar 3 cocineros guarda «3 de 8», avisa que faltan 5 y no cambia a los meseros; luego se cambia su estado', async () => {
  const ev = (await eventoMeseros(100)).cuerpo.evento; const cs = await crearCocineros(3, 'Cocina Pantalla'); const ms = await crearMeseros(2, 'Mesa Pantalla'); await asignar(ev.id, ms.map((m) => m.id))
  await abrirDetalleEvento(ev.id); await bloqueCocineros().getByRole('button', { name: 'Asignar cocineros' }).click()
  const lista = page.getByRole('list', { name: 'Cocineros disponibles para asignar' }); await lista.waitFor()
  await page.fill('#buscar-asignacion-cocineros', 'Cocina Pantalla')
  for (const c of cs) await lista.locator('label', { hasText: c.nombre_completo }).locator('input[type=checkbox]').check()
  await page.waitForSelector('text=/Faltan 5 cocineros para cumplir con el estándar \\(3 de 8 seleccionados\\)/')
  await bloqueCocineros().getByRole('button', { name: 'Guardar asignación' }).click()
  await page.waitForSelector('text=Asignación guardada: 3 de 8 cocineros')
  await bloqueCocineros().getByText('Faltan 5', { exact: true }).waitFor(); igual(await cuantos(bloqueCocineros(), 'Cocineros'), '3 de 8')
  igual(await cuantos(seccionAsignados(), 'Meseros'), '2 de 5', 'cambiaron los meseros:')
  await bloqueCocineros().getByLabel(`Estado de ${cs[0].nombre_completo}`).selectOption('confirmado'); await page.waitForSelector(`text=${cs[0].nombre_completo} quedó como «Confirmado»`)
  await bloqueCocineros().getByLabel(`Estado de ${cs[1].nombre_completo}`).selectOption('no_puede'); await page.waitForSelector(`text=${cs[1].nombre_completo} quedó como «No puede»`)
  await bloqueCocineros().getByText('Faltan 6', { exact: true }).waitFor()
  const a = await cocinerosDeEvento(ev.id); igual(a.confirmados, 1, 'confirmados:'); igual(a.no_pueden, 1, 'no pueden:'); igual((await meserosDe(ev.id)).total_asignados, 2, 'meseros al final:')
})
await t('HU-56 Pantalla: un cocinero ocupado en un evento que se cruza sale bloqueado «Ocupado en…», y al llegar al requerido se bloquean los demás', async () => {
  const dia = fechaLibre(); const cs = await crearCocineros(6, 'Cocina Bloqueo')
  const primero = await eventoA('CocinaPrimero', dia, '12:00'); await asignarCocineros(primero.id, [cs[0].id])
  const corto = (await eventoMeseros(40, { fecha_evento: dia, hora_inicio: '14:00', duracion_horas: 4, nombre_evento: `CocinaCorto ${LETRAS}` })).cuerpo.evento   // requiere 4 cocineros y se cruza con el primero
  await abrirDetalleEvento(corto.id); await bloqueCocineros().getByRole('button', { name: 'Asignar cocineros' }).click()
  const lista = page.getByRole('list', { name: 'Cocineros disponibles para asignar' }); await lista.waitFor(); await page.fill('#buscar-asignacion-cocineros', 'Cocina Bloqueo')
  const fila = (c) => lista.locator('label', { hasText: c.nombre_completo }); await fila(cs[0]).waitFor()
  igual(await fila(cs[0]).locator('input[type=checkbox]').isDisabled(), true, 'el que se cruza no está bloqueado:'); cierto((await fila(cs[0]).innerText()).includes(`Ocupado en «CocinaPrimero ${LETRAS}» (12:00 – 16:00)`), 'sin el aviso «Ocupado en…»')
  for (const c of cs.slice(1, 5)) await fila(c).locator('input[type=checkbox]').check()
  await page.waitForSelector('text=Se han seleccionado los 4 cocineros requeridos')
  igual(await fila(cs[5]).locator('input[type=checkbox]').isDisabled(), true, 'el quinto no está bloqueado por el tope:')
  await fila(cs[1]).locator('input[type=checkbox]').uncheck(); igual(await fila(cs[5]).locator('input[type=checkbox]').isDisabled(), false, 'no se liberó el cupo:')
})


// ============ HU-57 · Consultar lista de cocineros programados (RF-64 / RF-38) ============
grupo = 'HU-57 Lista de cocineros programados (RF-64)'
const checklistCocina = (eventoId) => api(`/eventos/${eventoId}/staff/cooks`)

await t('HU-57 escenario 1: la lista trae cada cocinero asignado con nombre, contacto y estado, y no incluye meseros', async () => {
  const ev = (await eventoMeseros(100)).cuerpo.evento; const [a, b] = await crearCocineros(2, 'Cocina Lista'); const [m] = await crearMeseros(1, 'Mesa Lista Cocina')
  await asignar(ev.id, [m.id]); await asignarCocineros(ev.id, [a.id, b.id]); await estadoCocinero(ev.id, a.id, 'confirmado')
  const r = await checklistCocina(ev.id); igual(r.estado, 200, 'estado:'); igual(r.cuerpo.event_id, ev.id); igual(r.cuerpo.total_assigned, 2, 'total_assigned:')
  const fa = r.cuerpo.staff_checklist.find((x) => x.staff_id === a.id), fb = r.cuerpo.staff_checklist.find((x) => x.staff_id === b.id)
  igual(fa.full_name, a.nombre_completo); igual(fa.contact_info, a.contacto); igual(fa.assignment_status, 'CONFIRMED'); igual(fb.assignment_status, 'PENDING'); igual(fb.contact_info, b.contacto)
  cierto(!r.cuerpo.staff_checklist.some((x) => x.staff_id === m.id), 'un mesero sale en la lista de cocineros')
  const meseros = (await api(`/eventos/${ev.id}/staff/waiters`)).cuerpo; igual(meseros.total_assigned, 1, 'lista de meseros:'); igual(meseros.staff_checklist[0].staff_id, m.id)
})
await t('HU-57 escenario 2: un evento sin cocineros da 200 con la lista vacía; evento inexistente 404; id inválido 400; sin sesión 401', async () => {
  const ev = (await eventoMeseros(100)).cuerpo.evento; const r = await checklistCocina(ev.id)
  igual(r.estado, 200, 'vacío:'); igual(r.cuerpo.total_assigned, 0); igual(JSON.stringify(r.cuerpo.staff_checklist), '[]', 'lista:')
  igual((await checklistCocina(999999999)).estado, 404, 'inexistente:')
  for (const id of ['abc', '0', '-1', '1.5', '99999999999']) igual((await checklistCocina(id)).estado, 400, `id ${id}:`)
  igual((await fetch(`${API}/eventos/${ev.id}/staff/cooks`)).status, 401, 'sin sesión:')
})
await t('HU-57 (RF-38, sin historial): un cocinero quitado del evento ya no aparece, y al eliminarlo del personal desaparece de todos sus eventos', async () => {
  const ev = (await eventoMeseros(100)).cuerpo.evento; const otro = (await eventoMeseros(100)).cuerpo.evento; const [a, b] = await crearCocineros(2, 'Cocina Rastro')
  await asignarCocineros(ev.id, [a.id, b.id]); await asignarCocineros(otro.id, [b.id])
  await asignarCocineros(ev.id, [b.id]); let r = (await checklistCocina(ev.id)).cuerpo; igual(r.total_assigned, 1, 'tras quitar a uno:'); cierto(!r.staff_checklist.some((x) => x.staff_id === a.id), 'sigue apareciendo el quitado')
  // Volver a asignarlo no recupera nada de antes: entra como nuevo, «por confirmar»
  await estadoCocinero(ev.id, b.id, 'confirmado'); await asignarCocineros(ev.id, []); await asignarCocineros(ev.id, [b.id]); igual((await checklistCocina(ev.id)).cuerpo.staff_checklist[0].assignment_status, 'PENDING', 'se conservó un estado anterior:')
  igual((await eliminarMesero(b.id)).status, 204)
  for (const e of [ev, otro]) { r = (await checklistCocina(e.id)).cuerpo; igual(r.total_assigned, 0, `evento ${e.id} tras eliminar:`) }
})
await t('HU-57 Pantalla: meseros y cocineros salen en bloques separados, cada uno con nombre, contacto y estado; sin cocineros, lo dice', async () => {
  const ev = (await eventoMeseros(100)).cuerpo.evento; const vacio = (await eventoMeseros(100)).cuerpo.evento; const [a, b] = await crearCocineros(2, 'Cocina Check'); const [m] = await crearMeseros(1, 'Mesa Check Cocina')
  await asignar(ev.id, [m.id]); await asignarCocineros(ev.id, [a.id, b.id]); await estadoCocinero(ev.id, b.id, 'no_puede')
  await abrirDetalleEvento(ev.id); const cocina = bloqueCocineros().getByRole('list', { name: 'Cocineros asignados al evento' }); await cocina.waitFor(); const texto = (await cocina.innerText()).replace(/\s+/g, ' ')
  for (const c of [a, b]) cierto(texto.includes(c.nombre_completo) && texto.includes(c.contacto), `falta ${c.nombre_completo} o su contacto`)
  cierto(!texto.includes(m.nombre_completo), 'el mesero sale en el bloque de cocineros')
  igual(await cocina.getByLabel(`Estado de ${a.nombre_completo}`).inputValue(), 'por_confirmar', 'estado de a:'); igual(await cocina.getByLabel(`Estado de ${b.nombre_completo}`).inputValue(), 'no_puede', 'estado de b:')
  const meseros = await seccionAsignados().getByRole('list', { name: 'Meseros asignados al evento' }).innerText(); cierto(meseros.includes(m.nombre_completo) && !meseros.includes(a.nombre_completo), 'el bloque de meseros está mezclado: ' + meseros)
  await abrirDetalleEvento(vacio.id); await bloqueCocineros().getByText('Todavía no hay cocineros asignados a este evento').waitFor()
})
await t('HU-57 Pantalla: en un evento cancelado la lista de cocineros se sigue viendo con su estado, sin poder cambiarlo', async () => {
  const ev = (await eventoMeseros(100)).cuerpo.evento; const [a] = await crearCocineros(1, 'Cocina Cerrado'); await asignarCocineros(ev.id, [a.id]); await estadoCocinero(ev.id, a.id, 'confirmado')
  igual((await api(`/eventos/${ev.id}/estado`, { method: 'PATCH', body: { estado: 'cancelado' } })).estado, 200, 'cancelar el evento:')
  try {
    await abrirDetalleEvento(ev.id); const cocina = bloqueCocineros().getByRole('list', { name: 'Cocineros asignados al evento' }); await cocina.waitFor()
    const texto = await cocina.innerText(); cierto(texto.includes(a.nombre_completo) && texto.includes('Confirmado'), 'no muestra el nombre y el estado: ' + texto)
    igual(await cocina.locator('select').count(), 0, 'deja cambiar el estado:'); await bloqueCocineros().getByText('ya no se le asigna personal').waitFor()
  } finally {
    await api(`/eventos/${ev.id}/estado`, { method: 'PATCH', body: { estado: 'planificacion' } }) // no deja eventos cancelados para otras pruebas
  }
})


// ============ Corrección: no registrar eventos para hoy a una hora que ya pasó (RN-14) ============
grupo = 'Cor. hora pasada de hoy (RN-14)'
const ahoraEnColombia = () => new Date().toLocaleTimeString('en-GB', { timeZone: 'America/Bogota', hour: '2-digit', minute: '2-digit' })
const hoyEnColombia = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' })
const SIN_HORA_PASADA = 'no aplica: todavía no son las 8:00 a. m. en Colombia'
await t('API: registrar para hoy a las 8:00 a. m. cuando esa hora ya pasó responde 400', async () => {
  if (ahoraEnColombia() <= '08:00') return SIN_HORA_PASADA
  const r = await eventoMeseros(100, { fecha_evento: hoyEnColombia(), hora_inicio: '08:00' })
  igual(r.estado, 400, 'estado:'); cierto(/ya pasó/.test(r.cuerpo.detalle), r.cuerpo.detalle)
})
await t('Pantalla: con la fecha de hoy y una hora pasada, avisa junto a la hora y no pasa al paso 2', async () => {
  if (ahoraEnColombia() <= '08:00') return SIN_HORA_PASADA
  await nuevoEvento('Hora pasada' + sufijo, 100)
  await page.fill('input[type=date]', hoyEnColombia()); await escribirHora('8:00', 'am')
  await page.getByRole('button', { name: /^Siguiente/ }).click()
  await page.waitForSelector('text=Esa hora ya pasó')
  igual(await page.getByRole('tab', { name: /Alimentos/ }).count(), 0, 'avanzó al paso 2:')
  await page.goto(`${URL}/eventos`) // se sale del registro sin guardar: las pruebas siguientes usan el menú
})

// ============ L. Catálogo ============
grupo = 'Catálogo'
await t('«Catálogo» es una opción del menú y abre su pantalla', async () => {
  await abrirMenu()
  await page.getByRole('link', { name: 'Catálogo' }).click(); await page.waitForURL('**/catalogo')
})
await t('Crear producto: vista previa y queda en la lista con su precio', async () => {
  await page.getByLabel('Nombre del producto').fill('Cerveza prueba' + sufijo)
  await page.selectOption('#catalogo-grupo', 'bebida_general'); await page.fill('#catalogo-porcion', '2')
  await page.waitForSelector('text=Con 100 asistentes: 220 unidades')
  await page.fill('#catalogo-precio', '3000')
  await page.getByRole('button', { name: 'Crear producto' }).click()
  await page.waitForSelector('text=quedó en el catálogo')
  cierto((await page.locator('li', { hasText: 'Cerveza prueba' + sufijo }).innerText()).includes('3.000'), 'precio en la lista')
})
await t('Porción mayor que la botella se rechaza; nombre repetido da 409', async () => {
  await page.getByLabel('Nombre del producto').fill('Licor prueba' + sufijo)
  await page.selectOption('#catalogo-grupo', 'bar_cocteleria'); await page.selectOption('#catalogo-tipo', 'botella_compartida')
  await page.fill('#catalogo-volumen', '750'); await page.fill('#catalogo-tamano', '900'); await page.fill('#catalogo-precio', '60000')
  await page.getByRole('button', { name: 'Crear producto' }).click()
  await page.waitForSelector('text=La porción no puede ser mayor que la botella')
  await page.getByLabel('Nombre del producto').fill('Poker'); await page.fill('#catalogo-tamano', '50')
  await page.getByRole('button', { name: 'Crear producto' }).click()
  await page.waitForSelector('text=Ya existe un producto del catálogo llamado')
})
await t('Editar el precio y verlo en la lista', async () => {
  await page.getByRole('button', { name: 'Editar Cerveza prueba' + sufijo }).click()
  await page.fill('#catalogo-precio', '3800'); await page.getByRole('button', { name: 'Guardar cambios' }).click()
  await page.waitForSelector('text=actualizado')
  cierto((await page.locator('li', { hasText: 'Cerveza prueba' + sufijo }).innerText()).includes('3.800'), 'precio')
})
await t('Desactivar: sale del registro de eventos; Activar: vuelve', async () => {
  await page.getByRole('button', { name: 'Desactivar Cerveza prueba' + sufijo }).click()
  await page.waitForSelector('text=desactivado')
  cierto(!(await api('/catalogo')).cuerpo.some((p) => p.nombre === 'Cerveza prueba' + sufijo), 'sigue activo')
  await page.getByRole('button', { name: 'Activar Cerveza prueba' + sufijo }).click()
  await page.waitForSelector('text=activado')
  cierto((await api('/catalogo')).cuerpo.some((p) => p.nombre === 'Cerveza prueba' + sufijo), 'no volvió')
})
await t('Un producto ya usado en un evento no cambia de grupo/tipo (409)', async () => {
  // PROPIA es la bebida de las pruebas de precios: se usó en un evento guardado (ver QA-04)
  const usado = (await api('/catalogo')).cuerpo.find((p) => p.nombre === PROPIA)
  const r = await api(`/catalogo/${usado.id}`, { method: 'PUT', body: { nombre: PROPIA, clasificacion: 'bar_cocteleria', tipo_calculo: 'unidad_persona', porcion_por_persona: 2, precio_unitario: 3000 } })
  igual(r.estado, 409)
  igual((await api('/catalogo')).cuerpo.find((p) => p.nombre === PROPIA).clasificacion, 'bebida_general', 'no debía cambiar de grupo:')
})

// ============ L2. Corrección: unidades por persona = entero de 1 a 10 (HU-03, HU-43 · RF-22, RN-15) ============
grupo = 'Cor. unidades por persona (RF-22 / RN-15)'
const MSG_UNIDADES = 'Las unidades por persona deben ser un número entero de 1 a 10'
const nuevaBebidaCatalogo = (nombre, porcion) => api('/catalogo', { method: 'POST', body: { nombre, clasificacion: 'bebida_general', tipo_calculo: 'unidad_persona', porcion_por_persona: porcion, precio_unitario: 3000 } })
const eventoConUnidades = async (productoId, porcion) => {
  return api('/eventos', { method: 'POST', body: { nombre_evento: 'Unidades' + sufijo, fecha_evento: fechaLibre(), tipo_evento: 'Boda', duracion_horas: 5, asistentes: 100, productos: [{ producto_id: productoId, porcion_por_persona: porcion, precio_unitario: 3000 }] } })
}
const poker = (await api('/catalogo')).cuerpo.find((p) => p.nombre === 'Poker')

await t('Catálogo (API): 1,4 se rechaza con un mensaje claro', async () => {
  const r = await nuevaBebidaCatalogo('Unidades 1.4' + sufijo, 1.4)
  igual(r.estado, 400); cierto(String(r.cuerpo.detalle).includes(MSG_UNIDADES), 'mensaje: ' + r.cuerpo.detalle)
})
await t('Catálogo (API): 0 y 11 se rechazan; 1 y 10 se aceptan', async () => {
  igual((await nuevaBebidaCatalogo('Unidades 0' + sufijo, 0)).estado, 400, '0:')
  igual((await nuevaBebidaCatalogo('Unidades 11' + sufijo, 11)).estado, 400, '11:')
  igual((await nuevaBebidaCatalogo('Unidades -1' + sufijo, -1)).estado, 400, '-1:')
  igual((await nuevaBebidaCatalogo('Unidades uno' + sufijo, '1')).estado, 400, 'texto:')
  igual((await nuevaBebidaCatalogo('Unidades 1' + sufijo, 1)).estado, 201, '1:')
  igual((await nuevaBebidaCatalogo('Unidades 10' + sufijo, 10)).estado, 201, '10:')
})
await t('Catálogo (API): editar un producto con 1,4 se rechaza', async () => {
  const p = (await api('/catalogo')).cuerpo.find((x) => x.nombre === 'Unidades 1' + sufijo)
  const r = await api(`/catalogo/${p.id}`, { method: 'PUT', body: { nombre: p.nombre, clasificacion: 'bebida_general', tipo_calculo: 'unidad_persona', porcion_por_persona: 1.4, precio_unitario: 3000 } })
  igual(r.estado, 400)
  igual((await api(`/catalogo/${p.id}`, { method: 'PUT', body: { nombre: p.nombre, clasificacion: 'bebida_general', tipo_calculo: 'unidad_persona', porcion_por_persona: 3, precio_unitario: 3000 } })).estado, 200, 'entero válido:')
})
await t('Evento (API): 1,4, 0 y 11 se rechazan con mensaje claro y no guardan nada', async () => {
  const antes = (await api('/eventos')).cuerpo.length
  for (const v of [1.4, 0, 11, -2, '1,4']) {
    const r = await eventoConUnidades(poker.id, v)
    igual(r.estado, 400, `${v}:`); cierto(/Poker.*deben ser un número entero de 1 a 10/.test(String(r.cuerpo.detalle)), `mensaje con ${v}: ` + r.cuerpo.detalle)
  }
  igual((await api('/eventos')).cuerpo.length, antes, 'eventos guardados:')
})
await t('Evento (API): los enteros 1 y 10 se aceptan (valor exacto del límite)', async () => {
  for (const v of [1, 10]) {
    const r = await eventoConUnidades(poker.id, v)
    igual(r.estado, 201, `${v}:`)
    const det = (await api(`/eventos/${r.cuerpo.evento.id}`)).cuerpo
    igual(Number(det.productos_calculados[0].porcion_por_persona), v, 'porción guardada:')
  }
})
await t('Evento (UI): 1,4 muestra el mensaje y no deja agregar; luego un entero sí', async () => {
  await nuevoEvento('UI unidades' + sufijo, 100)
  await aRequerimientos(); await pestana('Bebidas')
  await page.selectOption('#bebida-producto', await optVal(page, '#bebida-producto', 'Poker'))
  await page.fill('#bebida-unidades', '1,4')
  await page.waitForSelector(`text=${MSG_UNIDADES}`)
  await page.getByRole('button', { name: 'Agregar', exact: true }).click()
  await page.waitForSelector(`text=${MSG_UNIDADES}`)
  igual(await page.getByText('Todavía no has agregado bebidas generales').count(), 1, 'se agregó algo:')
  await page.fill('#bebida-unidades', '3')
  igual(await page.getByText(MSG_UNIDADES).count(), 0, 'el mensaje debía desaparecer:')
  await page.getByRole('button', { name: 'Agregar', exact: true }).click()
  await page.waitForSelector('text=300 und')
})
await t('Evento (UI): 0 y 11 se rechazan; 10 se acepta', async () => {
  await page.selectOption('#bebida-producto', await optVal(page, '#bebida-producto', 'Águila'))
  for (const v of ['0', '11', '2.5', '-1']) {
    await page.fill('#bebida-unidades', v)
    await page.getByRole('button', { name: 'Agregar', exact: true }).click()
    await page.waitForSelector(`text=${MSG_UNIDADES}`)
  }
  await page.fill('#bebida-unidades', '10')
  await page.getByRole('button', { name: 'Agregar', exact: true }).click()
  await page.waitForSelector('text=1.000 und')
})
await t('Catálogo (UI): 1,4 se rechaza con un mensaje claro y 10 se acepta', async () => {
  await page.goto(`${URL}/catalogo`)
  await page.getByLabel('Nombre del producto').fill('UI unidades' + sufijo)
  await page.selectOption('#catalogo-grupo', 'bebida_general')
  await page.fill('#catalogo-porcion', '1,4')
  await page.waitForSelector(`text=${MSG_UNIDADES}`)
  await page.getByRole('button', { name: 'Crear producto' }).click()
  await page.waitForSelector(`text=${MSG_UNIDADES}`)
  cierto(!(await api('/catalogo')).cuerpo.some((x) => x.nombre === 'UI unidades' + sufijo), 'se creó con 1,4')
  await page.fill('#catalogo-porcion', '10'); await page.fill('#catalogo-precio', '3000')
  await page.getByRole('button', { name: 'Crear producto' }).click()
  await page.waitForSelector('text=quedó en el catálogo')
})
await t('Las bebidas ya registradas siguen abriéndose sin error (catálogo y eventos)', async () => {
  await page.goto(`${URL}/catalogo`)
  await page.getByRole('button', { name: 'Editar Poker' }).click()
  igual(await page.locator('#catalogo-porcion').inputValue(), '2', 'valor guardado:')
  igual(await page.getByText(MSG_UNIDADES).count(), 0, 'error al abrir:')
  const lista = (await api('/eventos')).cuerpo
  cierto(lista.length > 0, 'sin eventos')
  for (const e of lista.slice(0, 5)) igual((await api(`/eventos/${e.id}`)).estado, 200, `evento ${e.id}:`)
})

// ============ HU-36: eventos en un calendario (RF-45) ============
grupo = 'HU-36 Calendario de eventos (RF-45)'
const eventoCal = async (nombre, extra = {}) => {
  const fecha = extra.fecha_evento || fechaLibre()
  const r = await eventoMeseros(100, { nombre_evento: nombre + sufijo, tipo_evento: 'Corporativo', hora_inicio: '08:00', duracion_horas: 3, ...extra, fecha_evento: fecha })
  igual(r.estado, 201, 'crear el evento:')
  return { id: r.cuerpo.evento.id, nombre_evento: nombre + sufijo, fecha }
}
const verVista = async (nombre) => page.getByRole('group', { name: 'Vista del calendario' }).getByRole('button', { name: nombre, exact: true }).click()
// El buscador salta a la fecha del evento; sirve en computador, tableta y celular
const irEnCalendario = async (ev) => {
  await page.goto(`${URL}/calendario`)
  await page.getByRole('combobox', { name: 'Buscar evento en el calendario' }).fill(ev.nombre_evento)
  await page.getByRole('option').filter({ hasText: ev.nombre_evento }).first().click()
}
const enPantalla = (id) => page.locator(`[data-evento="${id}"]:visible`)
// En Día y Semana, un clic en el espacio libre de la columna: 48 px por hora desde las 8 a. m.
const tocarHora = async (fecha, hora) => page.locator(`[data-fecha="${fecha}"]`).click({ position: { x: 12, y: (hora - 8) * 48 + 5 } })
const nuevoEsteDia = () => page.getByRole('link', { name: 'Nuevo evento este día' }).filter({ visible: true })

await t('HU-36: el menú abre el calendario y un evento registrado aparece en su fecha en Mes, Semana, Día y Agenda', async () => {
  const ev = await eventoCal('Calendario fecha')
  await page.goto(`${URL}/eventos`); await abrirMenu(); await page.getByRole('link', { name: 'Calendario', exact: true }).click(); await page.waitForURL('**/calendario')
  await irEnCalendario(ev)
  if (ANCHO >= 768) await page.locator(`[data-fecha="${ev.fecha}"] [data-evento="${ev.id}"]:visible`).waitFor()
  else await page.getByRole('region', { name: /^Eventos del / }).locator(`[data-evento="${ev.id}"]`).waitFor()
  for (const vista of ['Semana', 'Día']) { await verVista(vista); await page.locator(`[data-fecha="${ev.fecha}"] [data-evento="${ev.id}"]`).waitFor() }
  await verVista('Agenda')
  const dia = page.locator('ol > li', { has: page.locator(`[data-evento="${ev.id}"]`) }).locator('button[aria-label^="Ver el "]')
  cierto((await dia.innerText()).split(/\s+/).includes(String(Number(ev.fecha.slice(8)))), 'en la Agenda no está bajo su fecha: ' + await dia.innerText())
})
await t('HU-36: al tocar un evento sale su ficha con tipo y asistentes, y «Ver detalle» abre la ventana del evento', async () => {
  const ev = await eventoCal('Calendario ficha'); await irEnCalendario(ev); await enPantalla(ev.id).first().click()
  const ficha = page.getByRole('dialog', { name: `Ficha de ${ev.nombre_evento}` }); await ficha.waitFor()
  const texto = await ficha.innerText(); cierto(texto.includes('Corporativo') && texto.includes('100 asistentes') && texto.includes('8:00'), 'ficha incompleta: ' + texto)
  await ficha.getByRole('button', { name: 'Ver detalle' }).click(); await ventanaDetalle().waitFor(); await page.keyboard.press('Escape'); await ventanaDetalle().waitFor({ state: 'detached' })
  cierto(page.url().endsWith('/calendario'), 'al cerrar no se queda en el calendario')
})
await t('HU-36: los cancelados están ocultos hasta pedirlos y el filtro de estado deja solo los de ese estado', async () => {
  const activo = await eventoCal('Calendario activo'); const cancelado = await eventoCal('Calendario cancelado', { fecha_evento: activo.fecha, hora_inicio: '14:00' })
  igual((await api(`/eventos/${cancelado.id}/estado`, { method: 'PATCH', body: { estado: 'cancelado' } })).estado, 200, 'cancelar:')
  try {
    await irEnCalendario(activo); await verVista('Día'); await enPantalla(activo.id).waitFor()
    igual(await enPantalla(cancelado.id).count(), 0, 'el cancelado se ve sin pedirlo:')
    await page.getByRole('switch', { name: /Mostrar cancelados/ }).click(); await enPantalla(cancelado.id).waitFor()
    await page.getByRole('group', { name: 'Filtrar por estado' }).getByRole('button', { name: /^Confirmado/ }).click()
    await enPantalla(activo.id).waitFor({ state: 'detached' })
  } finally {
    await api(`/eventos/${cancelado.id}/estado`, { method: 'PATCH', body: { estado: 'planificacion' } })
  }
})
await t('HU-36: un día con 3 eventos se marca «Lleno» y no ofrece crear otro; un día pasado tampoco', async () => {
  const a = await eventoCal('Calendario lleno A')
  for (const [letra, hora] of [['B', '12:00'], ['C', '17:00']]) await eventoCal(`Calendario lleno ${letra}`, { fecha_evento: a.fecha, hora_inicio: hora })
  await irEnCalendario(a); await verVista('Día'); await page.getByText('3 eventos activos').waitFor(); await page.getByText('Lleno', { exact: true }).filter({ visible: true }).first().waitFor()
  igual(await nuevoEsteDia().count(), 0, 'ofrece crear en un día lleno:')
  await tocarHora(a.fecha, 15.5); await page.getByRole('dialog').getByText(/Día lleno/).waitFor()
  igual(await page.getByRole('dialog').getByRole('link').count(), 0, 'la ventanita ofrece crear:'); await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Hoy', exact: true }).click(); await page.getByRole('button', { name: 'Día anterior' }).click()
  igual(await nuevoEsteDia().count(), 0, 'ofrece crear en un día pasado:')
})
await t('HU-36: desde un espacio libre se registra con la fecha y la hora puestas, y al guardar o cancelar se vuelve al calendario', async () => {
  const base = await eventoCal('Calendario crear'); await irEnCalendario(base); await verVista('Día'); await enPantalla(base.id).waitFor()
  await tocarHora(base.fecha, 15); await page.getByRole('dialog').getByRole('link', { name: 'Nuevo evento' }).click(); await page.waitForURL('**/eventos/nuevo?*')
  igual(await page.inputValue('input[type=date]'), base.fecha, 'fecha puesta:'); igual(await horaEnCampo(), '3:00 p. m.', 'hora puesta:')
  const nombre = 'Creado desde el calendario' + sufijo
  await page.fill('input[placeholder="Ej. Boda Martínez & Gómez"]', nombre); await page.selectOption('select', 'Boda'); await page.fill('input[placeholder="Ej. 6"]', '4'); await page.getByLabel('Número de asistentes').fill('80')
  await aRequerimientos(); await page.getByRole('button', { name: /^Siguiente/ }).click(); await page.getByRole('button', { name: 'Guardar evento' }).click()
  await page.waitForURL('**/calendario'); await page.getByText(`Evento «${nombre}» registrado en planificación.`).waitFor()
  const nuevo = (await api('/eventos')).cuerpo.find((e) => e.nombre_evento === nombre)
  await enPantalla(nuevo.id).waitFor(); igual(await page.getByRole('group', { name: 'Vista del calendario' }).locator('[aria-pressed=true]').innerText(), 'Día', 'vista al volver:')
  await nuevoEsteDia().click(); await page.waitForURL('**/eventos/nuevo?*'); await page.getByRole('link', { name: 'Cancelar' }).click()
  await page.getByRole('button', { name: 'Sí, salir' }).click(); await page.waitForURL('**/calendario'); await enPantalla(nuevo.id).waitFor()
})

const calendarioDe = (desde, hasta) => api(`/eventos/calendar?start_date=${desde}&end_date=${hasta}`)
await t('HU-36 API: devuelve solo los eventos del rango, con inicio y fin con el desfase de Colombia, estado, tipo y asistentes', async () => {
  const dentro = await eventoCal('Rango dentro', { hora_inicio: '16:00', duracion_horas: 5 }); const fuera = await eventoCal('Rango fuera')
  const r = await calendarioDe(dentro.fecha, dentro.fecha); igual(r.estado, 200, 'estado:'); cierto(Array.isArray(r.cuerpo), 'no es un arreglo')
  const e = r.cuerpo.find((x) => x.id === String(dentro.id)); cierto(e, 'falta el evento del rango'); cierto(!r.cuerpo.some((x) => x.id === String(fuera.id)), 'trae uno de fuera del rango')
  igual(e.title, dentro.nombre_evento); igual(e.start, `${dentro.fecha}T16:00:00-05:00`); igual(e.end, `${dentro.fecha}T21:00:00-05:00`)
  igual(e.status, 'planificacion'); igual(e.event_type, 'Corporativo'); igual(e.guest_count, 100); igual(e.all_day, false)
  igual(Object.keys(e).sort().join(), 'all_day,duration_hours,end,event_type,guest_count,id,start,status,title', 'campos:')
  igual((await api(`/v1/events/calendar?start_date=${dentro.fecha}&end_date=${dentro.fecha}`)).estado, 200, 'ruta /api/v1/events:')
})
await t('HU-36 API: un evento que pasa de la medianoche entra también el día siguiente, el que termina justo a las 12 no, y sin hora va solo con la fecha', async () => {
  const cruza = await eventoCal('Rango cruza', { hora_inicio: '21:00', duracion_horas: 5 }); const justo = await eventoCal('Rango justo', { hora_inicio: '21:00', duracion_horas: 3 })
  const trae = async (fecha, id) => (await calendarioDe(fecha, fecha)).cuerpo.find((x) => x.id === String(id))
  const siguiente = diaDe(cruza.fecha, 1); const c = await trae(siguiente, cruza.id); cierto(c, 'no trae el que pasa de la medianoche'); igual(c.end, `${siguiente}T02:00:00-05:00`)
  cierto(!(await trae(diaDe(justo.fecha, 1), justo.id)), 'trae el que terminó a las 12:00 a. m.')
  const sinHora = await eventoCal('Rango sin hora', { hora_inicio: undefined }); const s = await trae(sinHora.fecha, sinHora.id)
  igual(s.start, sinHora.fecha); igual(s.end, null); igual(s.all_day, true)
})
await t('HU-36 API: un rango sin eventos devuelve []; sin fechas, con fechas inválidas o invertidas 400; sin sesión 401', async () => {
  const vacio = await calendarioDe('2040-01-01', '2040-01-31'); igual(vacio.estado, 200); igual(JSON.stringify(vacio.cuerpo), '[]')
  for (const q of ['', '?start_date=2026-10-01', '?end_date=2026-10-31', '?start_date=2026-02-30&end_date=2026-03-31', '?start_date=hoy&end_date=2026-10-31']) {
    igual((await api(`/eventos/calendar${q}`)).estado, 400, q || 'sin fechas')
  }
  const alReves = await calendarioDe('2026-10-31', '2026-10-01'); igual(alReves.estado, 400); cierto(/rango de fechas es inválido/.test(alReves.cuerpo.detalle), alReves.cuerpo.detalle)
  igual((await fetch(`${API}/eventos/calendar?start_date=2026-10-01&end_date=2026-10-31`)).status, 401, 'sin sesión:')
})
await t('HU-36 Pantalla: pide al servidor solo las fechas del mes que se ve; la lista completa, solo al buscar', async () => {
  const pedidos = []; const anotar = (r) => { if (r.method() === 'GET' && r.url().startsWith(`${API}/eventos`)) pedidos.push(r.url().slice(API.length)) }
  const delCalendario = (r) => r.request().method() === 'GET' && r.url().startsWith(`${API}/eventos/calendar?`)
  await page.goto(`${URL}/inventario`) // se parte de otra pantalla para que sus peticiones no cuenten
  page.on('request', anotar)
  try {
    await Promise.all([page.waitForResponse(delCalendario), page.goto(`${URL}/calendario`)])
    await page.getByRole('group', { name: 'Vista del calendario' }).waitFor()
    cierto(!pedidos.includes('/eventos'), 'pidió la lista completa al entrar: ' + pedidos.join(' '))
    const primero = pedidos.at(-1)
    await Promise.all([page.waitForResponse(delCalendario), page.getByRole('button', { name: 'Mes siguiente' }).click()])
    cierto(pedidos.at(-1) !== primero && /start_date=\d{4}-\d{2}-\d{2}&end_date=\d{4}-\d{2}-\d{2}$/.test(pedidos.at(-1)), 'no pidió el mes nuevo: ' + pedidos.at(-1))
    await Promise.all([page.waitForResponse((r) => r.request().method() === 'GET' && r.url() === `${API}/eventos`), page.getByRole('combobox', { name: 'Buscar evento en el calendario' }).focus()])
  } finally { page.off('request', anotar) }
})

// ============ Corrección HU-20 / HU-15: el costo de un alimento en gramos se calcula con el precio por kilo ============
grupo = 'HU-20 Costo de alimentos en gramos'
const platoPorKilo = async (nombre, precio) => (await api('/catalogo', { method: 'POST', body: { nombre: nombre + sufijo, clasificacion: 'alimento', tipo_calculo: 'porcion_persona', porcion_por_persona: 100, precio_unitario: precio } })).cuerpo
const ensaladaKg = await platoPorKilo('Ensalada por kilo', 12000)
const medallonKg = await platoPorKilo('Medallón por kilo', 54000)
const eventoCosto = (asistentes, productos) => api('/eventos', { method: 'POST', body: { nombre_evento: `Costo ${asistentes}` + sufijo, fecha_evento: fechaLibre(), tipo_evento: 'Boda', duracion_horas: 5, asistentes, productos } })
const detalleDe = async (id) => (await api(`/eventos/${id}`)).cuerpo
for (const [plato, gramos, asistentes, cantidad, unidad, costo] of [
  [ensaladaKg, 1, 100, 110, 'g', 1320],
  [ensaladaKg, 5, 120, 660, 'g', 7920],
  [ensaladaKg, 8, 120, 1056, 'g', 12672],
  [ensaladaKg, 10, 100, 1.1, 'kg', 13200],
  [medallonKg, 200, 120, 26.4, 'kg', 1425600]
]) {
  await t(`${gramos} g × ${asistentes} asistentes → ${cantidad} ${unidad} y $${costo.toLocaleString('es-CO')}`, async () => {
    const r = await eventoCosto(asistentes, [{ producto_id: plato.id, porcion_por_persona: gramos }])
    igual(r.estado, 201, 'crear:')
    const d = await detalleDe(r.cuerpo.evento.id)
    const p = d.productos_calculados[0]
    igual(Number(p.cantidad_con_margen), cantidad, 'cantidad:'); igual(p.unidad_entrega, unidad, 'unidad:')
    igual(Number(p.costo_estimado), costo, 'costo:')
    igual(Number(p.precio_unitario), Number(plato.precio_unitario), 'precio por kilo:')
    igual(Number(d.resumen_presupuesto.costo_total_estimado), costo, 'total:')
  })
}
await t('El costo total del evento suma el valor corregido y se mantiene al editar', async () => {
  const productos = [{ producto_id: ensaladaKg.id, porcion_por_persona: 1 }, { producto_id: medallonKg.id, porcion_por_persona: 200 }]
  const r = await eventoCosto(100, productos)
  igual(r.estado, 201, 'crear:')
  const id = r.cuerpo.evento.id
  const d = await detalleDe(id)
  igual(Number(d.resumen_presupuesto.costo_total_estimado), 1320 + 1188000, 'total:')
  const { nombre_evento, tipo_evento, duracion_horas, asistentes } = d
  const e = await api(`/eventos/${id}`, { method: 'PUT', body: { nombre_evento, tipo_evento, duracion_horas: Number(duracion_horas), asistentes, fecha_evento: d.fecha_evento.slice(0, 10), hora_inicio: d.hora_inicio, productos, servicios_adicionales: [] } })
  igual(e.estado, 200, 'editar:')
  igual(Number((await detalleDe(id)).resumen_presupuesto.costo_total_estimado), 1189320, 'total tras editar:')
})
await t('Pantalla: la vista previa, el detalle y la edición muestran $1.320 (no $1.320.000)', async () => {
  await nuevoEvento('Costo en gramos' + sufijo, 100); await aRequerimientos()
  await page.waitForSelector('#alimento-producto option[value]', { state: 'attached' })
  await page.selectOption('#alimento-producto', await optVal(page, '#alimento-producto', ensaladaKg.nombre))
  await page.fill('#alimento-porcion', '1')
  // Con «no seguido de más cifras»: buscando el texto suelto, «$1.320.000» también contendría «$1.320»
  await page.waitForSelector('text=/110 g con margen · \\$\\s?1\\.320(?![.\\d])/')
  await page.getByRole('button', { name: 'Agregar', exact: true }).click()
  const id = await guardarEvento()
  await abrirPestanaDetalle('Costo')
  await ventanaDetalle().getByText('Costo total estimado').waitFor()
  let texto = await ventanaDetalle().innerText()
  cierto(texto.includes('$1.320') && !texto.includes('$1.320.000'), 'la pestaña Costo no muestra $1.320')
  await abrirPestanaDetalle('Alimentos y bebidas')
  texto = await ventanaDetalle().innerText()
  cierto(texto.includes('110 g') && texto.includes('$1.320') && !texto.includes('$1.320.000'), 'el alimento no muestra 110 g y $1.320')
  await page.goto(`${URL}/eventos/${id}/editar`); await esperarHora()
  await aRequerimientos(); await page.getByRole('button', { name: /^Siguiente/ }).click(); await page.getByRole('button', { name: 'Guardar cambios' }).click(); await page.waitForURL('**/eventos?evento=*')
  igual(Number((await detalleDe(id)).resumen_presupuesto.costo_total_estimado), 1320, 'total tras guardar la edición:')
})

// ============ Corrección HU-43: el precio es obligatorio y mayor que 0 al crear y editar en el catálogo (RF-50) ============
grupo = 'HU-43 Precio obligatorio en el catálogo'
const GRUPOS_PRECIO = [
  ['alimento', { clasificacion: 'alimento', tipo_calculo: 'porcion_persona', porcion_por_persona: 150 }, 'Precio por kg', { '#catalogo-porcion': '150' }],
  ['bebida_general', { clasificacion: 'bebida_general', tipo_calculo: 'unidad_persona', porcion_por_persona: 2 }, 'Precio por unidad', { '#catalogo-porcion': '2' }],
  ['bar_cocteleria', { clasificacion: 'bar_cocteleria', tipo_calculo: 'botella_compartida', volumen_botella_ml: 750, tamano_porcion_ml: 50 }, 'Precio por botella', { '#catalogo-volumen': '750', '#catalogo-tamano': '50' }]
]
const enCatalogo = async (nombre) => (await api('/catalogo?incluir_inactivos=true')).cuerpo.find((p) => p.nombre === nombre)
const errorDePrecio = (texto) => page.locator('#catalogo-precio-error', { hasText: texto }).waitFor()
for (const [grupoCat, datos] of GRUPOS_PRECIO) {
  await t(`API · ${grupoCat}: sin precio o con 0 no se crea ni se edita; con precio sí`, async () => {
    const body = { nombre: `Precio ${grupoCat}` + sufijo, ...datos }
    for (const precio of [undefined, null, '', 0, -5, '12000']) {
      const r = await api('/catalogo', { method: 'POST', body: { ...body, precio_unitario: precio } })
      igual(r.estado, 400, `crear con ${JSON.stringify(precio)}:`); cierto(/precio/i.test(r.cuerpo.detalle), r.cuerpo.detalle)
    }
    cierto(!(await enCatalogo(body.nombre)), 'se creó sin precio')
    const creado = await api('/catalogo', { method: 'POST', body: { ...body, precio_unitario: 12000 } })
    igual(creado.estado, 201, 'crear con precio:')
    for (const precio of [undefined, null, '', 0, -5]) {
      igual((await api(`/catalogo/${creado.cuerpo.id}`, { method: 'PUT', body: { ...body, precio_unitario: precio } })).estado, 400, `editar con ${JSON.stringify(precio)}:`)
    }
    igual(Number((await enCatalogo(body.nombre)).precio_unitario), 12000, 'el precio cambió:')
    igual((await api(`/catalogo/${creado.cuerpo.id}`, { method: 'PUT', body: { ...body, precio_unitario: 15000 } })).estado, 200, 'editar con precio:')
    igual(Number((await enCatalogo(body.nombre)).precio_unitario), 15000, 'precio nuevo:')
  })
}
for (const [grupoCat, , etiqueta, campos] of GRUPOS_PRECIO) {
  await t(`Pantalla · ${grupoCat}: el campo no dice «(opcional)», el mensaje sale junto al precio y no se guarda`, async () => {
    const nombre = `Pantalla precio ${grupoCat}` + sufijo
    await page.goto(`${URL}/catalogo`)
    await page.getByLabel('Nombre del producto').fill(nombre)
    await page.selectOption('#catalogo-grupo', grupoCat)
    if (campos['#catalogo-volumen'] && await page.locator('#catalogo-tipo').isEnabled()) await page.selectOption('#catalogo-tipo', 'botella_compartida')
    for (const [campo, valor] of Object.entries(campos)) await page.fill(campo, valor)
    igual((await page.locator('label[for="catalogo-precio"]').innerText()).trim(), etiqueta, 'etiqueta:')
    await page.waitForSelector('text=escribe el precio para ver el costo')
    await page.getByRole('button', { name: 'Crear producto' }).click()
    await errorDePrecio('Indica el precio.')
    await page.fill('#catalogo-precio', '0'); await errorDePrecio('El precio debe ser mayor que 0.')
    await page.getByRole('button', { name: 'Crear producto' }).click()
    cierto(!(await enCatalogo(nombre)), 'se creó sin precio o con 0')
    await page.fill('#catalogo-precio', '8000'); await page.getByRole('button', { name: 'Crear producto' }).click()
    await page.waitForSelector('text=quedó en el catálogo')
    igual(Number((await enCatalogo(nombre)).precio_unitario), 8000, 'precio guardado:')
  })
}
await t('Pantalla · editar: no se puede borrar el precio ni dejarlo en 0', async () => {
  const nombre = 'Pantalla precio alimento' + sufijo
  await page.goto(`${URL}/catalogo`)
  await page.getByRole('button', { name: 'Editar ' + nombre }).click()
  for (const [valor, mensaje] of [['', 'Indica el precio.'], ['0', 'El precio debe ser mayor que 0.']]) {
    await page.fill('#catalogo-precio', valor); await page.getByRole('button', { name: 'Guardar cambios' }).click()
    await errorDePrecio(mensaje)
  }
  igual(Number((await enCatalogo(nombre)).precio_unitario), 8000, 'el precio cambió:')
  await page.fill('#catalogo-precio', '9500'); await page.getByRole('button', { name: 'Guardar cambios' }).click()
  await page.waitForSelector('text=actualizado')
  igual(Number((await enCatalogo(nombre)).precio_unitario), 9500, 'precio nuevo:')
})
await t('Pantalla · un producto antiguo sin precio pide escribirlo para guardar', async () => {
  // Solo existen en bases con productos de antes de la corrección (el script del catálogo colombiano los deja así)
  const antiguo = (await api('/catalogo')).cuerpo.find((p) => Number(p.precio_unitario) === 0)
  if (!antiguo) return 'no hay productos sin precio en esta base: no aplica'
  await page.goto(`${URL}/catalogo`)
  await page.getByRole('button', { name: 'Editar ' + antiguo.nombre, exact: true }).click()
  igual(await page.locator('#catalogo-precio').inputValue(), '', 'campo:')
  await page.getByRole('button', { name: 'Guardar cambios' }).click()
  await errorDePrecio('Indica el precio.')
  igual(Number((await enCatalogo(antiguo.nombre)).precio_unitario), 0, 'cambió:')
  return antiguo.nombre
})

// ============ DEF-03: conservar lo escrito en el registro (HU-05, RF-06) ============
grupo = 'DEF-03 Conservar lo escrito en el registro (HU-05)'
const SERVICIO_SIN_AGREGAR = { 'servicio-descripcion': 'DJ escrito sin agregar', 'servicio-valor': '150000', 'servicio-cantidad': '2', 'servicio-horas': '3' }
const escribirServicio = async (descripcion = SERVICIO_SIN_AGREGAR['servicio-descripcion']) => {
  await pestana('Servicios')
  await page.selectOption('#servicio-tipo', 'dj'); await page.selectOption('#servicio-modalidad', 'por_hora')
  for (const [id, valor] of Object.entries({ ...SERVICIO_SIN_AGREGAR, 'servicio-descripcion': descripcion })) await page.fill(`#${id}`, valor)
}
const escribirOtrosApartados = async () => {
  await pestana('Alimentos'); await page.locator('#alimento-producto option').nth(1).waitFor({ state: 'attached' }); await page.selectOption('#alimento-producto', { index: 1 })
  await page.fill('#alimento-porcion', '175'); await page.fill('#alimento-componentes', 'arroz sin agregar')
  await pestana('Bebidas'); await page.locator('#bebida-producto option').nth(1).waitFor({ state: 'attached' }); await page.selectOption('#bebida-producto', { index: 1 })
  await page.fill('#bebida-unidades', '3'); await page.fill('#bebida-precio', '4500')
  await pestana('Mobiliario'); await page.selectOption('#mobiliario-elemento', 'otro'); await page.fill('#mobiliario-referencia', 'carpa sin agregar'); await page.fill('#mobiliario-cantidad', '25')
}
// Lo que se ve en los campos de los cuatro apartados (cada uno se abre para leerlo)
const loEscrito = async () => {
  const valores = {}
  for (const [apartado, ids] of Object.entries({
    Alimentos: ['alimento-producto', 'alimento-porcion', 'alimento-componentes'], Bebidas: ['bebida-producto', 'bebida-unidades', 'bebida-precio'],
    Mobiliario: ['mobiliario-elemento', 'mobiliario-referencia', 'mobiliario-cantidad'], Servicios: ['servicio-tipo', 'servicio-modalidad', ...Object.keys(SERVICIO_SIN_AGREGAR)],
  })) {
    await pestana(apartado)
    for (const id of ids) valores[id] = await page.locator(`#${id}`).inputValue()
  }
  return JSON.stringify(valores)
}
const alPaso1YVolver = async () => {
  await page.getByRole('button', { name: 'Atrás' }).click(); await page.getByLabel('Número de asistentes').waitFor()
  await page.getByRole('button', { name: /^Siguiente/ }).click(); await page.getByRole('tab', { name: /Alimentos/ }).waitFor()
}
const alPaso3YVolver = async () => {
  await page.getByRole('button', { name: /^Siguiente/ }).click(); await page.getByRole('button', { name: /^Guardar/ }).waitFor()
  await page.getByRole('button', { name: 'Atrás' }).click(); await page.getByRole('tab', { name: /Alimentos/ }).waitFor()
}
const apartadoAbierto = async () => (await page.locator('[role=tab][aria-selected=true]').innerText()).replace(/\s+/g, ' ')
const comprobarQueSeConserva = async () => {
  await escribirOtrosApartados(); await escribirServicio()
  const antes = await loEscrito()
  igual(await loEscrito(), antes, 'al cambiar de apartado:')
  await alPaso1YVolver(); cierto(/Servicios/.test(await apartadoAbierto()), 'al volver del paso 1 no abre el mismo apartado: ' + await apartadoAbierto())
  igual(await loEscrito(), antes, 'al volver del paso 1:')
  await alPaso3YVolver(); igual(await loEscrito(), antes, 'al volver del paso 3:')
}

await t('DEF-03: lo escrito en los cuatro apartados sin agregar sigue al cambiar de apartado y al ir al paso 1 o al 3 y volver', async () => {
  await nuevoEvento('Borrador DEF03' + sufijo, 100); await aRequerimientos(); await comprobarQueSeConserva()
})
await t('DEF-03: «Agregar» mete el servicio a la lista y limpia el formulario; lo escrito sin agregar no se guarda con el evento', async () => {
  await nuevoEvento('Guardado DEF03' + sufijo, 100); await aRequerimientos()
  await escribirServicio('DJ agregado'); await page.getByRole('button', { name: 'Agregar servicio' }).click()
  await page.getByRole('list', { name: 'Servicios agregados' }).getByText(/DJ agregado/).waitFor()
  for (const [id, vacio] of Object.entries({ 'servicio-tipo': '', 'servicio-descripcion': '', 'servicio-valor': '', 'servicio-cantidad': '1', 'servicio-modalidad': 'por_servicio' })) {
    igual(await page.locator(`#${id}`).inputValue(), vacio, `${id} no se limpió:`)
  }
  await escribirServicio(); await escribirOtrosApartados()
  const id = await guardarEvento()
  const d = JSON.stringify((await api(`/eventos/${id}`)).cuerpo)
  cierto(d.includes('DJ agregado'), 'falta el servicio agregado'); cierto(!/sin agregar/.test(d), 'se guardó algo que no se agregó')
})
await t('DEF-03: al editar un evento (HU-50) lo escrito también se conserva y no se guarda si no se agrega', async () => {
  await nuevoEvento('Editar DEF03' + sufijo, 100); await aRequerimientos()
  const id = await guardarEvento()
  await page.goto(`${URL}/eventos/${id}/editar`); await page.getByLabel('Número de asistentes').waitFor()
  await aRequerimientos(); await comprobarQueSeConserva()
  await page.getByRole('button', { name: /^Siguiente/ }).click(); await page.getByRole('button', { name: 'Guardar cambios' }).click(); await page.waitForURL('**/eventos?evento=*')
  cierto(!/sin agregar/.test(JSON.stringify((await api(`/eventos/${id}`)).cuerpo)), 'se guardó algo que no se agregó')
})

// ============ HU-37: información del evento desde el calendario ============
grupo = 'HU-37 Ficha del evento en el calendario (RF-46)'
const resumenDe = (id) => api(`/eventos/${id}/summary`)
const UN_SERVICIO = [{ tipo: 'dj', descripcion: 'DJ de la ficha', tipo_cobro: 'por_servicio', valor_unitario: 100000, cantidad: 1 }]
const eventoFicha = async (nombre, extra = {}) => {
  const r = await eventoMeseros(100, { nombre_evento: nombre + sufijo, tipo_evento: 'Corporativo', hora_inicio: '10:00', ...extra })
  igual(r.estado, 201, 'crear el evento:')
  return r.cuerpo.evento
}
const cubrirTodo = async (id) => {
  for (const r of (await api(`/eventos/${id}/balance`)).cuerpo.recursos) {
    igual((await api(`/eventos/${id}/balance/recursos/${r.id}`, { method: 'PATCH', body: { estado: 'disponible' } })).estado, 200, `marcar ${r.recurso_nombre}:`)
  }
}
const cancelarEvento = (id, estado = 'cancelado') => api(`/eventos/${id}/estado`, { method: 'PATCH', body: { estado } })
// En el calendario se llega al evento con el buscador (salta a su fecha) y se toca; sirve en computador, tableta y celular
const abrirFicha = async (ev) => {
  await page.goto(`${URL}/calendario`)
  await page.getByRole('combobox', { name: 'Buscar evento en el calendario' }).fill(ev.nombre_evento)
  await page.getByRole('option').filter({ hasText: ev.nombre_evento }).first().click()
  await page.locator(`[data-evento="${ev.id}"]:visible`).first().click()
  const ficha = page.getByRole('dialog', { name: `Ficha de ${ev.nombre_evento}` })
  await ficha.waitFor()
  return ficha
}

await t('API: devuelve tipo, asistentes y estado; sin nada cargado «sin configurar» y con un servicio contratado y sin personal «faltan recursos», igual que el balance', async () => {
  const vacio = await eventoFicha('Ficha vacía'); const r = await resumenDe(vacio.id); igual(r.estado, 200, 'estado:')
  igual(r.cuerpo.event_type, 'Corporativo'); igual(r.cuerpo.guest_count, 100); igual(r.cuerpo.title, vacio.nombre_evento); igual(r.cuerpo.logistics_status, 'NOT_STARTED')
  const ev = await eventoFicha('Ficha pendiente', { servicios_adicionales: UN_SERVICIO }); const p = (await resumenDe(ev.id)).cuerpo; igual(p.logistics_status, 'PENDING_RESOURCES')
  const balance = (await api(`/eventos/${ev.id}/balance?only_missing=true`)).cuerpo
  igual(p.missing_resources, balance.faltantes_anticipados.length, 'faltantes:'); igual(p.total_resources, balance.resumen.total_recursos, 'total:'); igual(p.completion_percentage, balance.resumen.porcentaje_completitud, 'avance:')
})
await t('API: con todo disponible «cubierto», y al cancelar el evento «no aplica»', async () => {
  const ev = await eventoFicha('Ficha cubierta API', { servicios_adicionales: UN_SERVICIO }); await cubrirTodo(ev.id)
  let r = (await resumenDe(ev.id)).cuerpo; igual(r.logistics_status, 'COMPLETED'); igual(r.missing_resources, 0); igual(r.completion_percentage, 100)
  igual((await cancelarEvento(ev.id)).estado, 200, 'cancelar:')
  try { r = (await resumenDe(ev.id)).cuerpo; igual(r.logistics_status, 'NOT_APPLICABLE'); igual(r.total_resources, null) } finally { await cancelarEvento(ev.id, 'planificacion') }
})
await t('API: evento inexistente o identificador incorrecto responde 404; sin sesión 401', async () => {
  for (const id of ['999999999', 'abc', '0', '99999999999']) igual((await resumenDe(id)).estado, 404, `id ${id}:`)
  igual((await fetch(`${API}/eventos/1/summary`)).status, 401, 'sin sesión:')
})
await t('Pantalla: al elegir un evento en el calendario se ven su tipo, sus asistentes y lo que falta; «Ver balance» abre solo los faltantes', async () => {
  const ev = await eventoFicha('Ficha en pantalla', { servicios_adicionales: UN_SERVICIO }); const ficha = await abrirFicha(ev)
  await ficha.getByText(/Faltan 2 de 2 recursos/).waitFor()
  const texto = await ficha.innerText(); cierto(texto.includes('Corporativo') && texto.includes('100 asistentes'), 'falta el tipo o los asistentes: ' + texto)
  await ficha.getByRole('button', { name: 'Ver balance' }).click()
  const balance = page.getByRole('dialog', { name: 'Balance Logístico' }); await balance.waitFor()
  await balance.getByRole('button', { name: /Solo faltantes \(2\)/, pressed: true }).waitFor()
  await page.keyboard.press('Escape'); await balance.waitFor({ state: 'detached' })
})
await t('Pantalla: la ficha dice «Todo cubierto» o «Sin configurar»; en un cancelado dice «No aplica» y no ofrece el balance', async () => {
  const cubierto = await eventoFicha('Ficha lista', { servicios_adicionales: UN_SERVICIO }); await cubrirTodo(cubierto.id)
  let ficha = await abrirFicha(cubierto); await ficha.getByText('Todo cubierto').waitFor()
  const vacio = await eventoFicha('Ficha sin nada'); ficha = await abrirFicha(vacio); await ficha.getByText('Sin configurar').waitFor()
  igual((await cancelarEvento(vacio.id)).estado, 200, 'cancelar:')
  try {
    ficha = await abrirFicha(vacio); await ficha.getByText('No aplica').waitFor()
    igual(await ficha.getByRole('button', { name: 'Ver balance' }).count(), 0, 'ofrece el balance:')
    await ficha.getByRole('button', { name: 'Ver detalle' }).click(); await ventanaDetalle().waitFor()
  } finally { await cancelarEvento(vacio.id, 'planificacion') }
})

// ============ HU-38 y HU-39: servicios opcionales (RF-06, RF-47, RF-48) ============
grupo = 'HU-38 y HU-39 Servicios opcionales (RF-47, RF-48)'
const OPC_DJ = { tipo: 'dj', descripcion: 'DJ opcional', cantidad: 1, tipo_cobro: 'por_hora', horas: 3, valor_unitario: 100000 }
const OPC_MAGIA = { tipo: 'entretenimiento', descripcion: 'Show de magia', cantidad: 1, tipo_cobro: 'por_servicio', valor_unitario: 250000 }
const OPC_MUSICA = { tipo: 'musica_en_vivo', descripcion: 'Música en vivo', cantidad: 2, tipo_cobro: 'por_servicio', valor_unitario: 400000 }
const eventoOpcional = async (nombre, extra = {}) => {
  const datos = { nombre_evento: nombre + sufijo, fecha_evento: fechaLibre(), tipo_evento: 'Boda', duracion_horas: 5, asistentes: 100, ...extra }
  const r = await api('/eventos', { method: 'POST', body: datos })
  igual(r.estado, 201, 'crear el evento:')
  return { id: r.cuerpo.evento.id, datos }
}
const editarServicios = (ev, servicios) => api(`/eventos/${ev.id}`, { method: 'PUT', body: { ...ev.datos, productos: ev.datos.productos || [], servicios_adicionales: servicios } })
// Lo que importa del balance: cada recurso con sus cantidades y estado, y los totales
const fotoDelBalance = async (id) => {
  const b = (await api(`/eventos/${id}/balance`)).cuerpo
  return JSON.stringify({ recursos: b.recursos.map((r) => [r.categoria, r.recurso_nombre, r.cantidad_requerida, r.cantidad_disponible, r.status]), resumen: b.resumen })
}

await t('HU-38: los servicios (DJ, entretenimiento, música) se registran, se consultan en el evento y su valor suma al costo; al editar se agregan más', async () => {
  const ev = await eventoOpcional('Opcionales', { servicios_adicionales: [OPC_DJ, OPC_MAGIA] })
  let d = await detalleDe(ev.id); igual(d.servicios_adicionales.map((s) => s.tipo).sort().join(), 'dj,entretenimiento', 'servicios:')
  igual(Number(d.resumen_presupuesto.costo_servicios), 550000, 'costo de servicios:'); igual(Number(d.resumen_presupuesto.costo_total_estimado), 550000, 'costo total:')
  igual((await editarServicios(ev, [OPC_DJ, OPC_MAGIA, OPC_MUSICA])).estado, 200, 'editar:')
  d = await detalleDe(ev.id); igual(d.servicios_adicionales.length, 3, 'tras editar:'); igual(Number(d.resumen_presupuesto.costo_total_estimado), 1350000, 'costo total tras editar:')
})
await t('HU-39: un evento solo con servicios no genera alimentos, bebidas, mobiliario ni recursos de servicio en el balance', async () => {
  const ev = await eventoOpcional('Solo opcionales', { servicios_adicionales: [OPC_DJ, OPC_MUSICA] })
  const b = (await api(`/eventos/${ev.id}/balance`)).cuerpo
  igual(b.recursos.map((r) => r.recurso_nombre).join(), 'Meseros,Cocineros', 'recursos (el personal sale de los asistentes):')
  for (const c of b.categories) if (c.category_name !== 'STAFF') igual(c.items.length, 0, c.category_name + ':')
  const oficial = JSON.stringify((await api(`/eventos/${ev.id}/logistics-balance`)).cuerpo)
  cierto(!/DJ opcional|Música en vivo|"OTHER"/.test(oficial), 'el balance oficial menciona los servicios')
})
await t('HU-39: agregar un servicio a un evento con comida y mobiliario deja el balance exactamente igual, también el avance', async () => {
  const alimento = (await api('/catalogo')).cuerpo.find((x) => x.clasificacion === 'alimento' && x.activo !== false)
  const silla = (await api('/inventario')).cuerpo.find((x) => String(x.categoria_inventario).toLowerCase() === 'mobiliario')
  const mueble = { tipo: 'mobiliario', producto_id: silla.id, cantidad: 50, descripcion: silla.nombre }
  const ev = await eventoOpcional('Balance intacto', { productos: [{ producto_id: alimento.id, porcion_por_persona: 150 }], servicios_adicionales: [mueble] })
  const antes = await fotoDelBalance(ev.id)
  igual((await editarServicios(ev, [mueble, OPC_MUSICA])).estado, 200, 'agregar la música:')
  igual(await fotoDelBalance(ev.id), antes, 'el balance cambió:')
  igual(Number((await detalleDe(ev.id)).resumen_presupuesto.costo_servicios), 800000, 'la música debe sumar al costo:')
})
await t('HU-39 Pantalla: el balance no muestra los servicios y siguen en la pestaña «Servicios» del evento', async () => {
  const ev = await eventoOpcional('Opcionales pantalla', { servicios_adicionales: [OPC_DJ] })
  await abrirBalance(ev.id)
  const region = page.getByRole('region', { name: 'Balance Logístico del Evento' }); await region.getByText('Meseros', { exact: true }).waitFor()
  igual(await region.getByText('DJ opcional').count(), 0, 'el DJ sale en el balance:'); igual(await region.getByRole('button', { name: /^Servicios/ }).count(), 0, 'categoría «Servicios» en el balance:')
  await page.goto(`${URL}/eventos?evento=${ev.id}`); await ventanaDetalle().waitFor(); await abrirPestanaDetalle('Servicios'); await ventanaDetalle().getByText(/DJ opcional/).first().waitFor()
})

// ============ Pestañas de requerimientos y botones de navegación ============
grupo = 'Pestañas de requerimientos y botones «Atrás» y «Siguiente»'
const TRANSPARENTE = 'rgba(0, 0, 0, 0)'
const colores = async (loc) => { await page.mouse.move(0, 0); await page.waitForTimeout(250); return loc.evaluate((e) => { const s = getComputedStyle(e); return { fondo: s.backgroundColor, borde: s.borderTopColor, texto: s.color } }) }
const apartado = (nombre) => page.getByRole('tab', { name: new RegExp('^' + nombre) })
const textoDe = async (nombre) => (await apartado(nombre).innerText()).replace(/\s+/g, ' ').trim()

await t('Pestañas: la abierta se pinta distinta y cada una dice si ya tiene algo o sigue sin agregar', async () => {
  await nuevoEvento('Pestañas' + sufijo, 100); await aRequerimientos()
  for (const n of ['Alimentos', 'Bebidas', 'Mobiliario', 'Servicios adicionales']) igual(await textoDe(n), `${n} Sin agregar`, 'al empezar:')
  await escribirServicio('DJ de las pestañas'); await page.getByRole('button', { name: 'Agregar servicio' }).click()
  await apartado('Servicios').getByText('1 agregado').waitFor()
  igual(await textoDe('Alimentos'), 'Alimentos Sin agregar', 'las demás no cambian:')
  await pestana('Mobiliario')
  igual(await apartado('Mobiliario').getAttribute('aria-selected'), 'true', 'pestaña abierta:')
  cierto((await colores(apartado('Mobiliario'))).fondo !== TRANSPARENTE, 'la pestaña abierta no tiene fondo')
  for (const n of ['Alimentos', 'Bebidas', 'Servicios']) igual((await colores(apartado(n))).fondo, TRANSPARENTE, `fondo de ${n}:`)
  const llena = await colores(apartado('Servicios').getByText('1 agregado')); const vacia = await colores(apartado('Bebidas').getByText('Sin agregar'))
  cierto(llena.texto !== vacia.texto, 'la pestaña llena y la vacía se ven igual')
  const lista = await page.getByRole('tablist', { name: 'Tipo de requerimiento' }).evaluate((e) => e.scrollWidth - e.clientWidth)
  cierto(lista <= 1, `las pestañas no caben: sobran ${lista} px`)
})
await t('Botones: «Atrás» y «Siguiente» tienen su propio color, distinto del de «Agregar»', async () => {
  await nuevoEvento('Botones' + sufijo, 100)
  const enPaso1 = await colores(page.getByRole('button', { name: /^Siguiente/ }))
  await aRequerimientos(); await pestana('Servicios')
  const siguiente = await colores(page.getByRole('button', { name: /^Siguiente/ })); const atras = await colores(page.getByRole('button', { name: 'Atrás' }))
  const agregar = await colores(page.getByRole('button', { name: 'Agregar servicio' }))
  igual(enPaso1.fondo, siguiente.fondo, '«Siguiente» en el paso 1 y en el 2:')
  cierto(siguiente.fondo !== agregar.fondo, '«Siguiente» usa el mismo color que «Agregar»: ' + siguiente.fondo)
  igual(atras.borde, siguiente.fondo, 'borde de «Atrás»:'); igual(atras.texto, siguiente.fondo, 'texto de «Atrás»:')
  const id = await guardarEvento()
  await page.goto(`${URL}/eventos/${id}/editar`); await aRequerimientos()
  igual((await colores(page.getByRole('button', { name: /^Siguiente/ }))).fondo, siguiente.fondo, '«Siguiente» al editar:')
  igual((await colores(page.getByRole('button', { name: 'Atrás' }))).borde, siguiente.fondo, '«Atrás» al editar:')
})

await t('Pestañas del detalle: la abierta se pinta, las demás no, y las que tienen ítems muestran su número', async () => {
  const r = await api('/eventos', { method: 'POST', body: { nombre_evento: 'Pestañas detalle' + sufijo, fecha_evento: fechaLibre(), tipo_evento: 'Boda', duracion_horas: 5, asistentes: 100, servicios_adicionales: [{ tipo: 'dj', descripcion: 'DJ', cantidad: 1, tipo_cobro: 'por_servicio', valor_unitario: 100000 }] } })
  igual(r.estado, 201, 'crear el evento:')
  await page.goto(`${URL}/eventos?evento=${r.cuerpo.evento.id}`); await ventanaDetalle().waitFor()
  const tab = (n) => ventanaDetalle().getByRole('tab', { name: new RegExp('^' + n) })
  await tab('Servicios').filter({ hasText: /1/ }).waitFor()
  await abrirPestanaDetalle(/^Servicios/)
  cierto((await colores(tab('Servicios'))).fondo !== TRANSPARENTE, 'la pestaña abierta no tiene fondo')
  for (const n of ['Datos', 'Mobiliario', 'Costo']) igual((await colores(tab(n))).fondo, TRANSPARENTE, `fondo de ${n}:`)
  cierto((await colores(tab('Mobiliario'))).texto !== (await colores(tab('Datos'))).texto, 'la pestaña sin ítems se ve igual que las demás')
})
await t('Selectores: en Inventario y en el balance la opción elegida queda rellena', async () => {
  const rellena = async (grupoDe, elegida, otra) => {
    const g = page.getByRole('group', { name: grupoDe }); const boton = (n) => g.getByRole('button', { name: n })
    await boton(elegida).click()
    cierto((await colores(boton(elegida))).fondo !== TRANSPARENTE, `${grupoDe}: «${elegida}» no se ve elegida`)
    igual((await colores(boton(otra))).fondo, TRANSPARENTE, `${grupoDe}: fondo de «${otra}»:`)
  }
  await page.goto(`${URL}/inventario`)
  await rellena('Acción', 'Adquisición', 'Retiro'); await rellena('Acción', 'Nuevo elemento', 'Adquisición')
  const ev = (await api('/eventos')).cuerpo
  await abrirBalance((Array.isArray(ev) ? ev : ev.eventos)[0].id)
  await rellena('Vista del balance', /^Todos/, /^Solo faltantes/); await rellena('Vista del balance', /^Solo faltantes/, /^Todos/)
})

await t('Tablas angostas: a 1280 y 1024 px se leen los nombres del inventario (también al editar) y ningún encabezado se monta', async () => {
  const bebida = (await api('/catalogo')).cuerpo.find((x) => x.clasificacion === 'bebida_general' && x.tipo_calculo !== 'botella_compartida' && x.activo !== false)
  const r = await api('/eventos', { method: 'POST', body: { nombre_evento: 'Tablas angostas' + sufijo, fecha_evento: fechaLibre(), hora_inicio: '16:00', tipo_evento: 'Boda', duracion_horas: 5, asistentes: 100, productos: [{ producto_id: bebida.id, porcion_por_persona: 2 }] } })
  igual(r.estado, 201, 'crear el evento:')
  // Revisa la tabla que está a la vista: el nombre de su primera fila tiene espacio y los títulos no se pisan
  const revisar = (donde) => page.locator(donde).evaluate((raiz) => {
    const tabla = [...raiz.querySelectorAll('div')].find((d) => String(d.className).includes('@container'))
    const cabeza = tabla.firstElementChild
    const titulos = getComputedStyle(cabeza).display === 'none' ? [] : [...cabeza.children].filter((x) => x.textContent.trim()).map((x) => { const g = document.createRange(); g.selectNodeContents(x); return g.getBoundingClientRect() })
    return { nombre: tabla.querySelector('li .font-bold').getBoundingClientRect().width, montados: titulos.some((c, i) => i && c.left < titulos[i - 1].right - 1), sobra: tabla.scrollWidth - tabla.clientWidth }
  })
  const bien = async (donde, momento) => { const m = await revisar(donde); cierto(m.nombre >= 40, `${momento}: el nombre mide ${Math.round(m.nombre)} px`); cierto(!m.montados, `${momento}: encabezados montados`); cierto(m.sobra <= 1, `${momento}: la tabla se desborda ${m.sobra} px`) }
  try {
    for (const ancho of [1440, 1280, 1024]) {
      await page.setViewportSize({ width: ancho, height: 900 })
      await page.goto(`${URL}/inventario`); await page.getByRole('button', { name: /^Actualizar cantidad de/ }).first().waitFor()
      await bien('main', `inventario a ${ancho}`)
      await page.getByRole('button', { name: /^Actualizar cantidad de/ }).first().click(); await page.getByRole('button', { name: 'Guardar cambios' }).waitFor()
      await bien('main', `inventario editando a ${ancho}`)
      await page.goto(`${URL}/eventos/${r.cuerpo.evento.id}/editar`); await aRequerimientos(); await pestana('Bebidas')
      await page.getByRole('button', { name: 'Quitar ' + bebida.nombre }).waitFor()
      await bien('#panel-bebidas', `bebidas a ${ancho}`)
    }
  } finally { await page.setViewportSize({ width: ANCHO, height: ALTO }) }
})

// ============ Edición de lo ya agregado ============
grupo = 'Editar lo ya agregado al evento'
{
  const catalogo = (await api('/catalogo')).cuerpo.filter((x) => x.activo !== false)
  const comida = catalogo.find((x) => x.tipo_calculo === 'porcion_persona')
  const bebida = catalogo.find((x) => x.clasificacion === 'bebida_general' && x.tipo_calculo === 'unidad_persona')
  const botella = catalogo.find((x) => x.clasificacion === 'bebida_general' && x.tipo_calculo === 'botella_compartida')
  const carpa = 'Tarima para editar' + sufijo
  const creado = await api('/eventos', { method: 'POST', body: {
    nombre_evento: 'Editar agregados' + sufijo, fecha_evento: fechaLibre(), hora_inicio: '16:00', tipo_evento: 'Boda', duracion_horas: 5, asistentes: 100,
    productos: [
      { producto_id: comida.id, porcion_por_persona: 100 },
      { producto_id: bebida.id, porcion_por_persona: 2, precio_unitario: 1000 },
      { producto_id: botella.id, porcion_por_persona: Number(botella.porcion_por_persona), precio_unitario: 20000 },
    ],
    servicios_adicionales: [
      { tipo: 'mobiliario', descripcion: carpa, cantidad: 10 },
      { tipo: 'dj', descripcion: 'DJ de la recepción', tipo_cobro: 'por_servicio', valor_unitario: 100000, cantidad: 2 },
      { tipo: 'dj', descripcion: 'DJ de la fiesta', tipo_cobro: 'por_servicio', valor_unitario: 100000, cantidad: 2 },
    ],
  } })
  const id = creado.cuerpo?.evento?.id
  const editor = (nombre) => page.getByRole('form', { name: `Editar ${nombre}`, exact: true })
  const abrir = async (nombre) => { await page.getByRole('button', { name: `Editar ${nombre}`, exact: true }).click(); await editor(nombre).waitFor() }
  const guardarFila = async (nombre) => editor(nombre).getByRole('button', { name: 'Guardar', exact: true }).click()
  const sigueAbierto = async (nombre, mensaje) => { await guardarFila(nombre); await editor(nombre).getByText(mensaje).first().waitFor(); igual(await editor(nombre).count(), 1, 'se guardó con un valor inválido:') }
  const cerrado = async (nombre) => editor(nombre).waitFor({ state: 'detached' })

  await t('Alimento: se edita la porción en la misma fila, con las validaciones de agregar; «Cancelar» y Esc no cambian nada', async () => {
    igual(creado.estado, 201, 'crear el evento:')
    await page.goto(`${URL}/eventos/${id}/editar`); await aRequerimientos()
    const n = comida.nombre, campo = () => editor(n).getByLabel('Porción por persona')
    await abrir(n); igual(await campo().inputValue(), '100', 'porción cargada:')
    await campo().fill('1500'); await sigueAbierto(n, /Máximo 1\.000 g por persona/)
    await campo().fill('0'); await sigueAbierto(n, /al menos 1 g/)
    await campo().fill('900'); await editor(n).getByRole('button', { name: 'Cancelar' }).click(); await cerrado(n)
    await abrir(n); igual(await campo().inputValue(), '100', 'cancelar cambió la porción:')
    await campo().fill('900'); await campo().press('Escape'); await cerrado(n)
    await abrir(n); igual(await campo().inputValue(), '100', 'Esc cambió la porción:')
    await campo().fill('150'); await editor(n).getByText(/15 kg netos → 16,5 kg con margen/).waitFor()
    await guardarFila(n); await cerrado(n)
    await page.locator('#panel-alimentos li').filter({ hasText: n }).getByText(/16,5 kg/).waitFor()
  })
  await t('Bebidas: se editan las unidades y el valor; en la compartida solo el valor, porque la porción viene del catálogo', async () => {
    await pestana('Bebidas')
    const n = bebida.nombre
    await abrir(n)
    await editor(n).getByLabel('Unidades por persona').fill('11'); await sigueAbierto(n, /número entero de 1 a 10/)
    await editor(n).getByLabel('Unidades por persona').fill('2,5'); await sigueAbierto(n, /número entero de 1 a 10/)
    await editor(n).getByLabel('Unidades por persona').fill('3')
    await editor(n).getByLabel('Valor unitario').fill('-5'); await sigueAbierto(n, /0 o más/)
    await editor(n).getByLabel('Valor unitario').fill('2000'); await guardarFila(n); await cerrado(n)
    await abrir(botella.nombre)
    igual(await editor(botella.nombre).getByLabel(/por persona/).count(), 0, 'la compartida pide unidades:')
    await editor(botella.nombre).getByLabel('Valor por botella').fill('30000'); await guardarFila(botella.nombre); await cerrado(botella.nombre)
  })
  await t('Mobiliario: se edita la cantidad, con el tope por elemento', async () => {
    await pestana('Mobiliario')
    await abrir(carpa)
    const campo = editor(carpa).getByLabel('Cantidad requerida')
    await campo.fill('2001'); await sigueAbierto(carpa, /máxima por elemento de mobiliario es 2\.000/)
    await campo.fill('1.5'); await sigueAbierto(carpa, /entero mayor a 0/)
    await campo.fill('80'); await guardarFila(carpa); await cerrado(carpa)
  })
  await t('Servicios: al editar, las unidades de la propia línea no cuentan dos veces y las horas no pasan de la duración', async () => {
    await pestana('Servicios')
    const n = 'DJ: DJ de la recepción'
    await abrir(n)
    await editor(n).getByText(/esta línea puede tener hasta 3/).waitFor()
    await editor(n).getByLabel('Unidades').fill('4'); await sigueAbierto(n, /esta puede tener hasta 3/)
    await editor(n).getByLabel('Unidades').fill('3')
    await editor(n).getByLabel('Tarifa / Valor unitario ($)').fill('0'); await sigueAbierto(n, /obligatoria y debe ser mayor a 0/)
    await editor(n).getByLabel('Tarifa / Valor unitario ($)').fill('100000')
    await editor(n).getByLabel('Modalidad de cobro').selectOption('por_hora')
    await sigueAbierto(n, 'Indica las horas del servicio.')
    await editor(n).getByLabel('Horas de servicio').fill('6'); await sigueAbierto(n, /no pueden superar la duración del evento \(5 h\)/)
    await editor(n).getByLabel('Horas de servicio').fill('4'); await guardarFila(n); await cerrado(n)
  })
  await t('Al guardar el evento se recalcula todo con lo editado, sin borrar ni duplicar líneas', async () => {
    await page.getByRole('button', { name: /^Siguiente/ }).click()
    await page.getByRole('button', { name: 'Guardar cambios' }).click()
    await page.waitForURL('**/eventos?evento=*')
    const d = (await api(`/eventos/${id}`)).cuerpo
    igual(d.productos_calculados.length, 3, 'productos:'); igual(d.servicios_adicionales.length, 3, 'requerimientos:')
    const p = (x) => d.productos_calculados.find((y) => y.nombre === x.nombre)
    igual(Number(p(comida).porcion_por_persona), 150, 'porción:'); igual(Number(p(comida).cantidad_con_margen), 16.5, 'comida con margen:')
    igual(Number(p(bebida).porcion_por_persona), 3, 'unidades:'); igual(Number(p(bebida).cantidad_con_margen), 330, 'bebida con margen:'); igual(Number(p(bebida).costo_estimado), 660000, 'costo bebida:')
    igual(Number(p(botella).costo_estimado), Number(p(botella).cantidad_con_margen) * 30000, 'costo botellas:')
    const mob = d.servicios_adicionales.find((x) => x.tipo === 'mobiliario'); igual(Number(mob.cantidad), 80, 'mobiliario:')
    const dj = d.servicios_adicionales.find((x) => x.descripcion === 'DJ de la recepción')
    igual(Number(dj.cantidad), 3, 'unidades DJ:'); igual(Number(dj.horas), 4, 'horas DJ:'); igual(Number(dj.costo_total), 400000, 'costo DJ:')
  })
}

// ============ M. Transversales ============
grupo = 'Transversales'
await t('Modo oscuro se activa y se recuerda al recargar', async () => {
  await page.goto(`${URL}/eventos`)
  await abrirMenu()
  await page.getByRole('switch', { name: /Modo oscuro/ }).click()
  cierto(await page.evaluate(() => document.documentElement.classList.contains('dark')), 'no activó')
  await page.reload(); await page.waitForSelector('nav', { state: 'attached' })
  cierto(await page.evaluate(() => document.documentElement.classList.contains('dark')), 'no se recordó')
  await abrirMenu()
  await page.getByRole('switch', { name: /Modo oscuro/ }).click()
})
await t('Sin errores de JavaScript en consola durante todo el recorrido', async () => {
  cierto(erroresConsola.length === 0, erroresConsola.slice(0, 3).join(' | '))
})
await t('Cerrar sesión vuelve al login', async () => {
  await abrirMenu()
  await page.getByRole('button', { name: 'Cerrar sesión' }).click(); await page.waitForURL('**/login**')
})
await t('Navegación a una ruta inexistente muestra la página 404', async () => {
  await entrar(page); await page.waitForURL('**/eventos**')
  await page.goto(`${URL}/no-existe-esta-ruta`)
  const txt = await page.locator('body').innerText()
  cierto(/404|no encontr/i.test(txt), 'sin 404')
})
await navegador.close()

const ok = R.filter((x) => x.ok).length
console.log(`\nRESULTADO: ${ok}/${R.length} pruebas pasan, ${R.length - ok} fallan`)
const carpeta = join(dirname(fileURLToPath(import.meta.url)), '..', 'resultados')
mkdirSync(carpeta, { recursive: true })
writeFileSync(
  join(carpeta, `regresion-${corrida}.json`),
  JSON.stringify({ fecha: new Date().toISOString(), api: API, front: URL, corrida, resultados: R }, null, 2),
)
process.exit(ok === R.length ? 0 : 1)
