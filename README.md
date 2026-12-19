# Bitácora ESPE · API REST con autenticación JWT

API Express de consulta de estudiantes de los campus de la ESPE (Sangolquí, Latacunga y Santo Domingo) con registro de eventos en Winston. Sobre la API del laboratorio de manejo de logs se agregó autenticación con JSON Web Tokens: `POST /login` entrega un token firmado con HS256 y las rutas de estudiantes, perfil y bitácora solo responden si la petición lo envía en la cabecera `Authorization: Bearer <token>`.

Tarea 1 de Aplicaciones Distribuidas (NRC 37869), Universidad de las Fuerzas Armadas ESPE.

## Arranque

Se comprobó con Node.js 24.19.0 y npm 11.17.0. Los comandos se ejecutan en PowerShell desde la raíz del repositorio.

1. Instala las dependencias y crea `.env` con un secreto aleatorio de 96 caracteres. Ejecuta la segunda línea una sola vez; si ya tienes un `.env`, edita ese archivo.

   ```powershell
   npm.cmd ci
   node -e "const f=require('node:fs'), c=require('node:crypto'); const s=f.readFileSync('.env.example','utf8').replace('JWT_SECRET=', 'JWT_SECRET='+c.randomBytes(48).toString('hex')); f.writeFileSync('.env',s,{flag:'wx'})"
   ```

2. Inicia el servidor. `npm.cmd start` carga `.env` con la opción `--env-file-if-exists` de Node.

   ```powershell
   npm.cmd start
   ```

La API queda en `http://localhost:3000`. Si `JWT_SECRET` falta o tiene menos de 32 caracteres, el servidor no arranca y explica el motivo en la consola.

| Variable | Uso | Valor por defecto |
| --- | --- | --- |
| `JWT_SECRET` | Secreto con el que se firman y verifican los tokens (obligatorio, 32 caracteres o más) | — |
| `JWT_EXPIRA` | Vigencia del token: `15m`, `1h` o un número de segundos | `15m` |
| `PORT` | Puerto del servidor | `3000` |
| `LOG_DIR` | Carpeta de los archivos de log | `logs/` |
| `LOG_LEVEL` | Nivel mínimo que se registra | `debug` |

Otros scripts:

| Comando | Qué hace |
| --- | --- |
| `npm.cmd test` | Ejecuta la colección de Postman con Newman |
| `npm.cmd run token:expirado` | Imprime un token ya vencido, firmado con el `JWT_SECRET` de `.env` |
| `npm.cmd run leer:logs` | Analiza el archivo de log más reciente con `utils/logReader.js` |

## Credenciales de prueba

Los usuarios viven en memoria (`auth/usuarios.js`). De cada contraseña solo se guarda una sal aleatoria y su hash scrypt de 64 bytes; al iniciar sesión se recalcula el hash y se compara con `crypto.timingSafeEqual`.

| Usuario | Contraseña | Nombre | Rol |
| --- | --- | --- | --- |
| `L00412345` | `Espe2026*` | Romario Alban | estudiante |
| `docente` | `Docente2026*` | Luis Castillo | docente |

## Rutas

| Método | Ruta | Acceso | Resultado |
| --- | --- | --- | --- |
| GET | `/` | Pública | `200` con la descripción del servicio y sus rutas |
| POST | `/login` | Pública | `200` con el token, `400` si faltan campos, `401` si las credenciales no son válidas |
| GET | `/users` | Token | `200` con los cinco estudiantes |
| GET | `/users/:id` | Token | `200` con el estudiante, `400` si el ID no es un entero positivo, `404` si no existe y `500` para el ID 99 |
| GET | `/perfil` | Token | `200` con `sub`, `nombre`, `rol`, `emitido` y `expira` del token |
| GET | `/logs/resumen` | Token | `200` con el conteo por nivel del archivo de log más reciente |
| GET | `/logs/archivos` | Token | `200` con nombre, tamaño y fecha de cada archivo de log |
| GET | `/logs/ultimos?n=30&nivel=ERROR` | Token | `200` con las últimas entradas separadas en fecha, nivel, mensaje y metadatos |
| GET | `/logs/usuario/:usuario` | Token | `200` con el conteo por nivel del archivo del usuario o `404` si no tiene registros |

Cualquier token válido da acceso a las rutas protegidas. Una ruta inexistente responde `404`, un JSON mal formado responde `400` y un error no controlado responde `500` con el `requestId`.

## Flujo JWT

1. El cliente envía sus credenciales:

   ```http
   POST /login
   Content-Type: application/json

   {"usuario":"L00412345","password":"Espe2026*"}
   ```

2. Si son correctas, la API firma un token con `jsonwebtoken` (`auth/token.js`) y responde:

   ```json
   {"token":"eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOi...","tipo":"Bearer","expiraEn":900}
   ```

   El token tiene tres partes en base64url separadas por puntos. El header indica `{"alg":"HS256","typ":"JWT"}`; el payload lleva `sub` (usuario), `nombre`, `rol`, `iat` (emisión), `exp` (vencimiento) e `iss` (`bitacora-espe`); la firma es el HMAC-SHA256 de las dos primeras partes con `JWT_SECRET`. El payload solo está codificado, no cifrado: por eso no lleva la contraseña ni otros datos sensibles.

3. El cliente envía el token en cada petición protegida:

   ```powershell
   curl.exe -H "Authorization: Bearer <token>" http://localhost:3000/users
   ```

4. El middleware `auth/verificarToken.js` comprueba el formato de la cabecera y llama a `jwt.verify` aceptando solo `HS256` y el emisor `bitacora-espe`. Si el token es válido guarda el payload en `req.auth`, toma el usuario de `sub` y deja pasar la petición.

## Errores de autenticación

