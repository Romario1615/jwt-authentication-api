// POST /login: valida las credenciales y entrega un JWT de acceso.
const express = require('express');
const jwt = require('jsonwebtoken');
const { verificarCredenciales } = require('../auth/usuarios');
const { firmar } = require('../auth/token');
const { asignarUsuario } = require('../logger/contexto');

const router = express.Router();

router.post('/login', (req, res) => {
  const { usuario, password } = req.body || {};

  if (typeof usuario !== 'string' || typeof password !== 'string' || !usuario || !password) {
    return res.status(400).json({ mensaje: 'Usuario y contraseña son obligatorios' });
  }

  const datos = verificarCredenciales(usuario, password);
  if (!datos) {
    // Se registra solo el usuario (recortado); la contraseña nunca llega al log.
    req.log.warn('Inicio de sesión fallido', { usuario: usuario.slice(0, 64) });
    return res.status(401).json({ mensaje: 'Credenciales incorrectas' });
  }

  const token = firmar(datos);
  const { iat, exp } = jwt.decode(token);

  asignarUsuario(req, datos.usuario);
  req.log.info('Inicio de sesión correcto', { usuario: datos.usuario });
  res.json({ token, tipo: 'Bearer', expiraEn: exp - iat });
});

module.exports = router;
