// Ejecuta la colección de Postman con Newman contra una instancia local de la API.
//   npm test                                  -> logs en una carpeta temporal
//   npm test -- --resumen resumen-newman.json -> además guarda un resumen JSON
// Usa un JWT_SECRET aleatorio propio de la corrida (no lee .env).
// Si LOG_DIR está definido se usa esa carpeta y se conserva al terminar.
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

const coleccion = path.join(__dirname, 'Tarea1 JWT.postman_collection.json');
const carpetaTemporal = !process.env.LOG_DIR;
if (carpetaTemporal) process.env.LOG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'jwt-logs-'));
process.env.JWT_SECRET = crypto.randomBytes(48).toString('hex');
process.env.JWT_EXPIRA = '15m';

// El logger y el módulo de tokens leen las variables al cargarse: la app se importa después.
const winston = require('winston');
const app = require('../app');
const logger = require('../logger');
const { firmar } = require('../auth/token');
const { buscar } = require('../auth/usuarios');

// La salida de Newman queda legible sin los eventos de la consola; los archivos se escriben igual.
logger.transports.filter((t) => t instanceof winston.transports.Console).forEach((t) => { t.silent = true; });

// Token firmado con el secreto de la corrida pero emitido hace dos horas: ya vencido.
function tokenVencido() {
  return firmar(buscar('L00412345'), { emitido: Math.floor(Date.now() / 1000) - 2 * 60 * 60 });
}

function ejecutarColeccion(baseUrl) {
  const newman = require('newman');
  return new Promise((resolve, reject) => {
    newman.run({
      collection: coleccion,
      envVar: [
        { key: 'baseUrl', value: baseUrl },
        { key: 'tokenExpirado', value: tokenVencido() },
      ],
      reporters: 'cli',
      color: 'off',
      timeoutRequest: 10000,
    }, (error, resultado) => (error ? reject(error) : resolve(resultado)));
  });
}

function crearResumen(resultado) {
  const { run } = resultado;
  return {
    coleccion: resultado.collection.name,
    generador: `Newman ${require('newman/package.json').version}`,
    inicio: new Date(run.timings.started).toISOString(),
    fin: new Date(run.timings.completed).toISOString(),
    peticiones: run.stats.requests.total,
    peticionesFallidas: run.stats.requests.failed,
    aserciones: run.stats.assertions.total,
    asercionesFallidas: run.stats.assertions.failed,
    fallos: run.failures.length,
    ejecuciones: run.executions.map((ejecucion) => {
      // Solo el esquema de la cabecera (Bearer, Token...), nunca el token.
      const autorizacion = ejecucion.request.headers.get('Authorization');
      return {
        nombre: ejecucion.item.name,
        metodo: ejecucion.request.method,
        ruta: ejecucion.request.url.getPathWithQuery(),
        autorizacion: autorizacion ? autorizacion.split(' ')[0] : null,
        estadoHTTP: ejecucion.response?.code ?? null,
        requestId: ejecucion.response?.headers.get('x-request-id') ?? null,
        duracionMs: ejecucion.response?.responseTime ?? null,
        respuesta: ejecucion.response?.headers.get('Content-Type')?.includes('application/json')
          ? ejecucion.response.json()
          : null,
        comprobaciones: (ejecucion.assertions || []).map((prueba) => ({
          nombre: prueba.assertion,
          resultado: prueba.skipped ? 'omitida' : prueba.error ? 'falló' : 'pasó',
        })),
      };
    }),
  };
}

function iniciarServidor() {
  return new Promise((resolve, reject) => {
    const servidor = app.listen(0, '127.0.0.1', (error) => (error ? reject(error) : resolve(servidor)));
  });
}

// Cierra los archivos de log antes de borrar la carpeta temporal.
async function cerrarLogs() {
  await new Promise((resolve) => {
    logger.on('finish', resolve);
    logger.end();
  });
  if (carpetaTemporal) fs.rmSync(process.env.LOG_DIR, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}

async function principal() {
  const indice = process.argv.indexOf('--resumen');
  const destino = indice >= 0 ? process.argv[indice + 1] : null;
  if (indice >= 0 && !destino) throw new Error('Indica un archivo después de --resumen.');

  const servidor = await iniciarServidor(); // puerto 0: el sistema asigna uno libre
  try {
    const resultado = await ejecutarColeccion(`http://127.0.0.1:${servidor.address().port}`);
    if (destino) fs.writeFileSync(destino, `${JSON.stringify(crearResumen(resultado), null, 2)}\n`);
    const { total, failed } = resultado.run.stats.assertions;
    console.log(`Aserciones aprobadas: ${total - failed} de ${total}`);
    if (resultado.run.failures.length) process.exitCode = 1;
  } finally {
    await new Promise((resolve) => servidor.close(resolve));
    await cerrarLogs();
  }
}

principal().catch((error) => {
  console.error(`No se pudieron ejecutar las pruebas: ${error.message}`);
  process.exitCode = 1;
});
