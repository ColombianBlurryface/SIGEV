/**
 * Asignación de personal a un evento: meseros (HU-28 · RF-35) y cocineros (HU-56 · RF-63). Las dos usan la misma lógica;
 * lo que cambia por rol está en ROLES_ASIGNABLES (config/reglasAsignacionPersonal.js).
 *
 *   GET /api/eventos/:id/meseros | cocineros               los asignados de ese rol y cuántos faltan frente a los requeridos
 *   GET /api/eventos/:id/meseros|cocineros/disponibles     los registrados de ese rol, marcando asignados y ocupados
 *   PUT /api/eventos/:id/meseros | cocineros               sincroniza la lista de ese rol: { personal_ids: [..] }
 *   POST /api/eventos/:id/meseros | cocineros              igual que PUT (la HU-28 lo define como POST)
 *   PATCH /api/eventos/:id/meseros|cocineros/:personalId/estado   cambia el estado de UNA asignación (HU-29, HU-56)
 *   PATCH /api/eventos/:id/staff/:personalId/status        igual, para cualquiera de los dos roles
 *   GET /api/eventos/:id/staff/waiters | cooks             lista de meseros (HU-30 · RF-37) o de cocineros (HU-57 · RF-64)
 *                                                          programados en el evento, para el checklist
 *
 * Estado de cada asignación (HU-29): por_confirmar (al asignar), confirmado o no_puede. Quien «no puede» sigue en la lista
 * pero NO cuenta para el estándar de personal (HU-25) ni para el tope. Además queda no disponible para los demás eventos de ESA
 * fecha (RN-21 · DEF-02), a cualquier hora; en las otras fechas sigue disponible. Sincronizar la
 * lista (PUT/POST) conserva el estado de los que ya estaban, agrega los nuevos «por_confirmar» y borra solo los que salen.
 *
 * Sin historial (RF-38): quitar a un mesero de un evento BORRA la fila de evento_personal (no hay borrado lógico ahí), y
 * eliminar un mesero (HU-27) borra también todas sus asignaciones. Lo que hay en la tabla es la «foto» actual.
 *
 * Reglas (ver config/reglasAsignacionPersonal.js): no se asignan más meseros que los requeridos (1 por cada 20
 * asistentes) y un mesero no puede estar en dos eventos que se cruzan en el tiempo (si uno termina justo cuando empieza
 * el otro, sí se puede). El detalle del evento (GET /api/eventos/:id) trae el mismo resumen en `asignacion_meseros`. Un
 * mesero eliminado (borrado lógico, HU-27) pierde sus asignaciones (RF-38).
 */
const pool = require('../config/db');
const {
  ROLES_ASIGNABLES, ESTADOS_CERRADOS, ESTADO_NO_CUENTA, ESTADO_POR_DEFECTO, idDeRuta, compararConRequeridos, validarAsignacion,
  validarEstado, contarUtiles
} = require('../config/reglasAsignacionPersonal');

// Código en inglés de cada estado (el que usa la historia HU-29)
const CODIGO_INGLES = { por_confirmar: 'PENDING', confirmado: 'CONFIRMED', no_puede: 'UNAVAILABLE' };

const datosInvalidos = (res, detalle) => res.status(400).json({ error: 'Datos inválidos', detalle });

// Inicio y fin de un evento como instantes (fecha + hora de inicio, y esa hora + la duración). Sin hora de inicio, el
// evento ocupa todo el día. Se calcula en SQL para que la comparación sea exacta y atómica con la asignación.
const INICIO = (e) => `(${e}.fecha_evento + COALESCE(${e}.hora_inicio, TIME '00:00'))`;
const FIN = (e) =>
  `(CASE WHEN ${e}.hora_inicio IS NULL THEN (${e}.fecha_evento + 1)::timestamp ELSE (${e}.fecha_evento + ${e}.hora_inicio) + ${e}.duracion_horas * INTERVAL '1 hour' END)`;

// «18:00 – 24:00», «22:00 – 02:00 (día siguiente)» o «todo el día»
const describirHorario = (c) => {
  if (!c.hora_inicio) return 'todo el día';
  return `${c.hora_inicio} – ${c.fin_hora}${c.fin_fecha !== c.fecha ? ' (día siguiente)' : ''}`;
};

