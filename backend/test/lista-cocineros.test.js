/**
 * Pruebas de HU-57 · Consultar la lista de cocineros programados (RF-64). Se corren con:  npm test  (desde backend/)
 * Es lo mismo que HU-30 de meseros: la «foto» actual de quienes están asignados al evento, con su estado y sin historial.
 * Usan una base falsa; contra la base real se prueba en ../qa.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { listarChecklistCocineros, listarChecklistMeseros } = require('../src/controllers/asignacionPersonalController');
const eventosRoutes = require('../src/routes/eventosRoutes');
const pool = require('../src/config/db');

const PERSONAL = [
  { id: 1, rol: 'cocinero', nombre_completo: 'Julián Pérez', contacto: '3207654321', estado: 'confirmado' },
  { id: 2, rol: 'cocinero', nombre_completo: 'Rosa Martínez', contacto: '3159876543', estado: 'por_confirmar' },
  { id: 3, rol: 'cocinero', nombre_completo: 'Teo Ruiz', contacto: '3001112233', estado: 'no_puede' },
  { id: 4, rol: 'mesero', nombre_completo: 'Camila Gómez', contacto: '3102345678', estado: 'confirmado' }
];

const ejecutar = async (controlador, id, { existe = true, asignados = PERSONAL } = {}) => {
  const consultas = [];
  const original = pool.query;
  pool.query = async (sql, params) => {
    consultas.push({ sql, params });
    if (/FROM eventos WHERE id/.test(sql)) return { rows: existe ? [{ id: 10, asistentes: 100, estado: 'planificacion' }] : [] };
    return { rows: asignados.filter((p) => p.rol === params[1]) };
  };
  const res = { codigo: 200, cuerpo: null };
  res.status = (c) => { res.codigo = c; return res; };
  res.json = (d) => { res.cuerpo = d; return res; };
  try { await controlador({ params: { id } }, res); } finally { pool.query = original; }
  return { ...res, consultas };
};

test('HU-57 escenario 1: la lista trae cada cocinero asignado con nombre, contacto y estado, y ningún mesero', async () => {
  const r = await ejecutar(listarChecklistCocineros, '10');
  assert.equal(r.codigo, 200);
  assert.equal(r.cuerpo.event_id, 10);
  assert.equal(r.cuerpo.total_assigned, 3);
  assert.deepEqual(r.cuerpo.staff_checklist.map((c) => [c.staff_id, c.full_name, c.contact_info, c.assignment_status]), [
    [1, 'Julián Pérez', '3207654321', 'CONFIRMED'],
    [2, 'Rosa Martínez', '3159876543', 'PENDING'],
    [3, 'Teo Ruiz', '3001112233', 'UNAVAILABLE']
  ]);
  assert.deepEqual(r.cuerpo.staff_checklist.map((c) => c.estado), ['confirmado', 'por_confirmar', 'no_puede']);
});

test('HU-57: las dos listas van por separado y cada una consulta solo su rol, en una sola consulta del personal', async () => {
  for (const [controlador, rol, total] of [[listarChecklistCocineros, 'cocinero', 3], [listarChecklistMeseros, 'mesero', 1]]) {
    const r = await ejecutar(controlador, '10');
    assert.equal(r.cuerpo.total_assigned, total, rol);
    const delPersonal = r.consultas.filter((c) => /FROM evento_personal/.test(c.sql));
    assert.equal(delPersonal.length, 1, 'una sola consulta');
    assert.deepEqual(delPersonal[0].params, [10, rol]);
    assert.match(delPersonal[0].sql, /p\.activo = true AND p\.rol = \$2/);
  }
});

test('HU-57 escenario 2: un evento sin cocineros responde 200 con la lista vacía; uno inexistente 404; un id inválido 400', async () => {
  const vacio = await ejecutar(listarChecklistCocineros, '10', { asignados: [] });
  assert.equal(vacio.codigo, 200);
  assert.deepEqual([vacio.cuerpo.total_assigned, vacio.cuerpo.staff_checklist], [0, []]);
  assert.equal((await ejecutar(listarChecklistCocineros, '99', { existe: false })).codigo, 404);
  for (const id of ['abc', '0', '-1', '1.5']) assert.equal((await ejecutar(listarChecklistCocineros, id)).codigo, 400, id);
});

test('HU-57: la ruta GET /:id/staff/cooks existe junto a la de meseros', () => {
  const rutas = eventosRoutes.stack.filter((c) => c.route).flatMap((c) => Object.keys(c.route.methods).map((m) => `${m.toUpperCase()} ${c.route.path}`));
  assert.ok(rutas.includes('GET /:id/staff/cooks'));
  assert.ok(rutas.includes('GET /:id/staff/waiters'));
});
