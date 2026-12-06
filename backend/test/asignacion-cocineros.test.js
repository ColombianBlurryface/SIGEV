/**
 * Pruebas de HU-56 · Asignar cocineros a un evento y gestionar su estado (RF-63, RN-05, RN-21).
 * Se corren con:  npm test  (desde backend/). Usan una base falsa; los cruces de horario contra la base real se prueban en ../qa.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { ROLES_ASIGNABLES, validarAsignacion } = require('../src/config/reglasAsignacionPersonal');
const {
  armarAsignacion, asignarCocineros, asignarMeseros, cambiarEstadoCocinero, cambiarEstadoMesero, cambiarEstadoPersonal,
  listarCocinerosDisponibles
} = require('../src/controllers/asignacionPersonalController');
const eventosRoutes = require('../src/routes/eventosRoutes');
const pool = require('../src/config/db');

const respuesta = () => {
  const r = { codigo: 200, cuerpo: null };
  r.status = (c) => { r.codigo = c; return r; };
  r.json = (d) => { r.cuerpo = d; return r; };
  return r;
};

/** Base falsa: guarda las consultas y responde lo mínimo que necesita el controlador */
const baseFalsa = ({ asistentes = 100, filas = [], validos = null, estadoAsignacion = null } = {}) => {
  const consultas = [];
  const query = async (sql, params) => {
    consultas.push({ sql, params });
    if (/FROM eventos WHERE id/.test(sql)) return { rows: [{ id: 10, asistentes, estado: 'planificacion', duracion_horas: 4 }] };
    if (/SELECT id FROM personal WHERE id = ANY/.test(sql)) return { rows: (validos ?? params[0]).map((id) => ({ id })) };
    if (/SELECT ep\.estado, p\.nombre_completo, p\.rol/.test(sql)) return { rows: estadoAsignacion ? [estadoAsignacion] : [] };
    if (/SELECT p\.id, p\.nombre_completo, p\.contacto, ep\.estado/.test(sql)) return { rows: filas.filter((f) => f.rol === params[1]) };
    return { rows: [], rowCount: 0 };
  };
  return { consultas, query, connect: async () => ({ query, release: () => {} }) };
};

const ejecutar = async (controlador, base, req) => {
  const original = { query: pool.query, connect: pool.connect };
  Object.assign(pool, { query: base.query, connect: base.connect });
  const res = respuesta();
  try { await controlador(req, res); } finally { Object.assign(pool, original); }
  return res;
};
const persona = (id, rol, estado = 'confirmado') => ({ id, rol, nombre_completo: `Persona ${id}`, contacto: '3001234567', estado });
const ids = (n) => Array.from({ length: n }, (_, i) => i + 1);

test('cada rol requiere lo suyo: 100 asistentes → 5 meseros y 8 cocineros (RN-05: 2 por cada 25, hacia arriba)', () => {
  assert.equal(ROLES_ASIGNABLES.mesero.requeridos(100), 5);
  assert.equal(ROLES_ASIGNABLES.cocinero.requeridos(100), 8);
  assert.equal(ROLES_ASIGNABLES.cocinero.requeridos(40), 4);
  assert.equal(ROLES_ASIGNABLES.cocinero.requeridos(51), 6);
});

test('los mensajes de validación hablan del rol que se está asignando (y los de meseros no cambian)', () => {
  assert.match(validarAsignacion({ personal_ids: [1, 1] }, 'cocinero').error, /El cocinero con ID 1 está repetido/);
  assert.match(validarAsignacion({}, 'cocinero').error, /ids de los cocineros/);
  assert.match(validarAsignacion({ personal_ids: [1, 1] }).error, /El mesero con ID 1 está repetido/);
});

test('la asignación de cocineros solo cuenta cocineros y dice cuántos faltan; quien «no puede» no cuenta', async () => {
  const filas = [persona(1, 'cocinero'), persona(2, 'cocinero', 'por_confirmar'), persona(3, 'cocinero', 'no_puede'), persona(4, 'mesero')];
  const a = await armarAsignacion(baseFalsa({ filas }), 10, 100, 'cocinero');
  assert.deepEqual([a.rol, a.requeridos, a.cocineros_requeridos, a.total_asignados, a.total_utiles, a.confirmados, a.no_pueden], ['cocinero', 8, 8, 3, 2, 1, 1]);
  assert.equal(a.deficit, 6);
  assert.equal(a.alerta_personal.mensaje, 'Faltan 6 cocineros para cumplir con el estándar requerido para 100 asistentes (2 por cada 25 asistentes).');
  assert.deepEqual(a.cocineros_asignados.map((p) => p.id), [1, 2, 3]);
  assert.equal(a.meseros_asignados, undefined);

  const m = await armarAsignacion(baseFalsa({ filas }), 10, 100);
  assert.deepEqual([m.rol, m.meseros_requeridos, m.total_asignados, m.deficit], ['mesero', 5, 1, 4]);
});