Todos responden `401` con la cabecera `WWW-Authenticate: Bearer` y un JSON `{ "mensaje", "codigo" }`. En el log queda `warn` `Acceso rechazado` con el código y la URL, nunca el token.

| Código | Caso | Mensaje |
| --- | --- | --- |
| `TOKEN_AUSENTE` | No hay cabecera `Authorization` | Se requiere un token de acceso |
| `TOKEN_MALFORMADO` | La cabecera no es `Bearer <token>` (por ejemplo, `Token abc`) | La cabecera Authorization debe tener el formato Bearer <token> |
| `TOKEN_INVALIDO` | Firma que no coincide, token alterado, algoritmo distinto de HS256 o emisor distinto | El token no es válido |
| `TOKEN_EXPIRADO` | La fecha `exp` ya pasó | El token ha expirado |

En `POST /login`, un usuario inexistente y una contraseña incorrecta producen el mismo `401` `{"mensaje":"Credenciales incorrectas"}`, así la respuesta no revela qué usuarios existen. Si falta un campo o no es texto, la respuesta es `400` `{"mensaje":"Usuario y contraseña son obligatorios"}`.

## Registro de eventos

El registro es el del laboratorio de logs: niveles `error`, `warn`, `info`, `http` y `debug`, archivo diario `logs/application-AAAA-MM-DD.log` con rotación (5 MB, 14 días, compresión), `logs/errors.log`, `logs/exceptions.log` y una línea de Morgan por petición. Cada petición recibe un `requestId` de ocho caracteres que se devuelve en la cabecera `x-request-id`.

El usuario de cada evento ya no lo declara el cliente: es `anonimo` hasta que `verificarToken` valida el token y toma `sub`. A partir de ahí sus eventos llevan ese usuario y se copian también en `logs/usuarios/<usuario>-AAAA-MM-DD.log`.

| Evento | Nivel | Metadatos |
| --- | --- | --- |
| Inicio de sesión correcto | `info` | `usuario` |
| Inicio de sesión fallido | `warn` | `usuario` intentado |
| Acceso rechazado | `warn` | `codigo`, `url` |

Ni la contraseña ni el token se escriben en los logs.

```text
2026-12-19 08:38:40.355 [INFO] Inicio de sesión correcto {"requestId":"f2fbfb93","usuario":"L00412345"}
2026-12-19 08:38:40.643 [WARN] Inicio de sesión fallido {"requestId":"cb627373","usuario":"L00412345"}
2026-12-19 08:38:41.058 [WARN] Acceso rechazado {"requestId":"15bfdcb8","usuario":"anonimo","codigo":"TOKEN_AUSENTE","url":"/users"}
2026-12-19 08:38:42.087 [WARN] Acceso rechazado {"requestId":"db9252a4","usuario":"anonimo","codigo":"TOKEN_EXPIRADO","url":"/users"}
2026-12-19 08:38:42.200 [INFO] Listado de estudiantes consultado {"requestId":"5c6e4f67","usuario":"L00412345","total":5}
2026-12-19 08:38:42.201 [HTTP] GET /users 200 516 - 1.295 ms id=5c6e4f67 usuario=L00412345
```

## Estructura

```
app.js                     servidor Express: rutas públicas y protegidas, 404 y manejador de errores
auth/usuarios.js           usuarios en memoria con contraseña en hash scrypt + sal
auth/token.js              firmar(usuario) y verificar(token) con jsonwebtoken
auth/verificarToken.js     middleware Bearer con los cuatro códigos de rechazo
routes/auth.js             POST /login
routes/users.js            estudiantes en memoria
routes/logs.js             resumen y consultas de la bitácora
logger/                    logger central, Morgan y contexto por petición
utils/logReader.js         lector de logs (script y módulo)
scripts/token-expirado.js  token vencido para probar TOKEN_EXPIRADO en Postman Desktop
postman/                   colección de Postman y ejecutor de Newman
```

## Postman y Newman

La colección `postman/Tarea1 JWT.postman_collection.json` tiene cuatro carpetas que se ejecutan en orden:

1. Autenticación: login correcto (guarda el token en la variable de colección `token`), contraseña incorrecta, usuario inexistente y campos faltantes.
2. Endpoint protegido: ruta pública, `GET /users` sin token, con cabecera malformada, con firma alterada, con token vencido y con token válido; `GET /users/3` y `GET /perfil`.
3. Análisis del token: decodifica el header y el payload y comprueba `alg`, `typ`, `sub`, `rol`, `iss` y que `exp - iat` sea 900 segundos.
4. Registro: `/logs/resumen` sin token (`401`) y con token, que contiene entradas `WARN` por los accesos rechazados, y el archivo de log propio del usuario.

```powershell
npm.cmd test
npm.cmd test -- --resumen resumen-newman.json
```

`postman/probar.js` inicia la API en un puerto libre con un `JWT_SECRET` aleatorio y una carpeta de logs temporal, firma un token vencido para la variable `tokenExpirado`, ejecuta las 16 peticiones y sus 51 aserciones, cierra el servidor y borra la carpeta. No lee `.env`. Con `--resumen` guarda un JSON con el estado, la respuesta y el resultado de cada aserción de cada petición. El código de salida es distinto de cero si alguna aserción falla.

### Postman Desktop

1. Inicia la API con `npm.cmd start`.
2. Importa la colección. La variable de colección `baseUrl` apunta a `http://localhost:3000`.
3. En otra terminal ejecuta `npm.cmd run token:expirado` y pega la salida en la variable de colección `tokenExpirado`. El token se firma con el mismo `JWT_SECRET` de `.env`, así que la firma es válida y el único motivo de rechazo es la fecha `exp`.
4. Elige **Run collection**, o envía las peticiones una por una empezando por **Login correcto**.