// Las personas de un rol programadas (asignadas y activas) en un evento con su estado: UNA sola consulta con JOIN entre
// la tabla intermedia y la de personal (sin consultar persona por persona). Es la «foto» actual: solo lo que hay.
const consultarChecklist = async (cliente, eventoId, rol = 'mesero') => {
  const { rows } = await cliente.query(
    `SELECT p.id, p.nombre_completo, p.contacto, ep.estado
     FROM evento_personal ep JOIN personal p ON p.id = ep.personal_id
     WHERE ep.evento_id = $1 AND p.activo = true AND p.rol = $2
     ORDER BY lower(p.nombre_completo), p.id`,
    [eventoId, rol]
  );
  return rows;
};

// El personal de un rol asignado y ACTIVO de un evento, comparado con los requeridos (meseros: 1 por cada 20 asistentes;
// cocineros: 2 por cada 25). Solo cuentan para el estándar los que no están en «no_puede» (HU-29).
// La respuesta trae los nombres propios del rol (meseros_requeridos, cocineros_asignados…) y los generales (requeridos, asignados).
const armarAsignacion = async (cliente, eventoId, asistentes, rol = 'mesero') => {
  const { uno, varios, regla, requeridos: calcular } = ROLES_ASIGNABLES[rol];
  const rows = await consultarChecklist(cliente, eventoId, rol);
  const requeridos = calcular(asistentes);
  const utiles = contarUtiles(rows.map((r) => r.estado));
  const comparacion = compararConRequeridos(utiles, requeridos);
  const falta = comparacion.deficit;

  const asignados = rows.map((r) => ({ ...r, assignment_status: CODIGO_INGLES[r.estado] }));

  return {
    evento_id: eventoId,
    rol,
    total_asignados: rows.length,
    total_utiles: utiles,
    por_confirmar: rows.filter((r) => r.estado === 'por_confirmar').length,
    confirmados: rows.filter((r) => r.estado === 'confirmado').length,
    no_pueden: rows.length - utiles,
    requeridos,
    [`${varios}_requeridos`]: requeridos,
    ...comparacion,
    alerta_personal: {
      activa: comparacion.estado === 'deficit',
      tipo: comparacion.estado,
      diferencia: comparacion.diferencia,
      deficit: comparacion.deficit,
      mensaje: comparacion.estado === 'deficit'
        ? `Faltan ${falta} ${falta === 1 ? uno : varios} para cumplir con el estándar requerido para ${asistentes} asistentes (${regla}).`
        : comparacion.estado === 'completo'
          ? `La dotación de ${varios} cumple con el estándar requerido (${regla}).`
          : `La dotación de ${varios} supera el estándar requerido (+${comparacion.excedente} ${comparacion.excedente === 1 ? uno : varios}).`
    },
    asignados,
    [`${varios}_asignados`]: asignados
  };
};

// De esos meseros, los que NO se pueden asignar a este evento por lo que tienen en OTROS eventos (no cancelados). Hay dos motivos:
//   · «cruce»: están en otro evento que cuenta (no «no puede») y se cruza en el tiempo con este (misma fecha y horas que se pisan).
//   · «no_puede» (RN-21): marcaron «no puede» en otro evento de ESTA MISMA FECHA; ese día quedan no disponibles aunque las
//     horas no se pisen. En las demás fechas el «no puede» no tiene efecto.
// `ids` son los que se revisan por cruce; `idsDia`, los que se revisan por «no puede» ese día (por defecto, los mismos). Quien ya
// está asignado a este evento y luego marcó «no puede» en otro de la misma fecha conserva su asignación: no se le vuelve a revisar.
const conflictosDeCruce = async (cliente, eventoId, ids, idsDia = ids) => {
  if (ids.length === 0 && idsDia.length === 0) return [];
  const { rows } = await cliente.query(
    `SELECT p.id AS personal_id, p.nombre_completo, o.id AS evento_id, o.nombre_evento,
            to_char(o.fecha_evento, 'YYYY-MM-DD') AS fecha, to_char(o.hora_inicio, 'HH24:MI') AS hora_inicio,
            to_char(${FIN('o')}, 'HH24:MI') AS fin_hora, to_char(${FIN('o')}, 'YYYY-MM-DD') AS fin_fecha,
            CASE WHEN ep.estado = '${ESTADO_NO_CUENTA}' THEN 'no_puede' ELSE 'cruce' END AS motivo
     FROM eventos e
     JOIN evento_personal ep ON ep.evento_id <> e.id AND ep.personal_id = ANY($1::int[] || $3::int[])
     JOIN eventos o ON o.id = ep.evento_id
     JOIN personal p ON p.id = ep.personal_id
     WHERE e.id = $2 AND o.estado <> 'cancelado' AND p.activo = true
       AND (
            (ep.estado <> '${ESTADO_NO_CUENTA}' AND ep.personal_id = ANY($1::int[])
               AND ${INICIO('o')} < ${FIN('e')} AND ${INICIO('e')} < ${FIN('o')})
         OR (ep.estado = '${ESTADO_NO_CUENTA}' AND ep.personal_id = ANY($3::int[]) AND o.fecha_evento = e.fecha_evento)
       )
     ORDER BY p.nombre_completo, o.fecha_evento, o.hora_inicio, o.id`,
    [ids, eventoId, idsDia]
  );
  return rows.map((r) => ({ ...r, horario: describirHorario(r) }));
};

