/**
 * Eventos para el calendario (HU-36 · RF-45): solo los que caen en el rango de fechas que se está viendo y solo con los datos
 * necesarios para pintarlos, sin requerimientos, personal ni balance.
 *
 * Las fechas y horas se guardan en hora de Colombia, que no tiene horario de verano: se entregan en ISO 8601 con su
 * desfase (-05:00), así un evento no «salta» de día en el navegador. Los eventos antiguos sin hora de inicio se entregan
 * solo con la fecha, sin hora de fin, y marcados como de todo el día.
 */
const pool = require('../config/db');
const { esFechaIsoValida } = require('./balanceController');

const DESFASE_COLOMBIA = '-05:00';

// Un evento entra en el rango si empieza en él o si, empezando antes, termina dentro (pasa de la medianoche)
const SQL_EVENTOS_DEL_RANGO = `
  SELECT
    id,
    nombre_evento,
    tipo_evento,
    estado,
    asistentes,
    duracion_horas,
    to_char(fecha_evento, 'YYYY-MM-DD') AS fecha,
    to_char(fecha_evento + hora_inicio, 'YYYY-MM-DD"T"HH24:MI:SS') AS inicio,
    to_char(fecha_evento + hora_inicio + duracion_horas * INTERVAL '1 hour', 'YYYY-MM-DD"T"HH24:MI:SS') AS fin
  FROM eventos
  WHERE fecha_evento <= $2::date
    AND COALESCE(fecha_evento + hora_inicio + duracion_horas * INTERVAL '1 hour', fecha_evento + INTERVAL '1 day') > $1::date
  ORDER BY fecha_evento, hora_inicio NULLS FIRST, id;
`;

const rechazar = (res, detalle) => res.status(400).json({ error: 'Datos inválidos', detalle });

const aEventoDeCalendario = (fila) => ({
  id: String(fila.id),
  title: fila.nombre_evento,
  start: fila.inicio ? `${fila.inicio}${DESFASE_COLOMBIA}` : fila.fecha,
  end: fila.fin ? `${fila.fin}${DESFASE_COLOMBIA}` : null,
  all_day: !fila.inicio,
  status: fila.estado,
  event_type: fila.tipo_evento,
  guest_count: Number(fila.asistentes),
  duration_hours: Number(fila.duracion_horas)
});

/**
 * GET /api/eventos/calendar?start_date=AAAA-MM-DD&end_date=AAAA-MM-DD
 * GET /api/v1/events/calendar
 */
const obtenerCalendario = async (req, res) => {
  const { start_date: desde, end_date: hasta } = req.query || {};

  if (!desde || !hasta) {
    return rechazar(res, 'Indica start_date y end_date con el formato AAAA-MM-DD.');
  }
  if (!esFechaIsoValida(desde) || !esFechaIsoValida(hasta)) {
    return rechazar(res, 'start_date y end_date deben ser días reales con el formato AAAA-MM-DD.');
  }
  if (desde > hasta) {
    return rechazar(res, 'El rango de fechas es inválido: start_date no puede ser posterior a end_date.');
  }

  try {
    const { rows } = await pool.query(SQL_EVENTOS_DEL_RANGO, [desde, hasta]);
    return res.json(rows.map(aEventoDeCalendario));
  } catch (error) {
    console.error('Error al consultar el calendario (HU-36):', error);
    return res.status(500).json({ error: 'Error al consultar el calendario de eventos' });
  }
};

module.exports = { obtenerCalendario };
