/**
 * Rutas del personal (meseros y cocineros): registrar y listar (HU-26 · RF-33, HU-55 · RF-62) y eliminar (HU-27 · RF-34).
 * NO hay PUT ni PATCH: los datos del personal no se modifican (si hubo un error, se elimina y se vuelve a registrar).
 */
const { Router } = require('express');
const { crearPersonal, listarPersonal, eliminarPersonal, metodoNoPermitido } = require('../controllers/personalController');

const router = Router();

// POST /api/personal -> registra un mesero o un cocinero
router.post('/', crearPersonal);

// GET /api/personal -> lista el personal activo (filtro opcional ?rol=mesero o ?rol=cocinero)
router.get('/', listarPersonal);

// DELETE /api/personal/:id -> elimina un mesero o un cocinero (borrado lógico)
router.delete('/:id', eliminarPersonal);

// Cualquier otro método sobre /:id responde 405 con «Allow: DELETE»
router.all('/:id', metodoNoPermitido);

module.exports = router;
