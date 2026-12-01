/**
 * Pruebas de la corrección «no registrar eventos para hoy a una hora que ya pasó» (RN-14).
 * Se corren con:  npm test  (desde backend/). El reloj se fija para que el resultado no dependa de la hora en que se corran.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { validarCreacionEvento, validarEdicionEvento } = require('../src/middlewares/validarEvento');

// 1 de diciembre de 2026 a las 3:00 p. m. en Colombia (UTC-5)
const AHORA = Date.parse('2026-12-01T20:00:00Z');
const HOY = '2026-12-01';

const evento = (cambios = {}) => ({
  nombre_evento: 'Evento de prueba', tipo_evento: 'Boda', fecha_evento: HOY, hora_inicio: '16:00', duracion_horas: 4,
  asistentes: 100, ...cambios
});

/** Pasa la petición por el middleware y devuelve si siguió adelante o con qué respondió */
const validar = (middleware, body, params = {}) => {
  const res = { codigo: null, status(c) { this.codigo = c; return this; }, json(d) { this.cuerpo = d; return this; } };
  let siguio = false;
  middleware({ body, params }, res, () => { siguio = true; });
  return { siguio, res };
};

const conReloj = (nombre, prueba) => test(nombre, (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: AHORA });
  prueba();
});

conReloj('crear para hoy con una hora que ya pasó responde 400 con el motivo', () => {
  for (const hora of ['08:00', '14:59']) {
    const { siguio, res } = validar(validarCreacionEvento, evento({ hora_inicio: hora }));
    assert.deepEqual([siguio, res.codigo], [false, 400], hora);
    assert.match(res.cuerpo.detalle, /La hora de inicio ya pasó/);
  }
});

conReloj('crear para hoy desde la hora actual en adelante se acepta', () => {
  for (const hora of ['15:00', '15:01', '21:00']) {
    assert.equal(validar(validarCreacionEvento, evento({ hora_inicio: hora })).siguio, true, hora);
  }
});

conReloj('crear para un día futuro a primera hora se acepta, y hoy sin hora también (la hora es opcional en la API)', () => {
  assert.equal(validar(validarCreacionEvento, evento({ fecha_evento: '2026-12-02', hora_inicio: '08:00' })).siguio, true);
  assert.equal(validar(validarCreacionEvento, evento({ hora_inicio: undefined })).siguio, true);
});

conReloj('crear en una fecha anterior sigue rechazado', () => {
  const { siguio, res } = validar(validarCreacionEvento, evento({ fecha_evento: '2026-11-30', hora_inicio: '16:00' }));
  assert.deepEqual([siguio, res.codigo], [false, 400]);
  assert.match(res.cuerpo.detalle, /el día actual o posterior/);
});

conReloj('editar un evento de hoy que ya empezó se sigue permitiendo', () => {
  assert.equal(validar(validarEdicionEvento, evento({ hora_inicio: '08:00' }), { id: '5' }).siguio, true);
});

conReloj('las demás reglas se revisan antes: con asistentes fuera de rango responde por los asistentes', () => {
  const { res } = validar(validarCreacionEvento, evento({ hora_inicio: '08:00', asistentes: 10 }));
  assert.match(res.cuerpo.detalle, /40 a 600/);
});