// Frase de un conflicto (para el error 409): según el motivo, cruce de horario o «no puede» ese día
const frase = (c, nombre = c.nombre_completo) =>
  c.motivo === 'no_puede'
    ? `${nombre} está marcado como «no puede» en «${c.nombre_evento}» el ${c.fecha}: no está disponible ese día para ningún evento.`
    : `${nombre} ya está asignado a «${c.nombre_evento}» el ${c.fecha} (${c.horario}), que se cruza con este evento.`;
const camposConflicto = ({ personal_id, nombre_completo, evento_id, nombre_evento, fecha, horario, motivo }) =>
  ({ personal_id, nombre_completo, evento_id, nombre_evento, fecha, horario, motivo });

const cargarEvento = async (cliente, id, bloquear = false) => {
  const { rows } = await cliente.query(
    `SELECT id, asistentes, estado FROM eventos WHERE id = $1 ${bloquear ? 'FOR UPDATE' : ''}`,
    [id]
  );
  return rows[0] || null;
};

// GET /api/eventos/:id/meseros | cocineros
const listarDelEvento = (rol) => async (req, res) => {
  const { varios } = ROLES_ASIGNABLES[rol];
  const id = idDeRuta(req.params.id);
  if (id === null) return datosInvalidos(res, 'El identificador del evento no es válido.');
  try {
    const evento = await cargarEvento(pool, id);
    if (!evento) return res.status(404).json({ error: 'Evento no encontrado' });
    res.json(await armarAsignacion(pool, id, evento.asistentes, rol));
  } catch (error) {
    console.error(`Error al consultar los ${varios} de un evento (HU-28, HU-56):`, error);
    res.status(500).json({ error: `Error al consultar los ${varios} del evento` });
  }
};

// GET /api/eventos/:id/staff/waiters (HU-30 · RF-37) y /staff/cooks (HU-57 · RF-64) — checklist del personal de un rol
// programado en el evento. Es la «foto» actual (sin historial, RF-38). Un evento sin nadie de ese rol responde 200 con la
// lista vacía; solo un evento que no existe da 404.
const listarChecklist = (rol) => async (req, res) => {
  const { varios } = ROLES_ASIGNABLES[rol];
  const id = idDeRuta(req.params.id);
  if (id === null) return datosInvalidos(res, 'El identificador del evento no es válido.');
  try {
    const evento = await cargarEvento(pool, id);
    if (!evento) return res.status(404).json({ error: 'Evento no encontrado' });
    const filas = await consultarChecklist(pool, id, rol);
    res.json({
      event_id: id,
      evento_id: id,
      total_assigned: filas.length,
      total_asignados: filas.length,
      staff_checklist: filas.map((f) => ({
        staff_id: f.id,
        full_name: f.nombre_completo,
        contact_info: f.contacto,
        assignment_status: CODIGO_INGLES[f.estado],
        personal_id: f.id,
        nombre_completo: f.nombre_completo,
        contacto: f.contacto,
        estado: f.estado
      }))
    });
  } catch (error) {
    console.error(`Error al consultar la lista de ${varios} programados (HU-30, HU-57):`, error);
    res.status(500).json({ error: `Error al consultar la lista de ${varios} programados` });
  }
};

