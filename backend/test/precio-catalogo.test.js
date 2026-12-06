/**
 * Pruebas de la corrección de HU-43 (administrar el catálogo, RF-50): el precio es obligatorio y mayor que 0 al
 * crear y al editar un producto de cualquier grupo.
 * Se corren con:  npm test  (desde backend/). Usan una base falsa; la pantalla se prueba en ../qa.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { crearProducto, actualizarProducto } = require('../src/controllers/catalogoController');
const pool = require('../src/config/db');

const GRUPOS = {
  alimento: { clasificacion: 'alimento', tipo_calculo: 'porcion_persona', porcion_por_persona: 150 },
  'bebida general': { clasificacion: 'bebida_general', tipo_calculo: 'unidad_persona', porcion_por_persona: 2 },
  'bar de coctelería': { clasificacion: 'bar_cocteleria', tipo_calculo: 'botella_compartida', volumen_botella_ml: 750, tamano_porcion_ml: 50 }
};

/** Llama al controlador con una base falsa y devuelve la respuesta y lo que se intentó guardar */
const llamar = async (controlador, body, params = {}) => {
  const escrituras = [];
  const original = pool.query;
  pool.query = async (sql, valores) => {
    if (/^\s*SELECT clasificacion/.test(sql)) return { rows: [{ clasificacion: body.clasificacion, tipo_calculo: body.tipo_calculo, eventos: '0' }], rowCount: 1 };
    if (/^\s*(INSERT INTO|UPDATE) catalogo_productos/.test(sql)) escrituras.push(valores);
    return { rows: [{ id: 7 }], rowCount: 1 };
  };
  const res = { codigo: 200, status(c) { this.codigo = c; return this; }, json(d) { this.cuerpo = d; return this; } };
  try { await controlador({ body, params }, res); } finally { pool.query = original; }
  return { res, escrituras };
};

const MAYOR_QUE_CERO = 'El precio debe ser un número mayor que 0 y de máximo 100.000.000.';
const RECHAZADOS = [
  ['sin el campo', undefined, 'El precio es obligatorio.'],
  ['null', null, 'El precio es obligatorio.'],
  ['texto vacío', '', 'El precio es obligatorio.'],
  ['0', 0, MAYOR_QUE_CERO],
  ['negativo', -1, MAYOR_QUE_CERO],
  ['0,004 (se guardaría como 0)', 0.004, MAYOR_QUE_CERO],
  ['texto', '12000', MAYOR_QUE_CERO],
  ['por encima del máximo', 100000001, MAYOR_QUE_CERO]
];
const OPERACIONES = [['crear', crearProducto, {}, 201], ['editar', actualizarProducto, { id: '7' }, 200]];

for (const [grupo, datos] of Object.entries(GRUPOS)) {
  for (const [operacion, controlador, params, codigoBien] of OPERACIONES) {
    const body = { nombre: 'Producto de prueba', ...datos };

    test(`${grupo} · ${operacion}: sin precio o con precio no válido responde 400 y no guarda`, async () => {
      for (const [caso, precio, detalle] of RECHAZADOS) {
        const { res, escrituras } = await llamar(controlador, { ...body, precio_unitario: precio }, params);
        assert.deepEqual([res.codigo, res.cuerpo.detalle, escrituras.length], [400, detalle, 0], caso);
      }
    });

    test(`${grupo} · ${operacion}: con precio mayor que 0 se guarda ese valor (incluidos los límites)`, async () => {
      for (const precio of [0.01, 12000, 100000000]) {
        const { res, escrituras } = await llamar(controlador, { ...body, precio_unitario: precio }, params);
        assert.equal(res.codigo, codigoBien, JSON.stringify(res.cuerpo));
        assert.equal(escrituras.length, 1);
        assert.equal(escrituras[0][7], precio);
      }
    });
  }
}
