/**
 * Pruebas de la corrección de HU-20 (calcular el valor estimado) junto con HU-15: el precio de un alimento es por kilo,
 * así que lo que se entrega en gramos se pasa a kilos antes de multiplicar.
 * Se corren con:  npm test  (desde backend/). Usan una base falsa; el detalle del evento contra la base real se prueba en ../qa.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { crearEvento } = require('../src/controllers/eventosController');
const pool = require('../src/config/db');

const alimento = (id, precio) => ({
  id, nombre: `Alimento ${id}`, tipo_calculo: 'porcion_persona', unidad_medida: 'g', porcion_por_persona: '100.00', precio_unitario: String(precio)
});

/** Registra un evento contra una base falsa y devuelve lo que se guardó de cada producto */
const registrar = async (asistentes, catalogo, productos) => {
  const guardados = [];
  const query = async (sql, params) => {
    if (/SELECT COUNT/.test(sql)) return { rows: [{ total: 0 }] };
    if (/INSERT INTO eventos /.test(sql)) return { rows: [{ id: 10, hora_inicio: null }] };
    if (/FROM catalogo_productos WHERE id = \$1/.test(sql)) return { rows: catalogo.filter((p) => p.id === params[0]) };
    if (/INSERT INTO evento_productos/.test(sql)) {
      const [, producto_id, , cantidad_neta, cantidad_con_margen, unidad_entrega, costo] = params;
      // La columna es NUMERIC(12, 2): se compara con el redondeo que hace la base
      guardados.push({ producto_id, cantidad_neta, cantidad_con_margen, unidad_entrega, costo: Math.round(costo * 100) / 100 });
    }
    return { rows: [], rowCount: 0 };
  };
  const original = pool.connect;
  pool.connect = async () => ({ query, release: () => {} });
  const res = { codigo: 200, status(c) { this.codigo = c; return this; }, json(d) { this.cuerpo = d; return this; } };
  try {
    await crearEvento({ body: { nombre_evento: 'Prueba', fecha_evento: '2027-01-15', tipo_evento: 'Boda', duracion_horas: 4, asistentes, productos } }, res);
  } finally { pool.connect = original; }
  assert.equal(res.codigo, 201, JSON.stringify(res.cuerpo));
  return guardados;
};

// [caso, gramos por persona, asistentes, precio por kilo, cantidad con margen, unidad, costo]
const CASOS = [
  ['1 g × 100', 1, 100, 12000, 110, 'g', 1320],
  ['5 g × 120', 5, 120, 12000, 660, 'g', 7920],
  ['8 g × 120 (pasa de 1 kg solo con el margen)', 8, 120, 12000, 1056, 'g', 12672],
  ['límite de 1 kg: 10 g × 100', 10, 100, 12000, 1.1, 'kg', 13200],
  ['cantidad grande: 200 g × 120', 200, 120, 54000, 26.4, 'kg', 1425600]
];

for (const [caso, gramos, asistentes, precio, cantidad, unidad, costo] of CASOS) {
  test(`${caso}: ${cantidad} ${unidad} cuestan ${costo}`, async () => {
    const [p] = await registrar(asistentes, [alimento(1, precio)], [{ producto_id: 1, porcion_por_persona: gramos }]);
    assert.deepEqual([p.cantidad_con_margen, p.unidad_entrega, p.costo], [cantidad, unidad, costo]);
  });
}

test('el total del evento suma los costos corregidos (un alimento en gramos y otro en kilos)', async () => {
  const guardados = await registrar(100, [alimento(1, 12000), alimento(2, 20454.55)], [
    { producto_id: 1, porcion_por_persona: 1 },
    { producto_id: 2, porcion_por_persona: 200 }
  ]);
  assert.deepEqual(guardados.map((p) => p.costo), [1320, 450000.1]);
  assert.equal(Number((guardados[0].costo + guardados[1].costo).toFixed(2)), 451320.1);
});

test('las bebidas por unidad y por botella no se dividen entre 1.000', async () => {
  const guardados = await registrar(100, [
    { id: 3, nombre: 'Agua', tipo_calculo: 'unidad_persona', unidad_medida: 'unidades', porcion_por_persona: '1.00', precio_unitario: '2000' },
    { id: 4, nombre: 'Vino', tipo_calculo: 'botella_compartida', unidad_medida: 'botellas', porcion_por_persona: '0.00', volumen_botella_ml: '750', tamano_porcion_ml: '150', precio_unitario: '40000' }
  ], [{ producto_id: 3 }, { producto_id: 4 }]);
  assert.deepEqual(guardados.map((p) => [p.cantidad_con_margen, p.costo]), [[110, 220000], [22, 880000]]);
});
