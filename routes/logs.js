// Rutas /logs (protegidas con JWT): resumen por nivel y consultas de la bitácora.
const fs = require('fs');
const path = require('path');
const express = require('express');
const logger = require('../logger');
const {
  ARCHIVO_APLICACION, patronDiario, archivoMasReciente, nivelDeLinea, contarPorNivel, leerEntradas,
} = require('../utils/logReader');

const router = express.Router();
const LOG_DIR = logger.directorio;
const NIVELES = ['ERROR', 'WARN', 'INFO', 'HTTP', 'DEBUG'];
const USUARIO_VALIDO = /^[A-Za-z0-9_-]{1,32}$/;

// GET /logs/resumen -> { "INFO": 5, "ERROR": 2, "WARN": 1, ... } del archivo más reciente.
router.get('/resumen', (req, res) => {
  // 1. Listar la carpeta y quedarse con el application-AAAA-MM-DD.log[.N] modificado más recientemente.
  const archivos = fs.readdirSync(LOG_DIR)
    .filter((nombre) => ARCHIVO_APLICACION.test(nombre))
    .map((nombre) => ({ nombre, modificado: fs.statSync(path.join(LOG_DIR, nombre)).mtimeMs }))
    .sort((a, b) => b.modificado - a.modificado);

  if (archivos.length === 0) {
    return res.status(404).json({ mensaje: 'Todavía no existe un archivo de log de la aplicación.' });
  }
  const masReciente = archivos[0].nombre;

  // 2. Leer el contenido y separarlo por líneas.
  const contenido = fs.readFileSync(path.join(LOG_DIR, masReciente), 'utf8');
  const lineas = contenido.split('\n');

  // 3. Contar las entradas por nivel (las líneas de una traza no tienen nivel y se omiten).
  const resumen = {};
  for (const linea of lineas) {
    const nivel = nivelDeLinea(linea.trimEnd());
    if (nivel) resumen[nivel] = (resumen[nivel] || 0) + 1;
  }

  res.set('x-log-file', masReciente).json(resumen);
});

// GET /logs/archivos -> archivos de log con su tamaño y fecha de modificación.
// Incluye las partes por tamaño (.log.1, .log.2...) y las comprimidas (.gz).
router.get('/archivos', (req, res) => {
  const listar = (carpeta, prefijo) => (fs.existsSync(carpeta) ? fs.readdirSync(carpeta) : [])
    .filter((nombre) => /\.log(\.\d+)?(\.gz)?$/.test(nombre))
    .map((nombre) => {
      const datos = fs.statSync(path.join(carpeta, nombre));
      return { nombre: prefijo + nombre, bytes: datos.size, modificado: datos.mtime.toISOString() };
    });

  const archivos = [...listar(LOG_DIR, ''), ...listar(path.join(LOG_DIR, 'usuarios'), 'usuarios/')]
    .sort((a, b) => a.nombre.localeCompare(b.nombre));
  res.json(archivos);
});

// GET /logs/ultimos?n=30&nivel=ERROR -> últimas entradas del archivo más reciente, ya separadas.
router.get('/ultimos', (req, res) => {
  const n = Math.min(Math.max(Number.parseInt(req.query.n, 10) || 30, 1), 200);
  const nivel = typeof req.query.nivel === 'string' ? req.query.nivel.toUpperCase() : '';
  if (nivel && !NIVELES.includes(nivel)) {
    return res.status(400).json({ mensaje: `Nivel desconocido. Usa uno de: ${NIVELES.join(', ')}.` });
  }

  const archivo = archivoMasReciente(LOG_DIR);
  if (!archivo) return res.json([]);

  const entradas = leerEntradas(fs.readFileSync(path.join(LOG_DIR, archivo), 'utf8'));
  res.set('x-log-file', archivo).json(entradas.filter((e) => !nivel || e.nivel === nivel).slice(-n));
});

// GET /logs/usuario/:usuario -> resumen por nivel del archivo de ese usuario.
router.get('/usuario/:usuario', (req, res) => {
  if (!USUARIO_VALIDO.test(req.params.usuario)) {
    return res.status(400).json({ mensaje: 'El usuario solo admite letras, números, guion y guion bajo.' });
  }
  const { usuario } = req.params;

  // Sin distinguir mayúsculas: "l00412345" encuentra el archivo de "L00412345".
  const carpeta = path.join(LOG_DIR, 'usuarios');
  const archivo = archivoMasReciente(carpeta, new RegExp(patronDiario(usuario).source, 'i'));
  const niveles = archivo ? contarPorNivel(fs.readFileSync(path.join(carpeta, archivo), 'utf8')) : {};

  // Sin archivo, o con un archivo sin entradas, no hay nada que resumir.
  if (Object.keys(niveles).length === 0) {
    req.log.warn('Sin registros para el usuario', { consultado: usuario });
    return res.status(404).json({ mensaje: `No hay registros para el usuario ${usuario}.` });
  }
  res.json({ usuario, archivo: `usuarios/${archivo}`, niveles });
});

module.exports = router;
