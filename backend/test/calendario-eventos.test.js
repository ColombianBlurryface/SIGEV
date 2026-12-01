/**
 * Pruebas de HU-36 · Consultar eventos en calendario (RF-45): GET /api/eventos/calendar?start_date&end_date.
 * Se corren con:  npm test  (desde backend/). Usan una base falsa; el filtro por rango contra la base real se prueba en ../qa.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { obtenerCalendario } = require('../src/controllers/calendarioController');
const eventosRoutes = require('../src/routes/eventosRoutes');
const pool = require('../src/config/db');

const consultar = async (query, filas = [], fallo = null) => {
  const llamadas = [];
  const original = pool.query;
  pool.query = async (sql, valores) => {
    llamadas.push({ sql, valores });
    if (fallo) throw fallo;
    return { rows: filas };
  };
  const res = { codigo: 200, status(c) { this.codigo = c; return this; }, json(d) { this.cuerpo = d; return this; } };
  try { await obtenerCalendario({ query }, res); } finally { pool.query = original; }
  return { res, llamadas };
};

const OCTUBRE = { start_date: '2026-10-01', end_date: '2026-10-31' };
const fila = (cambios = {}) => ({
  id: 201, nombre_evento: 'Boda Familia Pérez', tipo_evento: 'Boda', estado: 'confirmado', asistentes: 150,
  duracion_horas: '5.00', fecha: '2026-10-15', inicio: '2026-10-15T16:00:00', fin: '2026-10-15T21:00:00', ...cambios
});

test('Escenario 1: devuelve un arreglo plano con id, title, start, end en ISO con el desfase de Colombia y los datos del bloque', async () => {
  const { res, llamadas } = await consultar(OCTUBRE, [fila()]);
  assert.equal(res.codigo, 200);
  assert.deepEqual(res.cuerpo, [{
    id: '201', title: 'Boda Familia Pérez', start: '2026-10-15T16:00:00-05:00', end: '2026-10-15T21:00:00-05:00',
    all_day: false, status: 'confirmado', event_type: 'Boda', guest_count: 150, duration_hours: 5
  }]);
  assert.deepEqual(llamadas.map((l) => l.valores), [['2026-10-01', '2026-10-31']]);
});

test('La consulta es ligera: solo la tabla de eventos, filtrada por el rango, sin requerimientos, personal ni balance', async () => {
  const { llamadas } = await consultar(OCTUBRE);
  const [{ sql }] = llamadas;
  assert.match(sql, /FROM eventos\s+WHERE fecha_evento <= \$2::date/);
  assert.doesNotMatch(sql, /JOIN|evento_productos|requerimientos|evento_personal|balance|observaciones/i);
  assert.doesNotMatch(sql, /\b(INSERT|UPDATE|DELETE|ALTER)\b/i);
});

test('Un evento que pasa de la medianoche trae su fecha de fin del día siguiente', async () => {
  const { res } = await consultar(OCTUBRE, [fila({ inicio: '2026-10-15T21:00:00', fin: '2026-10-16T05:00:00', duracion_horas: '8.00' })]);
  assert.deepEqual([res.cuerpo[0].start, res.cuerpo[0].end], ['2026-10-15T21:00:00-05:00', '2026-10-16T05:00:00-05:00']);
});

test('Un evento antiguo sin hora de inicio se entrega solo con la fecha, sin fin y de todo el día', async () => {
  const { res } = await consultar(OCTUBRE, [fila({ inicio: null, fin: null })]);
  assert.deepEqual([res.cuerpo[0].start, res.cuerpo[0].end, res.cuerpo[0].all_day], ['2026-10-15', null, true]);
});

test('Escenario 2: un rango sin eventos responde 200 con un arreglo vacío', async () => {
  const { res } = await consultar(OCTUBRE, []);
  assert.deepEqual([res.codigo, res.cuerpo], [200, []]);
});

test('Un solo día (inicio igual a fin) es un rango válido', async () => {
  const { res, llamadas } = await consultar({ start_date: '2026-10-15', end_date: '2026-10-15' });
  assert.deepEqual([res.codigo, llamadas.length], [200, 1]);
});

test('Escenario 3: con la fecha inicial después de la final responde 400 y no consulta la base', async () => {
  const { res, llamadas } = await consultar({ start_date: '2026-10-31', end_date: '2026-10-01' });
  assert.equal(res.codigo, 400);
  assert.match(res.cuerpo.detalle, /rango de fechas es inválido/);
  assert.equal(llamadas.length, 0);
});

test('Sin alguna fecha, o con una que no es un día real, responde 400 y no consulta la base', async () => {
  const casos = [
    {}, { start_date: '2026-10-01' }, { end_date: '2026-10-31' }, { start_date: '', end_date: '2026-10-31' },
    { start_date: '2026-13-01', end_date: '2026-12-31' }, { start_date: '2026-02-30', end_date: '2026-03-31' },
    { start_date: '01/10/2026', end_date: '31/10/2026' }, { start_date: 'hoy', end_date: 'mañana' },
    { start_date: ['2026-10-01', '2026-10-02'], end_date: '2026-10-31' },
    { start_date: "2026-10-01'; DROP TABLE eventos;--", end_date: '2026-10-31' }
  ];
  for (const query of casos) {
    const { res, llamadas } = await consultar(query);
    assert.deepEqual([res.codigo, llamadas.length], [400, 0], JSON.stringify(query));
  }
});

test('Si la base falla responde 500 sin exponer el error interno', async () => {
  const original = console.error;
  console.error = () => {};
  try {
    const { res } = await consultar(OCTUBRE, [], new Error('detalle interno'));
    assert.equal(res.codigo, 500);
    assert.doesNotMatch(JSON.stringify(res.cuerpo), /detalle interno/);
  } finally { console.error = original; }
});

test('La ruta /calendar está publicada antes de /:id', () => {
  const rutas = eventosRoutes.stack.filter((c) => c.route?.methods.get).map((c) => c.route.path);
  assert.ok(rutas.includes('/calendar'));
  assert.ok(rutas.indexOf('/calendar') < rutas.indexOf('/:id'));
});
