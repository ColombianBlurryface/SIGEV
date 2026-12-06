/**
 * Pruebas de HU-55 · Registrar y eliminar cocineros (RF-62). Se corren con:  npm test  (desde backend/)
 *
 * Un cocinero se registra y se elimina igual que un mesero (HU-26 y HU-27): mismas validaciones, no se puede repetir
 * activo (mismo nombre y contacto), se puede eliminar y no se puede modificar. Se prueba con una base falsa.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { ROLES, validarPersonal, normalizarRol } = require('../src/config/reglasRegistroPersonal');
const { crearPersonal, listarPersonal, eliminarPersonal, metodoNoPermitido } = require('../src/controllers/personalController');
const pool = require('../src/config/db');

const cocinero = (o = {}) => ({ nombre_completo: 'Rosa Martínez', contacto: '3001234567', rol: 'cocinero', ...o });

/** Respuesta falsa que guarda el código, el cuerpo y las cabeceras */
const respuesta = () => {
  const r = { codigo: 200, cuerpo: null, cabeceras: {} };
  r.status = (c) => { r.codigo = c; return r; };
  r.json = (d) => { r.cuerpo = d; return r; };
  r.end = () => r;
  r.set = (k, v) => { r.cabeceras[k] = v; return r; };
  return r;
};

/** Cambia temporalmente las funciones del pool y las restaura al terminar */
const conBaseFalsa = async (falsos, fn) => {
  const original = { query: pool.query, connect: pool.connect };
  Object.assign(pool, falsos);
  try { return await fn(); } finally { Object.assign(pool, original); }
};

test('los roles permitidos son mesero y cocinero (los mismos de la restricción de la tabla)', () => {
  assert.deepEqual(ROLES, ['mesero', 'cocinero']);
  for (const texto of ['cocinero', 'COCINERO', '  Cocinero ']) assert.equal(normalizarRol(texto), 'cocinero', texto);
});

test('un cocinero con nombre y contacto es válido y queda con el rol cocinero', () => {
  assert.deepEqual(validarPersonal(cocinero()), { nombre_completo: 'Rosa Martínez', contacto: '3001234567', rol: 'cocinero' });
});

test('un cocinero tiene las mismas validaciones que un mesero', () => {
  assert.match(validarPersonal(cocinero({ nombre_completo: '' })).error, /nombre completo es obligatorio/);
  assert.match(validarPersonal(cocinero({ nombre_completo: 'Rosa 2' })).error, /solo puede tener letras/);
  assert.match(validarPersonal(cocinero({ contacto: '   ' })).error, /contacto es obligatorio/);
  assert.match(validarPersonal(cocinero({ contacto: '3'.repeat(16) })).error, /máximo 15 caracteres/);
  assert.match(validarPersonal(cocinero({ contacto: 'hola' })).error, /teléfono|correo/);
});

test('POST: registra un cocinero y lo guarda con ese rol', async () => {
  let parametros = null;
  const res = respuesta();
  await conBaseFalsa({ query: async (sql, params) => { parametros = params; return { rows: [{ id: 7, ...cocinero(), activo: true }] }; } },
    () => crearPersonal({ body: cocinero() }, res));
  assert.equal(res.codigo, 201);
  assert.deepEqual(parametros, ['Rosa Martínez', '3001234567', 'cocinero']);
  assert.equal(res.cuerpo.rol, 'cocinero');
});

test('POST: un cocinero repetido responde 409 diciendo que ya hay un cocinero activo (y un mesero, que ya hay un mesero)', async () => {
  for (const rol of ['cocinero', 'mesero']) {
    const res = respuesta();
    await conBaseFalsa({ query: async () => { throw Object.assign(new Error('duplicado'), { code: '23505' }); } },
      () => crearPersonal({ body: cocinero({ rol }) }, res));
    assert.equal(res.codigo, 409);
    assert.equal(res.cuerpo.detalle, `Ya hay un ${rol} activo con ese nombre y ese contacto.`);
  }
});

test('GET: el filtro ?rol=cocinero se acepta y se envía a la consulta; sin filtro trae todos', async () => {
  const pedidos = [];
  for (const query of [{ rol: 'cocinero' }, {}]) {
    const res = respuesta();
    await conBaseFalsa({ query: async (sql, params) => { pedidos.push(params); return { rows: [] }; } }, () => listarPersonal({ query }, res));
    assert.equal(res.codigo, 200);
  }
  assert.deepEqual(pedidos, [['cocinero'], [null]]);
});

/** Conexión falsa para eliminar: `activos` son los ids que existen y están activos */
const conexionParaEliminar = (activos) => {
  const consultas = [];
  return {
    consultas,
    connect: async () => ({
      query: async (sql, params) => {
        consultas.push(sql);
        if (sql.startsWith('UPDATE personal')) return { rowCount: activos.includes(params[0]) ? 1 : 0 };
        return { rowCount: 0, rows: [] };
      },
      release: () => {}
    })
  };
};

test('DELETE: elimina un cocinero (borrado lógico) y sus asignaciones; la consulta no se limita a los meseros', async () => {
  const base = conexionParaEliminar([7]);
  const res = respuesta();
  await conBaseFalsa({ connect: base.connect }, () => eliminarPersonal({ params: { id: '7' } }, res));
  assert.equal(res.codigo, 204);
  const update = base.consultas.find((s) => s.startsWith('UPDATE personal'));
  assert.doesNotMatch(update, /rol/, 'no debe filtrar por rol');
  assert.match(update, /activo = false/);
  assert.ok(base.consultas.some((s) => s.startsWith('DELETE FROM evento_personal')), 'borra sus asignaciones');
  assert.ok(base.consultas.includes('COMMIT'));
});

test('DELETE: un registro que no existe o ya fue eliminado responde 404 y no borra asignaciones', async () => {
  const base = conexionParaEliminar([]);
  const res = respuesta();
  await conBaseFalsa({ connect: base.connect }, () => eliminarPersonal({ params: { id: '99' } }, res));
  assert.equal(res.codigo, 404);
  assert.match(res.cuerpo.detalle, /ID 99 no existe o ya fue eliminado/);
  assert.ok(base.consultas.includes('ROLLBACK'));
  assert.ok(!base.consultas.some((s) => s.startsWith('DELETE FROM evento_personal')));
});

test('no hay forma de modificar los datos: cualquier otro método responde 405 con «Allow: DELETE»', () => {
  const res = respuesta();
  metodoNoPermitido({}, res);
  assert.equal(res.codigo, 405);
  assert.equal(res.cabeceras.Allow, 'DELETE');
  assert.match(res.cuerpo.detalle, /no se modifican/);
});
