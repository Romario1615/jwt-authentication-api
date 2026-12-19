// Registro HTTP: Morgan genera la línea de acceso y Winston la guarda con nivel http.
const morgan = require('morgan');
const logger = require('./index');

// Morgan escribe en este stream; cada línea se envía a logger.http.
const stream = {
  write: (mensaje) => logger.http(mensaje.trim()),
};

// Tokens propios para correlacionar la petición con sus eventos (ver logger/contexto.js).
morgan.token('id', (req) => req.requestId);
morgan.token('usuario', (req) => req.usuario);

// Método, URL, estado, tamaño, tiempo de respuesta, identificador y usuario.
const formato = ':method :url :status :res[content-length] - :response-time ms id=:id usuario=:usuario';

// Las consultas correctas a /logs no se registran: leer la bitácora no debe alterar sus conteos.
// Las que fallan (4xx/5xx) sí. Se usa originalUrl porque, dentro del router, req.path ya no
// incluye el prefijo /logs; split('?') descarta la query.
function esConsultaDeLogs(req, res) {
  const ruta = req.originalUrl.split('?')[0];
  return (ruta === '/logs' || ruta.startsWith('/logs/')) && res.statusCode < 400;
}

const morganMiddleware = morgan(formato, { stream, skip: esConsultaDeLogs });

module.exports = morganMiddleware;
