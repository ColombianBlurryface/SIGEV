/**
 * Pruebas de HU-37 · Consultar información del evento desde el calendario (RF-46):
 * tipo, asistentes y estado del balance logístico en GET /api/eventos/:id/summary.
 * Se corren con:  npm test  (desde backend/). Usan una base falsa; la pantalla se prueba en ../qa.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { obtenerResumenEvento } = require('../src/controllers/resumenEventoController');
const eventosRoutes = require('../src/routes/eventosRoutes');
const pool = require('../src/config/db');

/** Mobiliario con la forma que devuelve la consulta de requerimientos del balance */
const mobiliario = (pedidas, propias, id = 10) => ({
  id, tipo: 'mobiliario', descripcion: `Sillas ${id}`, cantidad: pedidas, producto_id: id, es_propio: true,
  stock_propio: propias, unidades_propias: Math.min(pedidas, propias), unidades_alquilar: Math.max(0, pedidas - propias)
});

/** Todo el personal exigido, confirmado (50 asistentes: 3 meseros y 4 cocineros; 200: 10 y 16) */
const personalCompleto = (meseros, cocineros) => [
  { rol: 'mesero', estado_asignacion: 'confirmado', asignados: meseros },
  { rol: 'cocinero', estado_asignacion: 'confirmado', asignados: cocineros }
];

const crearBaseFalsa = ({ evento, personal = [], requerimientos = [], guardados = [] }) => {
  const consultas = [];
  let liberada = false;
  const cliente = {
    query: async (sql) => {
      consultas.push(sql);
      if (sql.includes('FROM eventos WHERE id')) return { rows: evento ? [{ ...evento }] : [] };
      // Cuenta del personal asignado más los servicios adicionales, para saber si el evento está sin configurar
      if (sql.includes('FROM evento_personal ep') && sql.includes('FROM requerimientos_adicionales')) {
        const servicios = requerimientos.filter((r) => r.tipo !== 'mobiliario').length;
        return { rows: [{ total: personal.reduce((s, p) => s + p.asignados, 0) + servicios }] };
      }
      if (sql.includes('FROM evento_personal ep')) return { rows: personal };
      if (sql.includes('FROM requerimientos_adicionales r')) return { rows: requerimientos };
      if (sql.includes('FROM evento_balance_recursos')) return { rows: guardados.map((g) => ({ ...g })) };
      return { rows: [] };
    },
    release: () => { liberada = true; }
  };
  return { cliente, consultas, liberada: () => liberada };
};

const consultar = async (base, id = '101') => {
  const original = pool.connect;
  pool.connect = async () => base.cliente;
  const res = { codigo: 200, status(c) { this.codigo = c; return this; }, json(d) { this.cuerpo = d; return this; } };
  try { await obtenerResumenEvento({ params: { id } }, res); } finally { pool.connect = original; }
  return res;
};

const eventoDe = (cambios = {}) => ({
  id: 101, nombre_evento: 'Cumpleaños de Laura', tipo_evento: 'Cumpleaños', asistentes: 50, duracion_horas: 4,
  estado: 'planificacion', ...cambios
});

test('Escenario 1: con recursos que faltan devuelve tipo, asistentes y PENDING_RESOURCES con el conteo', async () => {
  const base = crearBaseFalsa({ evento: eventoDe(), requerimientos: [mobiliario(50, 20)] });
  const { codigo, cuerpo } = await consultar(base);
  assert.equal(codigo, 200);
  assert.deepEqual(cuerpo, {
    event_id: '101', title: 'Cumpleaños de Laura', event_type: 'Cumpleaños', guest_count: 50,
    logistics_status: 'PENDING_RESOURCES', total_resources: 3, missing_resources: 3, completion_percentage: 0
  });
});

test('Escenario 2: con todos los recursos disponibles devuelve COMPLETED', async () => {
  const base = crearBaseFalsa({
    evento: eventoDe({ id: 102, tipo_evento: 'Corporativo', asistentes: 200 }),
    personal: personalCompleto(10, 16),
    requerimientos: [mobiliario(200, 200)]
  });
  const { cuerpo } = await consultar(base, '102');
  assert.deepEqual(
    [cuerpo.event_type, cuerpo.guest_count, cuerpo.logistics_status, cuerpo.missing_resources, cuerpo.completion_percentage],
    ['Corporativo', 200, 'COMPLETED', 0, 100]
  );
});

