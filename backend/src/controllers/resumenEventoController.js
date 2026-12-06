/**
 * Resumen de un evento para la ficha del calendario (HU-37 · RF-46): tipo, cantidad de asistentes y estado del balance
 * logístico. El estado no se guarda en ningún campo: se deriva del mismo cálculo del balance (HU-31) y de sus faltantes
 * (HU-35), así hay una sola fuente de verdad. Es una consulta: no escribe nada en la base.
 */
const pool = require('../config/db');
const { parseEventoId, previsualizarBalance, estructurarRespuestaBalance } = require('./balanceController');

const EstadoLogistico = Object.freeze({
  COMPLETED: 'COMPLETED', // Todo cubierto
  PENDING_RESOURCES: 'PENDING_RESOURCES', // Falta al menos un recurso
  NOT_STARTED: 'NOT_STARTED', // Sin requerimientos cargados ni personal asignado
  NOT_APPLICABLE: 'NOT_APPLICABLE' // Evento cancelado
});

const noEncontrado = (res) => res.status(404).json({ error: 'Evento no encontrado', detalle: 'El evento no existe o fue eliminado.' });

/**
 * Un evento está sin configurar cuando solo tiene lo que el sistema exige por sí mismo (meseros y cocineros), nadie ha marcado
 * nada a mano, no hay personal asignado y tampoco servicios adicionales (que no entran al balance, pero sí son del evento).
 */
const estaSinConfigurar = async (cliente, eventoId, filas) => {
  if (filas.some((f) => f.categoria !== 'personal' || f.estado_manual)) return false;
  const { rows } = await cliente.query(
    `SELECT (
       (SELECT COUNT(*) FROM evento_personal ep
        JOIN personal p ON p.id = ep.personal_id
        WHERE ep.evento_id = $1 AND p.activo = true AND COALESCE(ep.estado, 'por_confirmar') <> 'no_puede')
       + (SELECT COUNT(*) FROM requerimientos_adicionales WHERE evento_id = $1 AND tipo <> 'mobiliario')
     )::int AS total`,
    [eventoId]
  );
  return Number(rows[0]?.total || 0) === 0;
};

/**
 * GET /api/eventos/:id/summary
 * GET /api/v1/events/:id/summary
 */
const obtenerResumenEvento = async (req, res) => {
  const eventoId = parseEventoId(req.params.id);
  if (!eventoId) return noEncontrado(res);

  let cliente;
  try {
    cliente = await pool.connect();
    const resEvento = await cliente.query(
      'SELECT id, nombre_evento, tipo_evento, asistentes, estado FROM eventos WHERE id = $1',
      [eventoId]
    );
    if (resEvento.rows.length === 0) return noEncontrado(res);
    const evento = resEvento.rows[0];

    const resumen = {
      event_id: String(evento.id),
      title: evento.nombre_evento,
      event_type: evento.tipo_evento,
      guest_count: Number(evento.asistentes),
      logistics_status: EstadoLogistico.NOT_APPLICABLE,
      total_resources: null,
      missing_resources: null,
      completion_percentage: null
    };
    if (evento.estado === 'cancelado') return res.json(resumen);

    const filas = await previsualizarBalance(cliente, eventoId);
    if (!filas) return noEncontrado(res);
    const balance = estructurarRespuestaBalance(eventoId, filas, evento);
    const faltantes = balance.faltantes_anticipados.length;

    let estado = faltantes > 0 ? EstadoLogistico.PENDING_RESOURCES : EstadoLogistico.COMPLETED;
    if (await estaSinConfigurar(cliente, eventoId, filas)) estado = EstadoLogistico.NOT_STARTED;

    return res.json({
      ...resumen,
      logistics_status: estado,
      total_resources: balance.resumen.total_recursos,
      missing_resources: faltantes,
      completion_percentage: balance.resumen.porcentaje_completitud
    });
  } catch (error) {
    console.error('Error al obtener el resumen del evento (HU-37):', error);
    return res.status(500).json({ error: 'Error al consultar el resumen del evento' });
  } finally {
    cliente?.release();
  }
};

module.exports = { EstadoLogistico, obtenerResumenEvento };