// GET /api/eventos/:id/meseros|cocineros/disponibles — todos los activos de ese rol, con su situación frente a ESTE evento
const listarDisponibles = (rol) => async (req, res) => {
  const { varios, requeridos: calcular } = ROLES_ASIGNABLES[rol];
  const id = idDeRuta(req.params.id);
  if (id === null) return datosInvalidos(res, 'El identificador del evento no es válido.');
  try {
    const evento = await cargarEvento(pool, id);
    if (!evento) return res.status(404).json({ error: 'Evento no encontrado' });
    const { rows: personas } = await pool.query(
      'SELECT id, nombre_completo, contacto FROM personal WHERE activo = true AND rol = $1 ORDER BY lower(nombre_completo), id',
      [rol]
    );
    const { rows: propios } = await pool.query('SELECT personal_id, estado FROM evento_personal WHERE evento_id = $1', [id]);
    const asignados = new Map(propios.map((r) => [r.personal_id, r.estado]));
    // Por «no puede» ese día solo se revisa a quien aún no está en este evento: los ya asignados conservan su lugar
    const conflictos = await conflictosDeCruce(pool, id, personas.map((m) => m.id), personas.filter((m) => !asignados.has(m.id)).map((m) => m.id));
    const candidatos = personas.map((m) => ({
      ...m,
      asignado: asignados.has(m.id),
      estado: asignados.get(m.id) || null,
      ocupado_en: conflictos
        .filter((c) => c.personal_id === m.id)
        .map(({ evento_id, nombre_evento, fecha, horario, motivo }) => ({ evento_id, nombre_evento, fecha, horario, motivo }))
    }));
    const requeridos = calcular(evento.asistentes);
    res.json({ evento_id: id, rol, requeridos, [`${varios}_requeridos`]: requeridos, candidatos, [varios]: candidatos });
  } catch (error) {
    console.error(`Error al consultar los ${varios} disponibles (HU-28, HU-56):`, error);
    res.status(500).json({ error: `Error al consultar los ${varios} disponibles` });
  }
};

