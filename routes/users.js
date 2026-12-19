// Rutas /users: cada caso genera un log de distinto nivel (protegidas con JWT en app.js).
const express = require('express');

const router = express.Router();

// Datos en memoria: estudiantes de los campus de la ESPE.
const estudiantes = [
  { id: 1, nombre: 'María Fernanda Guerrero', carrera: 'Tecnologías de la Información', campus: 'Sangolquí' },
  { id: 2, nombre: 'Carlos Andrés Paredes', carrera: 'Ingeniería Mecatrónica', campus: 'Latacunga' },
  { id: 3, nombre: 'Daniela Sofía Cevallos', carrera: 'Ingeniería de Software', campus: 'Sangolquí' },
  { id: 4, nombre: 'José Luis Benavides', carrera: 'Ingeniería Agropecuaria', campus: 'Santo Domingo' },
  { id: 5, nombre: 'Valeria Cristina Mora', carrera: 'Ingeniería Automotriz', campus: 'Latacunga' },
];

// info: acceso general.
router.get('/', (req, res) => {
  req.log.info('Listado de estudiantes consultado', { total: estudiantes.length });
  res.json(estudiantes);
});

router.get('/:id', (req, res, next) => {
  const { id } = req.params;

  // debug: consulta por ID.
  req.log.debug('Consulta de estudiante por ID', { id });

  // warn: el ID debe ser un entero positivo.
  if (!/^[1-9]\d*$/.test(id)) {
    req.log.warn('ID inválido recibido', { id });
    return res.status(400).json({ mensaje: 'El ID debe ser un número entero positivo.' });
  }

  // error: el ID 99 simula una falla interna que atiende el manejador de errores.
  if (id === '99') {
    req.log.error('Falla simulada al consultar el estudiante', { id });
    return next(new Error('Error simulado al consultar el estudiante 99'));
  }

  const estudiante = estudiantes.find((e) => e.id === Number(id));
  if (!estudiante) {
    req.log.warn('Estudiante no encontrado', { id });
    return res.status(404).json({ mensaje: `No existe un estudiante con ID ${id}.` });
  }

  req.log.info('Estudiante encontrado', { id });
  res.json(estudiante);
});

module.exports = router;
