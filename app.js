// Servidor Express de Bitácora ESPE: registro de eventos con Winston y autenticación con JWT.
const express = require('express');
const logger = require('./logger');
const contexto = require('./logger/contexto');
const morganMiddleware = require('./logger/morganMiddleware');
const verificarToken = require('./auth/verificarToken');
const { problemaDeConfiguracion } = require('./auth/token');
const authRouter = require('./routes/auth');
const usersRouter = require('./routes/users');
const logsRouter = require('./routes/logs');

const app = express();
app.disable('x-powered-by');

// Middlewares: contexto de la petición, registro HTTP con Morgan y lectura de JSON.
app.use(contexto);
app.use(morganMiddleware);
app.use(express.json());

// Rutas públicas.
app.get('/', (req, res) => {
  req.log.info('Ruta base consultada');
  res.json({
    servicio: 'Bitácora ESPE',
    descripcion: 'Consulta de estudiantes ESPE protegida con JWT y registro de eventos en Winston.',
    autenticacion: 'POST /login devuelve un token; envíalo en la cabecera Authorization: Bearer <token>.',
    publicas: ['GET /', 'POST /login'],
    protegidas: [
      'GET /users',
      'GET /users/:id',
      'GET /perfil',
      'GET /logs/resumen',
      'GET /logs/archivos',
      'GET /logs/ultimos?n=30&nivel=ERROR',
      'GET /logs/usuario/:usuario',
    ],
  });
});

app.use(authRouter);

// Rutas protegidas: requieren un JWT válido.
app.get('/perfil', verificarToken, (req, res) => {
  const { sub, nombre, rol, iat, exp } = req.auth;
  req.log.info('Perfil consultado');
  res.json({
    sub,
    nombre,
    rol,
    emitido: new Date(iat * 1000).toISOString(),
    expira: new Date(exp * 1000).toISOString(),
  });
});
app.use('/users', verificarToken, usersRouter);
app.use('/logs', verificarToken, logsRouter);

// 404: ninguna ruta atendió la petición.
app.use((req, res) => {
  logger.warn('Ruta no encontrada', { requestId: req.requestId, usuario: req.usuario, metodo: req.method, url: req.originalUrl });
  res.status(404).json({ mensaje: `La ruta ${req.method} ${req.originalUrl} no existe.` });
});

// Mensajes para los errores del cliente que produce express.json() (body-parser).
const ERRORES_DEL_CUERPO = {
  'entity.parse.failed': 'El cuerpo de la petición no es un JSON válido.',
  'entity.too.large': 'El cuerpo de la petición supera el tamaño permitido.',
  'charset.unsupported': 'El juego de caracteres del cuerpo no es compatible.',
  'encoding.unsupported': 'La codificación del cuerpo no es compatible.',
};

// Errores: un 4xx es culpa del cliente (warn y su mismo estado); el resto es un fallo
// del servidor (error con traza y 500, con el requestId para rastrearlo).
app.use((err, req, res, next) => {
  const estado = err.status || err.statusCode || 500;
  const contextoPeticion = { requestId: req.requestId, usuario: req.usuario, url: req.originalUrl };

  if (estado >= 400 && estado < 500) {
    const mensaje = ERRORES_DEL_CUERPO[err.type] || 'La petición no es válida.';
    logger.warn(mensaje, { ...contextoPeticion, estado });
    if (res.headersSent) return next(err);
    return res.status(estado).json({ mensaje });
  }

  logger.error(err.message, { ...contextoPeticion, stack: err.stack });
  if (res.headersSent) return next(err);
  res.status(500).json({ mensaje: 'Error interno', requestId: req.requestId });
});

// Arranque solo cuando se ejecuta "node app.js" (las pruebas importan la app sin escuchar).
if (require.main === module) {
  // Sin un JWT_SECRET válido no se pueden firmar ni verificar tokens: el servidor no arranca.
  const problema = problemaDeConfiguracion();
  if (problema) {
    console.error(`No se puede iniciar el servidor. ${problema}`);
    process.exit(1);
  }

  const PORT = Number(process.env.PORT) || 3000;
  app.listen(PORT, (error) => {
    if (error) {
      logger.error('No se pudo iniciar el servidor', { puerto: PORT, codigo: error.code });
      process.exitCode = 1;
      return;
    }
    logger.info(`Servidor escuchando en http://localhost:${PORT}`);
  });
}

module.exports = app;