// PUT|POST /api/eventos/:id/meseros | cocineros — sincronización completa de UN rol (el otro no se toca)
const asignar = (rol) => async (req, res) => {
  const { uno, varios, regla, requeridos: calcular } = ROLES_ASIGNABLES[rol];
  const id = idDeRuta(req.params.id);
  if (id === null) return datosInvalidos(res, 'El identificador del evento no es válido.');
  const datos = validarAsignacion(req.body, rol);
  if (datos.error) return datosInvalidos(res, datos.error);

  const cliente = await pool.connect();
  try {
    await cliente.query('BEGIN');
    // Se bloquea el evento: dos sincronizaciones a la vez sobre el mismo evento se turnan
    const evento = await cargarEvento(cliente, id, true);
    if (!evento) {
      await cliente.query('ROLLBACK');
      return res.status(404).json({ error: 'Evento no encontrado' });
    }
    if (ESTADOS_CERRADOS.includes(evento.estado)) {
      await cliente.query('ROLLBACK');
      return res.status(409).json({ error: 'Conflicto', detalle: `No se puede asignar personal a un evento ${evento.estado}.` });
    }

    // Quienes ya están en este evento como «no puede» se quedan así y no cuentan para el tope ni para los cruces (HU-29)
    const { rows: actuales } = await cliente.query(
      'SELECT ep.personal_id, ep.estado FROM evento_personal ep JOIN personal p ON p.id = ep.personal_id WHERE ep.evento_id = $1 AND p.rol = $2',
      [id, rol]
    );
    const noPueden = new Set(actuales.filter((r) => r.estado === ESTADO_NO_CUENTA).map((r) => r.personal_id));
    const yaAsignados = new Set(actuales.map((r) => r.personal_id));
    const queCuentan = datos.ids.filter((x) => !noPueden.has(x));

    // TOPE: no más personas del rol que las requeridas
    const requeridos = calcular(evento.asistentes);
    if (queCuentan.length > requeridos) {
      await cliente.query('ROLLBACK');
      return datosInvalidos(
        res,
        `Este evento requiere ${requeridos} ${requeridos === 1 ? uno : varios} (${regla}): no puedes asignar más (enviaste ${queCuentan.length}${noPueden.size ? ', sin contar a quienes marcaste como «no puede»' : ''}).`
      );
    }

    if (datos.ids.length > 0) {
      // Todos deben existir, estar activos y ser de este rol. FOR UPDATE y en orden de id: quien asigna a la misma persona a
      // otro evento (o la elimina) espera a que esto termine, así dos asignaciones a la vez no la cruzan.
      const { rows: validos } = await cliente.query(
        'SELECT id FROM personal WHERE id = ANY($1::int[]) AND activo = true AND rol = $2 ORDER BY id FOR UPDATE',
        [datos.ids, rol]
      );
      const existentes = new Set(validos.map((v) => v.id));
      const invalidos = datos.ids.filter((x) => !existentes.has(x));
      if (invalidos.length > 0) {
        await cliente.query('ROLLBACK');
        return datosInvalidos(res, `Uno o más ${varios} no son válidos o están inactivos (ids: ${invalidos.join(', ')}).`);
      }

      // CRUCES y «NO PUEDE» (RN-21): ninguno puede estar en otro evento que se cruce con este, ni haber marcado «no puede»
      // en otro evento de esta misma fecha (esto último solo se revisa a quien se agrega ahora, no a quien ya estaba)
      const conflictos = await conflictosDeCruce(cliente, id, queCuentan, queCuentan.filter((x) => !yaAsignados.has(x)));
      if (conflictos.length > 0) {
        await cliente.query('ROLLBACK');
        const c = conflictos[0];
        const otros = conflictos.length > 1 ? ` (y ${conflictos.length - 1} conflicto${conflictos.length - 1 === 1 ? '' : 's'} más)` : '';
        const ayuda = c.motivo === 'no_puede' ? '' : ' Si un evento termina justo cuando empieza el otro, sí se puede asignar.';
        return res.status(409).json({
          error: 'Conflicto',
          detalle: `${frase(c)}${otros}${ayuda}`,
          conflictos: conflictos.map(camposConflicto)
        });
      }
    }

    // Sincronización exacta: se quitan los de este rol que ya no vienen (borrado físico, RF-38: sin historial de asignaciones)
    // y se agregan los nuevos «por_confirmar». Los que ya estaban no se tocan: conservan su estado. Las asignaciones del
    // OTRO rol no se borran: guardar los meseros no quita a los cocineros, ni al revés.
    await cliente.query(
      `DELETE FROM evento_personal
       WHERE evento_id = $1 AND NOT (personal_id = ANY($2::int[])) AND personal_id IN (SELECT id FROM personal WHERE rol = $3)`,
      [id, datos.ids, rol]
    );
    await cliente.query(
      `INSERT INTO evento_personal (evento_id, personal_id, estado) SELECT $1, unnest($2::int[]), $3 ON CONFLICT (evento_id, personal_id) DO NOTHING`,
      [id, datos.ids, ESTADO_POR_DEFECTO]
    );
    const respuesta = await armarAsignacion(cliente, id, evento.asistentes, rol);
    try {
      const { calcularRecursosEvento, sincronizarTablaBalance } = require('./balanceController');
      const calculados = await calcularRecursosEvento(cliente, id);
      await sincronizarTablaBalance(cliente, id, calculados, false);
    } catch (eBalance) {
      console.warn(`Advertencia al sincronizar balance en asignacion de ${varios}:`, eBalance.message);
    }
    await cliente.query('COMMIT');
    res.json(respuesta);
  } catch (error) {
    await cliente.query('ROLLBACK').catch(() => {});
    console.error(`Error al asignar ${varios} a un evento (HU-28, HU-56):`, error);
    res.status(500).json({ error: `Error al asignar los ${varios} al evento` });
  } finally {
    cliente.release();
  }
};

