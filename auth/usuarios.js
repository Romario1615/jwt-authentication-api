// Usuarios en memoria. La contraseña nunca se guarda en claro: solo su sal y su hash scrypt (64 bytes).
const crypto = require('crypto');

const LARGO_HASH = 64;

const usuarios = [
  {
    usuario: 'L00412345',
    nombre: 'Romario Alban',
    rol: 'estudiante',
    sal: '354446472a51ec78e5c42ba48532a916',
    hash: 'fcdfdbba8d00174921c8366f38450b5c18b467dd32fe06be72514c23a0553f4a77f1610d3ea50681b7983c688171efa09fa47b20188a075b05cbd36edecf453b',
  },
  {
    usuario: 'docente',
    nombre: 'Luis Castillo',
    rol: 'docente',
    sal: 'd1d8cb2a24b407c058fd15d2d804da5d',
    hash: '565f4d57fd5ca6a7e47cfa3fac5bc35cbb0c3b46544fd817ce800f1b77cc3de7be55d1f801cbefc28830a58d9656247bbfcaa5ec049f2a58c847beae4dbd7ae8',
  },
];

// Hash de relleno: si el usuario no existe se calcula igual un scrypt, así la respuesta
// tarda lo mismo y el tiempo no revela qué usuarios existen.
const RELLENO = { sal: crypto.randomBytes(16).toString('hex'), hash: crypto.randomBytes(LARGO_HASH).toString('hex') };

// Datos que pueden salir de este módulo (sin sal ni hash).
const publico = ({ usuario, nombre, rol }) => ({ usuario, nombre, rol });

function buscar(usuario) {
  const encontrado = usuarios.find((u) => u.usuario === usuario);
  return encontrado ? publico(encontrado) : null;
}

// Devuelve los datos públicos del usuario si la contraseña coincide; si no, null.
function verificarCredenciales(usuario, password) {
  const encontrado = usuarios.find((u) => u.usuario === usuario);
  const { sal, hash } = encontrado || RELLENO;

  const calculado = crypto.scryptSync(password, Buffer.from(sal, 'hex'), LARGO_HASH);
  const coincide = crypto.timingSafeEqual(calculado, Buffer.from(hash, 'hex'));

  return encontrado && coincide ? publico(encontrado) : null;
}

module.exports = { buscar, verificarCredenciales };
