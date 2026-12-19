// Middleware que protege una ruta: exige "Authorization: Bearer <token>" con un JWT válido.
const { TokenExpiredError } = require('jsonwebtoken');
const { verificar } = require('./token');
const { asignarUsuario } = require('../logger/contexto');

// Bearer (sin distinguir mayúsculas) seguido de un JWT compacto: tres segmentos base64url.
const CABECERA_BEARER = /^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/i;

const RECHAZOS = {
  TOKEN_AUSENTE: 'Se requiere un token de acceso',
  TOKEN_MALFORMADO: 'La cabecera Authorization debe tener el formato Bearer <token>',
  TOKEN_INVALIDO: 'El token no es válido',
  TOKEN_EXPIRADO: 'El token ha expirado',
};

// 401 con la cabecera que indica el esquema esperado. Se registra el código, nunca el token.
function rechazar(req, res, codigo) {
  req.log.warn('Acceso rechazado', { codigo, url: req.originalUrl });
  res.set('WWW-Authenticate', 'Bearer').status(401).json({ mensaje: RECHAZOS[codigo], codigo });
}

function verificarToken(req, res, next) {
  const cabecera = req.get('authorization');
  if (!cabecera) return rechazar(req, res, 'TOKEN_AUSENTE');

  const coincidencia = CABECERA_BEARER.exec(cabecera.trim());
  if (!coincidencia) return rechazar(req, res, 'TOKEN_MALFORMADO');

  let payload;
  try {
    payload = verificar(coincidencia[1]);
  } catch (error) {
    if (error instanceof TokenExpiredError) return rechazar(req, res, 'TOKEN_EXPIRADO');
    if (error.name === 'JsonWebTokenError' || error.name === 'NotBeforeError') {
      return rechazar(req, res, 'TOKEN_INVALIDO');
    }
    return next(error); // falla del servidor (por ejemplo, sin JWT_SECRET)
  }

  // Identidad verificada: el usuario sale del token y sus eventos van también a su archivo.
  req.auth = payload;
  asignarUsuario(req, payload.sub);
  next();
}

module.exports = verificarToken;