// PATCH /api/eventos/:id/meseros|cocineros/:personalId/estado  { estado }  (también /staff/:personalId/status con { status })
// `rol` null (la ruta /staff) sirve para cualquiera: el rol se toma de la persona asignada.
const cambiarEstado = (rol = null) => async (req, res) => {
  const quien = rol ? ROLES_ASIGNABLES[rol].uno : 'personal';
  const id = idDeRuta(req.params.id);
  const personalId = idDeRuta(req.params.personalId);
  if (id === null) return datosInvalidos(res, 'El identificador del evento no es válido.');
  if (personalId === null) return datosInvalidos(res, `El identificador del ${quien} no es válido.`);
  const datos = validarEstado(req.body);
  if (datos.error) return datosInvalidos(res, datos.error);

  const cliente = await pool.connect();
  try {
    await cliente.query('BEGIN');
    const evento = await cargarEvento(cliente, id, true);
    if (!evento) {
      await cliente.query('ROLLBACK');
      return res.status(404).json({ error: 'Evento no encontrado' });
    }
    // La asignación debe existir (y la persona seguir activa). Se bloquea a la persona igual que al asignar.
    const { rows } = await cliente.query(
      `SELECT ep.estado, p.nombre_completo, p.rol
       FROM evento_personal ep JOIN personal p ON p.id = ep.personal_id
       WHERE ep.evento_id = $1 AND ep.personal_id = $2 AND p.activo = true AND ($3::text IS NULL OR p.rol = $3)
       FOR UPDATE OF ep, p`,
      [id, personalId, rol]
    );
    if (rows.length === 0) {
      await cliente.query('ROLLBACK');
      const detalle = rol ? `Ese ${quien} no está asignado a este evento.` : 'Esa persona no está asignada a este evento.';
      return res.status(404).json({ error: 'Asignación no encontrada', detalle });
    }
    if (ESTADOS_CERRADOS.includes(evento.estado)) {
      await cliente.query('ROLLBACK');
      return res.status(409).json({ error: 'Conflicto', detalle: `No se puede cambiar el estado del personal de un evento ${evento.estado}.` });
    }

    const { estado: anterior, nombre_completo: nombre, rol: rolPersona = rol || 'mesero' } = rows[0];
    const { uno, varios } = ROLES_ASIGNABLES[rolPersona];
    // Si vuelve a contar (de «no puede» a «por confirmar»/«confirmado») debe caber en el tope y no cruzarse con otro evento
    if (anterior === ESTADO_NO_CUENTA && datos.estado !== ESTADO_NO_CUENTA) {
      const actual = await armarAsignacion(cliente, id, evento.asistentes, rolPersona);
      if (actual.total_utiles + 1 > actual.requeridos) {
        await cliente.query('ROLLBACK');
        return datosInvalidos(
          res,
          `Este evento requiere ${actual.requeridos} ${actual.requeridos === 1 ? uno : varios} y ya hay ${actual.total_utiles} que cuentan: ${nombre} no puede volver a contar sin quitar antes a otro.`
        );
      }
      const conflictos = await conflictosDeCruce(cliente, id, [personalId]);
      if (conflictos.length > 0) {
        await cliente.query('ROLLBACK');
        const c = conflictos[0];
        return res.status(409).json({ error: 'Conflicto', detalle: frase(c, nombre), conflictos: conflictos.map(camposConflicto) });
      }
    }

    await cliente.query('UPDATE evento_personal SET estado = $3 WHERE evento_id = $1 AND personal_id = $2', [id, personalId, datos.estado]);
    const asignacion = await armarAsignacion(cliente, id, evento.asistentes, rolPersona);
    try {
      const { calcularRecursosEvento, sincronizarTablaBalance } = require('./balanceController');
      const calculados = await calcularRecursosEvento(cliente, id);
      await sincronizarTablaBalance(cliente, id, calculados, false);
    } catch (eBalance) {
      console.warn(`Advertencia al sincronizar balance en cambio de estado de ${uno}:`, eBalance.message);
    }
    await cliente.query('COMMIT');
    res.json({
      evento_id: id,
      personal_id: personalId,
      nombre_completo: nombre,
      rol: rolPersona,
      estado: datos.estado,
      event_id: id,
      staff_id: personalId,
      full_name: nombre,
      assignment_status: CODIGO_INGLES[datos.estado],
      asignacion
    });
  } catch (error) {
    await cliente.query('ROLLBACK').catch(() => {});
    console.error('Error al cambiar el estado de una asignación (HU-29, HU-56):', error);
    res.status(500).json({ error: 'Error al cambiar el estado de la asignación' });
  } finally {
    cliente.release();
  }
};

module.exports = {
  armarAsignacion,
  listarChecklistMeseros: listarChecklist('mesero'),
  listarChecklistCocineros: listarChecklist('cocinero'),
  // Meseros (HU-28, HU-29)
  listarMeserosDelEvento: listarDelEvento('mesero'),
  listarMeserosDisponibles: listarDisponibles('mesero'),
  asignarMeseros: asignar('mesero'),
  cambiarEstadoMesero: cambiarEstado('mesero'),
  // Cocineros (HU-56)
  listarCocinerosDelEvento: listarDelEvento('cocinero'),
  listarCocinerosDisponibles: listarDisponibles('cocinero'),
  asignarCocineros: asignar('cocinero'),
  cambiarEstadoCocinero: cambiarEstado('cocinero'),
  // Cualquiera de los dos (ruta /staff/:personalId/status)
  cambiarEstadoPersonal: cambiarEstado()
};
