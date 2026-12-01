/**
 * Pruebas de HU-38 y HU-39 · Servicios opcionales (RF-06, RF-47, RF-48, decisión P-04):
 * los servicios (DJ, música, entretenimiento...) no generan recursos ni alteran el balance logístico.
 * Se corren con:  npm test  (desde backend/). Usan una base falsa; el registro, la consulta y el costo se prueban en ../qa.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { calcularRecursosEvento, obtenerBalanceEvento } = require('../src/controllers/balanceController');
const { TIPOS_SERVICIO } = require('../src/config/reglasEvento');
const pool = require('../src/config/db');

const servicio = (tipo, id) => ({ id, tipo, descripcion: `Servicio ${tipo}`, cantidad: 2, horas: 3, tipo_cobro: 'por_hora' });
const SILLAS = {
  id: 1, tipo: 'mobiliario', descripcion: 'Sillas', cantidad: 100, producto_id: 10,
  es_propio: true, stock_propio: 80, unidades_propias: 80, unidades_alquilar: 20
};
const TODOS_LOS_SERVICIOS = TIPOS_SERVICIO.map((tipo, i) => servicio(tipo, 50 + i));

const crearBaseFalsa = (requerimientos, guardados = []) => {
  const consultas = [];
  const filas = guardados.map((g) => ({ ...g }));
  const cliente = {
    query: async (sql, valores) => {
      consultas.push({ sql, valores });
      if (sql.includes('FROM eventos WHERE id')) {
        return { rows: [{ id: 7, nombre_evento: 'Gala', asistentes: 100, duracion_horas: 5, estado: 'planificacion' }] };
      }
      if (sql.includes('FROM requerimientos_adicionales r')) return { rows: requerimientos };
      if (sql.includes('INSERT INTO evento_balance_recursos')) {
        const fila = {
          id: 100 + filas.length, evento_id: valores[0], categoria: valores[1], recurso_nombre: valores[2], origen_tipo: valores[3],
          origen_id: valores[4], cantidad_requerida: valores[5], cantidad_disponible: valores[6], unidad_medida: valores[7], estado: valores[8]
        };
        filas.push(fila);
        return { rows: [fila] };
      }
      if (sql.includes('DELETE FROM evento_balance_recursos')) {
        const conservados = new Set(valores[1] || []);
        for (let i = filas.length - 1; i >= 0; i--) if (!conservados.has(filas[i].id)) filas.splice(i, 1);
        return { rows: [] };
      }
      if (sql.includes('FROM evento_balance_recursos')) return { rows: filas.map((f) => ({ ...f })) };
      return { rows: [] };
    },
    release: () => {}
  };
  return { cliente, filas };
};

const calcular = (requerimientos) => calcularRecursosEvento(crearBaseFalsa(requerimientos).cliente, 7);

test('Un evento solo con servicios (de todos los tipos) no genera alimentos, bebidas ni mobiliario, ni recursos de servicio', async () => {
  const recursos = await calcular(TODOS_LOS_SERVICIOS);
  assert.deepEqual(recursos.map((r) => [r.categoria, r.recurso_nombre]), [['personal', 'Meseros'], ['personal', 'Cocineros']]);
});

test('Los servicios no cambian el personal: sale solo de los asistentes, igual que sin servicios', async () => {
  assert.deepEqual(await calcular(TODOS_LOS_SERVICIOS), await calcular([]));
});

test('Agregar servicios a un evento con recursos deja el balance exactamente igual', async () => {
  const antes = await calcular([SILLAS]);
  const despues = await calcular([SILLAS, ...TODOS_LOS_SERVICIOS]);
  assert.deepEqual(despues, antes);
  assert.deepEqual(antes.map((r) => r.categoria), ['personal', 'personal', 'mobiliario']);
});

test('Un balance guardado antes con servicios los quita al volver a consultarlo y no los cuenta', async () => {
  const guardadoViejo = {
    id: 9, evento_id: 7, categoria: 'servicio', recurso_nombre: 'DJ', origen_tipo: 'servicio_adicional', origen_id: 50,
    cantidad_requerida: 3, cantidad_disponible: 0, unidad_medida: 'horas', estado: 'pendiente'
  };
  const base = crearBaseFalsa([servicio('dj', 50)], [guardadoViejo]);
  const original = pool.connect;
  pool.connect = async () => base.cliente;
  const res = { status(c) { this.codigo = c; return this; }, json(d) { this.cuerpo = d; return this; } };
  try { await obtenerBalanceEvento({ params: { id: '7' }, query: {} }, res); } finally { pool.connect = original; }

  assert.equal(res.cuerpo.resumen.total_recursos, 2);
  assert.deepEqual(res.cuerpo.recursos.map((r) => r.categoria), ['personal', 'personal']);
  assert.deepEqual(res.cuerpo.categories.map((c) => c.category_name), ['STAFF', 'FOOD', 'DRINKS', 'FURNITURE']);
  assert.ok(!base.filas.some((f) => f.categoria === 'servicio'));
});
