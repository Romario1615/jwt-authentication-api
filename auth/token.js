// Emisión y verificación de los JWT (HS256) con jsonwebtoken.
const jwt = require('jsonwebtoken');

const EMISOR = 'bitacora-espe';
const ALGORITMO = 'HS256';
const LARGO_MINIMO_SECRETO = 32;

const SECRETO = process.env.JWT_SECRET;
// Un número sin unidad son segundos ("900"); un texto usa el formato de ms ("15m", "1h").
const EXPIRA = /^\d+$/.test(process.env.JWT_EXPIRA || '') ? Number(process.env.JWT_EXPIRA) : process.env.JWT_EXPIRA || '15m';

// Explica qué falta en la configuración, o devuelve null si todo está bien.
function problemaDeConfiguracion() {
  if (!SECRETO) {
    return 'Falta la variable JWT_SECRET. Crea el archivo .env a partir de .env.example (ver README).';
  }
  if (SECRETO.length < LARGO_MINIMO_SECRETO) {
    return `JWT_SECRET debe tener al menos ${LARGO_MINIMO_SECRETO} caracteres (tiene ${SECRETO.length}).`;
  }
  return null;
}

function exigirConfiguracion() {
  const problema = problemaDeConfiguracion();
  if (problema) throw new Error(problema);
}

// Firma un token con los datos públicos del usuario. "emitido" (segundos Unix) permite
// fechar el token en el pasado; solo lo usa el script del token vencido.
function firmar({ usuario, nombre, rol }, { emitido } = {}) {
  exigirConfiguracion();
  const payload = { sub: usuario, nombre, rol };
  if (emitido !== undefined) payload.iat = emitido;
  return jwt.sign(payload, SECRETO, { algorithm: ALGORITMO, expiresIn: EXPIRA, issuer: EMISOR });
}

// Devuelve el payload si la firma, el algoritmo, el emisor y la vigencia son correctos.
// Si no, lanza TokenExpiredError o JsonWebTokenError.
function verificar(token) {
  exigirConfiguracion();
  return jwt.verify(token, SECRETO, { algorithms: [ALGORITMO], issuer: EMISOR });
}

module.exports = { EMISOR, problemaDeConfiguracion, firmar, verificar };
