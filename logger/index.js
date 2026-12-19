// Logger central de la aplicación.
const fs = require('fs');
const path = require('path');
const winston = require('winston');
require('winston-daily-rotate-file');

const { combine, timestamp, errors, colorize, printf } = winston.format;

// Directorio de logs: configurable con LOG_DIR; por defecto, la carpeta logs/ del proyecto.
const LOG_DIR = process.env.LOG_DIR || path.join(__dirname, '..', 'logs');
fs.mkdirSync(LOG_DIR, { recursive: true });

// Niveles de severidad: un número menor indica un evento más grave.
const niveles = { error: 0, warn: 1, info: 2, http: 3, debug: 4 };
winston.addColors({ error: 'red', warn: 'yellow', info: 'green', http: 'magenta', debug: 'cyan' });

// El nivel se escribe en mayúsculas: [INFO], [ERROR], [WARN]...
const nivelEnMayusculas = winston.format((info) => {
  info.level = info.level.toUpperCase();
  return info;
});

// Escribe \r y \n como texto visible: un dato de la petición no puede abrir una línea falsa.
const enUnaLinea = (texto) => String(texto).replace(/\r/g, '\\r').replace(/\n/g, '\\n');

// Línea de log: fecha nivel mensaje {metadatos}; la traza de un error va en las líneas siguientes.
const formatoLinea = printf((info) => {
  const { timestamp: fecha, level, message, stack, ...meta } = info;
  // En excepciones y rechazos globales, el mensaje ya incluye la traza.
  if (info.exception || info.rejection) return `${fecha} [${level}] ${message}`;

  // JSON.stringify ya escapa \r y \n dentro de los valores string de los metadatos.
  const datos = Object.keys(meta).length ? ` ${JSON.stringify(meta)}` : '';
  // De la traza solo se copian las líneas con sangría ("    at ..."), no las del mensaje.
  const lineasTraza = stack ? stack.split('\n').filter((linea) => /^\s/.test(linea)) : [];
  const traza = lineasTraza.length ? `\n${lineasTraza.join('\n')}` : '';
  return `${fecha} [${level}] ${enUnaLinea(message)}${datos}${traza}`;
});

// Rotación diaria: un archivo por día, comprimido al rotar, máximo 5 MB y 14 días de retención.
const archivoDiario = new winston.transports.DailyRotateFile({
  filename: path.join(LOG_DIR, 'application-%DATE%.log'),
  datePattern: 'YYYY-MM-DD',
  zippedArchive: true,
  maxSize: '5m',
  maxFiles: '14d',
  auditFile: path.join(LOG_DIR, '.application-audit.json'),
});

// Archivo para errores globales: excepciones no capturadas y promesas rechazadas sin manejar.
const archivoExcepciones = new winston.transports.File({ filename: path.join(LOG_DIR, 'exceptions.log') });

const logger = winston.createLogger({
  levels: niveles,
  level: process.env.LOG_LEVEL || 'debug',
  // Formato común: los archivos reciben la línea ya armada.
  format: combine(
    errors({ stack: true }),
    timestamp({ format: 'YYYY-MM-DD HH:mm:ss.SSS' }),
    nivelEnMayusculas(),
    formatoLinea,
  ),
  transports: [
    // La consola vuelve a armar la línea con el nivel coloreado.
    new winston.transports.Console({ format: combine(colorize(), formatoLinea), handleExceptions: true }),
    archivoDiario,
    new winston.transports.File({ filename: path.join(LOG_DIR, 'errors.log'), level: 'error' }),
  ],
  exceptionHandlers: [archivoExcepciones],
  rejectionHandlers: [archivoExcepciones],
});

// Datos compartidos con el contexto por usuario (logger/contexto.js).
logger.directorio = LOG_DIR;

module.exports = logger;
