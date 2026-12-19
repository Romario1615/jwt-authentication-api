// Lectura y análisis de logs. Se ejecuta con: node utils/logReader.js
const fs = require('fs');
const path = require('path');

const LOG_DIR = process.env.LOG_DIR || path.join(__dirname, '..', 'logs');

// Archivo diario sin comprimir: "<prefijo>-AAAA-MM-DD.log" y, si rotó por tamaño (5 MB),
// "<prefijo>-AAAA-MM-DD.log.1", ".log.2"... Los ".gz" ya rotados no se leen.
function patronDiario(prefijo) {
  return new RegExp(`^${prefijo}-\\d{4}-\\d{2}-\\d{2}\\.log(\\.\\d+)?$`);
}
const ARCHIVO_APLICACION = patronDiario('application');

// Una entrada empieza con "fecha hora [NIVEL]"; las líneas de una traza no cumplen el patrón.
const PATRON_ENTRADA = /^(\S+ \S+) \[(\w+)\] ?(.*)$/;

// Devuelve el archivo que cumple el patrón con la modificación más reciente (el que se está escribiendo), o null.
function archivoMasReciente(dir = LOG_DIR, patron = ARCHIVO_APLICACION) {
  if (!fs.existsSync(dir)) return null;
  const candidatos = fs.readdirSync(dir)
    .filter((nombre) => patron.test(nombre))
    .map((nombre) => ({ nombre, modificado: fs.statSync(path.join(dir, nombre)).mtimeMs }))
    .sort((a, b) => b.modificado - a.modificado);
  return candidatos.length ? candidatos[0].nombre : null;
}

// Nivel de una línea ("INFO", "ERROR"...) o null si no es el inicio de una entrada.
function nivelDeLinea(linea) {
  const coincidencia = PATRON_ENTRADA.exec(linea);
  return coincidencia ? coincidencia[2] : null;
}

// Cuenta las entradas por nivel: { INFO: n, ERROR: n, ... } (solo niveles presentes).
function contarPorNivel(texto) {
  const conteo = {};
  for (const linea of texto.split('\n')) {
    const nivel = nivelDeLinea(linea.trimEnd());
    if (nivel) conteo[nivel] = (conteo[nivel] || 0) + 1;
  }
  return conteo;
}

// Convierte el texto en entradas { fecha, nivel, mensaje, meta }; las trazas se guardan en "detalle".
function leerEntradas(texto) {
  const entradas = [];
  for (const linea of texto.split('\n').map((l) => l.trimEnd())) {
    const coincidencia = PATRON_ENTRADA.exec(linea);
    if (coincidencia) {
      const [, fecha, nivel, resto] = coincidencia;
      entradas.push({ fecha, nivel, ...separarMeta(resto) });
    } else if (linea && entradas.length) {
      const anterior = entradas[entradas.length - 1];
      anterior.detalle = anterior.detalle ? `${anterior.detalle}\n${linea}` : linea;
    }
  }
  return entradas;
}

// Separa "mensaje {json}" en mensaje y metadatos.
function separarMeta(resto) {
  const inicio = resto.indexOf(' {');
  if (inicio >= 0 && resto.endsWith('}')) {
    try {
      return { mensaje: resto.slice(0, inicio), meta: JSON.parse(resto.slice(inicio + 1)) };
    } catch {
      // El mensaje contiene llaves pero no termina en JSON válido.
    }
  }
  return { mensaje: resto, meta: null };
}

// Resumen del archivo de aplicación más reciente: { archivo, niveles } o null si no hay archivos.
function leerResumen(dir = LOG_DIR) {
  const archivo = archivoMasReciente(dir);
  if (!archivo) return null;
  const texto = fs.readFileSync(path.join(dir, archivo), 'utf8');
  return { archivo, niveles: contarPorNivel(texto), entradas: leerEntradas(texto) };
}

module.exports = { LOG_DIR, ARCHIVO_APLICACION, patronDiario, archivoMasReciente, nivelDeLinea, contarPorNivel, leerEntradas, leerResumen };

// Uso directo desde la terminal.
if (require.main === module) {
  const resumen = leerResumen(LOG_DIR);
  if (!resumen) {
    console.log(`No hay archivos application-*.log en ${LOG_DIR}`);
    process.exitCode = 1;
  } else {
    const total = Object.values(resumen.niveles).reduce((suma, n) => suma + n, 0);
    console.log(`Archivo analizado: ${path.join(LOG_DIR, resumen.archivo)}`);
    console.log(`Entradas totales: ${total}\n`);

    console.table(Object.entries(resumen.niveles).map(([nivel, entradas]) => ({
      Nivel: nivel,
      Entradas: entradas,
      Porcentaje: `${((entradas / total) * 100).toFixed(1)} %`,
    })));

    const incidencias = resumen.entradas.filter((e) => e.nivel === 'ERROR' || e.nivel === 'WARN').slice(-5);
    console.log('\nÚltimas entradas ERROR/WARN:');
    if (!incidencias.length) console.log('  (ninguna)');
    for (const e of incidencias) {
      const meta = e.meta ? ` ${JSON.stringify(e.meta)}` : '';
      console.log(`  ${e.fecha} [${e.nivel}] ${e.mensaje}${meta}`);
    }
  }
}