test('tope: no se asignan más cocineros que los requeridos (8 para 100 asistentes) y no se escribe nada', async () => {
  const base = baseFalsa();
  const res = await ejecutar(asignarCocineros, base, { params: { id: '10' }, body: { personal_ids: ids(9) } });
  assert.equal(res.codigo, 400);
  assert.equal(res.cuerpo.detalle, 'Este evento requiere 8 cocineros (2 por cada 25 asistentes): no puedes asignar más (enviaste 9).');
  assert.ok(!base.consultas.some((c) => /^\s*(DELETE|INSERT)/.test(c.sql)));
  assert.equal((await ejecutar(asignarCocineros, baseFalsa(), { params: { id: '10' }, body: { personal_ids: ids(8) } })).codigo, 200);
});

for (const [nombre, controlador, rol] of [['cocineros', asignarCocineros, 'cocinero'], ['meseros', asignarMeseros, 'mesero']]) {
  test(`guardar los ${nombre} solo borra asignaciones de ${nombre}: el otro rol no se toca`, async () => {
    const base = baseFalsa();
    const res = await ejecutar(controlador, base, { params: { id: '10' }, body: { personal_ids: [1, 2] } });
    assert.equal(res.codigo, 200);
    const borrado = base.consultas.find((c) => /DELETE FROM evento_personal/.test(c.sql));
    assert.match(borrado.sql, /personal_id IN \(SELECT id FROM personal WHERE rol = \$3\)/);
    assert.deepEqual(borrado.params, [10, [1, 2], rol]);
    // También las lecturas previas (quién «no puede», quién es válido) miran solo ese rol
    for (const c of base.consultas.filter((q) => /p\.rol = \$2|rol = \$2/.test(q.sql) && q.params)) assert.equal(c.params[1], rol, c.sql);
  });
}

test('no se puede asignar como cocinero a quien no es cocinero activo (400 con sus ids)', async () => {
  const res = await ejecutar(asignarCocineros, baseFalsa({ validos: [1] }), { params: { id: '10' }, body: { personal_ids: [1, 7] } });
  assert.equal(res.codigo, 400);
  assert.equal(res.cuerpo.detalle, 'Uno o más cocineros no son válidos o están inactivos (ids: 7).');
});

test('los candidatos a cocinero se consultan por el rol cocinero y la respuesta trae los requeridos', async () => {
  const base = baseFalsa();
  const res = await ejecutar(listarCocinerosDisponibles, base, { params: { id: '10' } });
  assert.equal(res.codigo, 200);
  assert.deepEqual([res.cuerpo.rol, res.cuerpo.requeridos, res.cuerpo.cocineros_requeridos], ['cocinero', 8, 8]);
  assert.deepEqual(base.consultas.find((c) => /FROM personal WHERE activo = true AND rol = \$1/.test(c.sql)).params, ['cocinero']);
});

test('cambiar el estado: cada ruta mira su rol; la ruta general /staff sirve para cualquiera', async () => {
  for (const [controlador, rol] of [[cambiarEstadoCocinero, 'cocinero'], [cambiarEstadoMesero, 'mesero'], [cambiarEstadoPersonal, null]]) {
    const base = baseFalsa({ estadoAsignacion: { estado: 'por_confirmar', nombre_completo: 'Rosa', rol: rol ?? 'cocinero' } });
    const res = await ejecutar(controlador, base, { params: { id: '10', personalId: '3' }, body: { estado: 'confirmado' } });
    assert.equal(res.codigo, 200, String(rol));
    assert.equal(res.cuerpo.estado, 'confirmado');
    assert.equal(res.cuerpo.rol, rol ?? 'cocinero');
    assert.equal(res.cuerpo.asignacion.rol, rol ?? 'cocinero');
    assert.deepEqual(base.consultas.find((c) => /SELECT ep\.estado, p\.nombre_completo/.test(c.sql)).params, [10, 3, rol]);
  }
  const sin = await ejecutar(cambiarEstadoCocinero, baseFalsa(), { params: { id: '10', personalId: '3' }, body: { estado: 'confirmado' } });
  assert.equal(sin.codigo, 404);
  assert.equal(sin.cuerpo.detalle, 'Ese cocinero no está asignado a este evento.');
});

test('las rutas de cocineros existen y la general /staff usa el cambio de estado para cualquier rol', () => {
  const rutas = eventosRoutes.stack.filter((c) => c.route).flatMap((c) => Object.keys(c.route.methods).map((m) => `${m.toUpperCase()} ${c.route.path}`));
  for (const r of ['GET /:id/cocineros', 'GET /:id/cocineros/disponibles', 'PUT /:id/cocineros', 'POST /:id/cocineros', 'PATCH /:id/cocineros/:personalId/estado', 'PATCH /:id/staff/:personalId/status']) {
    assert.ok(rutas.includes(r), r);
  }
});
