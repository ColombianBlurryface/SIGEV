/**
 * Rutas de eventos.
 *
 * Crear un evento pasa primero por el middleware validarCreacionEvento,
 * que revisa los datos básicos antes de llegar al controlador.
 */
const { Router } = require('express');
const { crearEvento, actualizarEvento, listarEventos, obtenerDetalleEvento, cambiarEstadoEvento } = require('../controllers/eventosController');
const { validarCreacionEvento, validarEdicionEvento } = require('../middlewares/validarEvento');
const { calcularComprasPrevio } = require('../controllers/comprasController');
const { calcularComprasCoctelesPrevio } = require('../controllers/comprasCoctelesController');
const {
  listarMeserosDelEvento, listarMeserosDisponibles, asignarMeseros, cambiarEstadoMesero, listarChecklistMeseros,
  listarCocinerosDelEvento, listarCocinerosDisponibles, asignarCocineros, cambiarEstadoCocinero, cambiarEstadoPersonal,
  listarChecklistCocineros
} = require('../controllers/asignacionPersonalController');
const { obtenerDesviacionesPersonal } = require('../controllers/desviacionesPersonalController');
const { obtenerResumenEvento } = require('../controllers/resumenEventoController');
const { obtenerCalendario } = require('../controllers/calendarioController');
const { obtenerBalanceEvento, sincronizarBalanceEvento, cambiarEstadoRecursoBalance, establecerFechaLimiteRecurso } = require('../controllers/balanceController');

const router = Router();

// POST /api/eventos -> registra un evento con sus productos y servicios adicionales
router.post('/', validarCreacionEvento, crearEvento);

// POST /api/eventos/calcular-compras -> ingredientes a comprar de unos platos y unos asistentes, antes de guardar (HU-47)
router.post('/calcular-compras', calcularComprasPrevio);

// POST /api/eventos/calcular-compras-cocteles -> botellas de licor a comprar de unos cócteles y unos asistentes, antes de guardar (HU-45)
router.post('/calcular-compras-cocteles', calcularComprasCoctelesPrevio);

// GET /api/eventos -> lista todos los eventos ordenados por fecha
router.get('/', listarEventos);

// Eventos de un rango de fechas con solo los datos para pintarlos en el calendario (HU-36 · RF-45). Va antes de /:id
router.get('/calendar', obtenerCalendario);

// Meseros asignados a un evento (HU-28 · RF-35). PUT y POST hacen lo mismo: sincronizar la lista completa.
router.get('/:id/meseros', listarMeserosDelEvento);
router.get('/:id/meseros/disponibles', listarMeserosDisponibles);
router.put('/:id/meseros', asignarMeseros);
router.post('/:id/meseros', asignarMeseros);
// Estado de una asignación (HU-29 · RF-36): por_confirmar | confirmado | no_puede (también PENDING | CONFIRMED | UNAVAILABLE)
router.patch('/:id/meseros/:personalId/estado', cambiarEstadoMesero);
// Cocineros asignados a un evento (HU-56 · RF-63): lo mismo que los meseros, con 2 requeridos por cada 25 asistentes
router.get('/:id/cocineros', listarCocinerosDelEvento);
router.get('/:id/cocineros/disponibles', listarCocinerosDisponibles);
router.put('/:id/cocineros', asignarCocineros);
router.post('/:id/cocineros', asignarCocineros);
router.patch('/:id/cocineros/:personalId/estado', cambiarEstadoCocinero);
// Ruta general: cambia el estado de la asignación de cualquiera de los dos roles
router.patch('/:id/staff/:personalId/status', cambiarEstadoPersonal);
// Lista de meseros programados del evento, para el checklist (HU-30 · RF-37)
router.get('/:id/staff/waiters', listarChecklistMeseros);
// Lista de cocineros programados del evento, para el checklist (HU-57 · RF-64)
router.get('/:id/staff/cooks', listarChecklistCocineros);

// Desviaciones y alertas de personal (HU-25 · RF-32)
router.get('/:id/desviaciones-personal', obtenerDesviacionesPersonal);
router.get('/:id/desviaciones', obtenerDesviacionesPersonal);
router.get('/:id/staff-deviations', obtenerDesviacionesPersonal);

// Balance logístico del evento (Épica 6 · HU-31 · RF-39, RF-40)
router.get('/:id/balance', obtenerBalanceEvento);
router.get('/:id/logistics-balance', obtenerBalanceEvento);
router.get('/:eventId/logistics-balance', obtenerBalanceEvento);
router.post('/:id/balance/sincronizar', sincronizarBalanceEvento);
router.post('/:id/balance/generar', sincronizarBalanceEvento);
router.patch('/:id/balance/recursos/:recursoId', cambiarEstadoRecursoBalance);
router.patch('/:eventId/logistics-balance/items/:itemId', cambiarEstadoRecursoBalance);
router.patch('/:eventId/logistics-balance/items/:itemId/status', cambiarEstadoRecursoBalance); // Ruta del contrato (HU-34 · RF-43)
// Fecha límite para conseguir un recurso del balance (HU-33 · RF-42). Con deadline_date: null se quita.
router.put('/:id/balance/recursos/:recursoId/fecha-limite', establecerFechaLimiteRecurso);
router.put('/:eventId/logistics-balance/items/:itemId/deadline', establecerFechaLimiteRecurso);

// Resumen para la ficha del calendario: tipo, asistentes y estado del balance logístico (HU-37 · RF-46)
router.get('/:id/summary', obtenerResumenEvento);

// GET /api/eventos/:id -> detalle de un evento con sus requerimientos calculados
router.get('/:id', obtenerDetalleEvento);

// PATCH /api/eventos/:id/estado -> cambia el estado del evento (HU-51 · RF-58)
router.patch('/:id/estado', cambiarEstadoEvento);
router.patch('/:id/status', cambiarEstadoEvento);

// PUT /api/eventos/:id -> actualiza un evento con sus productos y servicios adicionales (HU-50)
router.put('/:id', validarEdicionEvento, actualizarEvento);

module.exports = router;
