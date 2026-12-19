// Imprime un token ya vencido de L00412345, firmado con el JWT_SECRET de .env.
// Sirve para probar el caso TOKEN_EXPIRADO desde Postman Desktop:
//   npm.cmd run token:expirado
const { buscar } = require('../auth/usuarios');
const { firmar, problemaDeConfiguracion } = require('../auth/token');

const problema = problemaDeConfiguracion();
if (problema) {
  console.error(problema);
  process.exit(1);
}

// Emitido hace dos horas: con cualquier vigencia de hasta dos horas ya está vencido.
const emitido = Math.floor(Date.now() / 1000) - 2 * 60 * 60;
console.log(firmar(buscar('L00412345'), { emitido }));
