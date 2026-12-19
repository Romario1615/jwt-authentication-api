// Contexto por petición: identificador, usuario y archivo de log propio de cada usuario.
// El usuario no lo declara el cliente: lo asigna auth/verificarToken.js a partir del JWT verificado.
const crypto = require('crypto');
const path = require('path');
const winston = require('winston');
require('winston-daily-rotate-file');
const logger = require('./index');

const USUARIO_VALIDO = /^[A-Za-z0-9_-]{1,32}$/;
// Tope de archivos de usuario abiertos a la vez (se cierra el usado hace más tiempo).
const MAX_USUARIOS_ACTIVOS = Number(process.env.MAX_USUARIOS_ACTIVOS) || 50;
const transportesPorUsuario = new Map(); // orden de inserción = orden de uso (LRU)

// Deja pasar solo los eventos del usuario indicado.
// Las líneas de Morgan no llevan metadatos: se reconocen por el token "usuario=" del final.
function soloDelUsuario(usuario) {
  return winston.format((info) => {
    const lineaHttp = typeof info.message === 'string' && info.message.endsWith(` usuario=${usuario}`);
    return info.usuario === usuario || lineaHttp ? info : false;
  })();
}

// Agrega (una sola vez por usuario) un archivo diario en logs/usuarios/<usuario>-AAAA-MM-DD.log.
function archivoDelUsuario(usuario) {
  const existente = transportesPorUsuario.get(usuario);
  if (existente) {
    // Lo mueve al final: pasa a ser el usado más recientemente.
    transportesPorUsuario.delete(usuario);
    transportesPorUsuario.set(usuario, existente);
    return;
  }

  // Si se alcanzó el tope, cierra el transporte usado hace más tiempo.
  if (transportesPorUsuario.size >= MAX_USUARIOS_ACTIVOS) {
    const [antiguo, transporteAntiguo] = transportesPorUsuario.entries().next().value;
    logger.remove(transporteAntiguo);
    transporteAntiguo.close?.();
    transportesPorUsuario.delete(antiguo);
  }

  const carpeta = path.join(logger.directorio, 'usuarios');
  const transporte = new winston.transports.DailyRotateFile({
    filename: path.join(carpeta, `${usuario}-%DATE%.log`),
    datePattern: 'YYYY-MM-DD',
    zippedArchive: true,
    maxSize: '5m',
    maxFiles: '14d',
    auditFile: path.join(carpeta, `.${usuario}-audit.json`),
    format: soloDelUsuario(usuario),
  });
  logger.add(transporte);
  transportesPorUsuario.set(usuario, transporte);
}

// Toda petición empieza como "anonimo" con un requestId propio.
function contexto(req, res, next) {
  req.requestId = crypto.randomUUID().slice(0, 8);
  req.usuario = 'anonimo';
  // Logger hijo: cada evento de esta petición lleva requestId y usuario.
  req.log = logger.child({ requestId: req.requestId, usuario: req.usuario });
  res.set('x-request-id', req.requestId);
  next();
}

// Identifica a la petición con un usuario autenticado: abre su archivo y renueva el logger hijo.
function asignarUsuario(req, usuario) {
  req.usuario = usuario;
  if (USUARIO_VALIDO.test(usuario)) archivoDelUsuario(usuario);
  req.log = logger.child({ requestId: req.requestId, usuario });
}

module.exports = contexto;
module.exports.asignarUsuario = asignarUsuario;