test('Escenario 3: un evento que no existe o un identificador incorrecto responde 404', async () => {
  for (const id of ['999', 'abc', '0', '-1', '99999999999']) {
    const { codigo, cuerpo } = await consultar(crearBaseFalsa({ evento: null }), id);
    assert.deepEqual([codigo, cuerpo.error], [404, 'Evento no encontrado'], id);
  }
});

test('Sin configurar: sin alimentos, bebidas, mobiliario ni servicios y sin personal asignado', async () => {
  const { cuerpo } = await consultar(crearBaseFalsa({ evento: eventoDe() }));
  assert.deepEqual([cuerpo.logistics_status, cuerpo.total_resources, cuerpo.missing_resources], ['NOT_STARTED', 2, 2]);
});

test('Con personal asignado o con algún requerimiento deja de estar sin configurar', async () => {
  const conPersonal = await consultar(crearBaseFalsa({ evento: eventoDe(), personal: personalCompleto(1, 0) }));
  assert.equal(conPersonal.cuerpo.logistics_status, 'PENDING_RESOURCES');
  const conServicio = await consultar(crearBaseFalsa({
    evento: eventoDe(),
    requerimientos: [{ id: 5, tipo: 'dj', descripcion: 'DJ', cantidad: 1, tipo_cobro: 'por_servicio' }]
  }));
  assert.equal(conServicio.cuerpo.logistics_status, 'PENDING_RESOURCES');
});

test('Lo marcado a mano como disponible cuenta como cubierto (HU-34)', async () => {
  const guardado = (id, nombre, requerida) => ({
    id, evento_id: 101, categoria: 'personal', recurso_nombre: nombre, origen_tipo: 'personal', origen_id: null,
    cantidad_requerida: requerida, cantidad_disponible: 0, estado: 'disponible', estado_manual: true
  });
  const base = crearBaseFalsa({ evento: eventoDe(), guardados: [guardado(1, 'Meseros', 3), guardado(2, 'Cocineros', 4)] });
  const { cuerpo } = await consultar(base);
  assert.deepEqual([cuerpo.logistics_status, cuerpo.missing_resources], ['COMPLETED', 0]);

  // Si lo requerido cambió desde la marca, la marca ya no vale
  const cambiado = crearBaseFalsa({ evento: eventoDe({ asistentes: 100 }), guardados: [guardado(1, 'Meseros', 3)] });
  assert.notEqual((await consultar(cambiado)).cuerpo.logistics_status, 'COMPLETED');
});

test('Un evento cancelado responde NOT_APPLICABLE sin calcular el balance', async () => {
  const base = crearBaseFalsa({ evento: eventoDe({ estado: 'cancelado' }), requerimientos: [mobiliario(50, 0)] });
  const { cuerpo } = await consultar(base);
  assert.deepEqual([cuerpo.logistics_status, cuerpo.total_resources], ['NOT_APPLICABLE', null]);
  assert.equal(base.consultas.length, 1);
});

test('Es solo una consulta: no escribe en la base y siempre libera la conexión', async () => {
  const base = crearBaseFalsa({ evento: eventoDe(), requerimientos: [mobiliario(50, 20)] });
  await consultar(base);
  assert.deepEqual(base.consultas.filter((sql) => /\b(INSERT|UPDATE|DELETE|ALTER)\b/i.test(sql)), []);
  assert.equal(base.liberada(), true);
});

test('Si la base falla responde 500 sin exponer el error interno', async () => {
  const base = crearBaseFalsa({ evento: eventoDe() });
  base.cliente.query = async () => { throw new Error('detalle interno'); };
  const original = console.error;
  console.error = () => {};
  try {
    const { codigo, cuerpo } = await consultar(base);
    assert.equal(codigo, 500);
    assert.doesNotMatch(JSON.stringify(cuerpo), /detalle interno/);
    assert.equal(base.liberada(), true);
  } finally { console.error = original; }
});

test('La ruta /:id/summary está publicada y va antes del detalle /:id', () => {
  const rutas = eventosRoutes.stack.filter((c) => c.route?.methods.get).map((c) => c.route.path);
  assert.ok(rutas.includes('/:id/summary'));
  assert.ok(rutas.indexOf('/:id/summary') < rutas.indexOf('/:id'));
});
