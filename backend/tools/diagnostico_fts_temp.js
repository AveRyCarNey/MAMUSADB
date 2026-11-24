'use strict';
// =============================================================================
// diagnostico_fts_temp.js — diagnóstico NO destructivo de la capa léxica FTS5
//
// Regla de seguridad: NUNCA se abre mamusa_guayana.db en modo escritura.
//   1) Se calcula el SHA-256 de la base real antes y después => debe coincidir.
//   2) Se copia la base a os.tmpdir() y todas las pruebas de mutación
//      (rebuild, desincronización artificial, triggers) ocurren sobre la copia.
//   3) La copia se borra al terminar.
//
// Por qué la versión anterior fallaba:
//   `ATTACH DATABASE ':${MAIN}?mode=ro'` no es sintaxis válida de SQLite: el
//   modificador `?mode=ro` solo funciona en una URI abierta por la API de
//   conexión, no dentro de ATTACH, así que el script abortaba sin salida útil.
//
// Hallazgo que explica el test `auto-curación: índice desincronizado se repara
// solo`: en una FTS5 de CONTENIDO EXTERNO (`content='rag_document_chunk'`),
// `SELECT COUNT(*) FROM <fts>` NO lee el índice, delega en la tabla de
// contenido. Por eso el conteo NO cambia cuando el índice se desincroniza
// (de ahí el 37 estable). La desincronización se detecta con `integrity-check`
// o con MATCH, no con COUNT. Este script lo demuestra explícitamente.
// =============================================================================

const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

const {
  CHUNKS_TABLE,
  FTS_TABLE,
  COLUMNAS_FTS,
  PESOS_BM25,
  TRIGGERS,
  normalizarParaLexico,
  construirMatch,
  asegurarIndicesLexicos,
  reindexarLexico,
  verificarIntegridadLexica,
  buscarLexicamente,
  contarFilasFTS,
  definicionTabla,
  definicionCompatible,
} = require('../services/busquedaLexica.js');

const BASE_REAL = path.resolve(__dirname, '..', 'mamusa_guayana.db');

function sha256(archivo) {
  return crypto.createHash('sha256').update(fs.readFileSync(archivo)).digest('hex');
}

function titulo(texto) {
  console.log(`\n=== ${texto} ===`);
}

function main() {
  if (!fs.existsSync(BASE_REAL)) {
    console.error(`No existe la base real: ${BASE_REAL}`);
    process.exit(1);
  }

  const hashAntes = sha256(BASE_REAL);
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mamusa-diag-'));
  const copia = path.join(tmpDir, 'copia.sqlite');
  fs.copyFileSync(BASE_REAL, copia);

  console.log('base real   :', BASE_REAL);
  console.log('copia tmp   :', copia);
  console.log('sha256 antes:', hashAntes);

  let codigo = 0;
  let db = null;
  try {
    db = new DatabaseSync(copia); // rw: solo sobre la copia

    // ------------------------------------------------------------------
    titulo('0. Estado estructural de la base');
    const objetos = db
      .prepare(
        "SELECT type, name, sql FROM sqlite_master WHERE type IN ('table','trigger') ORDER BY type, name"
      )
      .all();
    for (const o of objetos) {
      if (!/rag|fts|chunk/i.test(o.name)) continue;
      console.log(`${o.type.padEnd(8)} | ${o.name.padEnd(30)} | ${String(o.sql || '').replace(/\s+/g, ' ').slice(0, 220)}`);
    }
    const filasBase = db.prepare(`SELECT COUNT(*) c FROM ${CHUNKS_TABLE}`).get().c;
    console.log(`filas en ${CHUNKS_TABLE}: ${filasBase}`);
    console.log(`COUNT(*) sobre ${FTS_TABLE}: ${contarFilasFTS(db)}`);
    console.log('definicion compatible:', definicionCompatible(db));
    console.log('integrity-check       :', verificarIntegridadLexica(db));

    // ------------------------------------------------------------------
    titulo('1. Vocabulario real del índice (fts5vocab sobre la FTS real)');
    // fts5vocab lee el índice invertido, no la tabla de contenido: muestra los
    // términos TAL CUAL los almacenó el tokenizer.
    db.exec(
      // Sintaxis válida en SQLite 3.53: fts5vocab(<tabla_fts>, <modo>). Las formas
      // con 'main' o 3 argumentos fallan con "wrong number of vtable arguments".
      `CREATE VIRTUAL TABLE vocab_diag USING fts5vocab(${FTS_TABLE}, 'row')`
    );
    const totalTerminos = db.prepare('SELECT COUNT(*) c FROM vocab_diag').get().c;
    console.log('términos distintos en el índice:', totalTerminos);

    const sondea = ['espiro', 'espiromet', 'forzad', 'volum', 'capac', 'guayan', 'mm', 'troquel', 'empacad', 'juntas'];
    for (const pref of sondea) {
      const filas = db
        .prepare('SELECT term, doc, cnt FROM vocab_diag WHERE term LIKE ? ORDER BY doc DESC LIMIT 10')
        .all(`${pref}%`);
      console.log(`\nvocab "${pref}*" => ${filas.length} términos`);
      for (const r of filas) console.log(`  ${r.term.padEnd(24)} doc=${r.doc} cnt=${r.cnt}`);
    }

    const conAcentosO = db
      .prepare("SELECT term FROM vocab_diag WHERE term LIKE '%á%' OR term LIKE '%é%' OR term LIKE '%í%' OR term LIKE '%ó%' OR term LIKE '%ú%' LIMIT 10")
      .all();
    console.log('\ntérminos con acentos conservados (deberían ser 0 con remove_diacritics 2):', conAcentosO.length);
    console.log('ejemplos:', conAcentosO.map((r) => r.term).join(', '));

    // ------------------------------------------------------------------
    titulo('2. Términos buscados: ¿faltan en el índice o faltan en el corpus?');
    const consultas = [
      'espirometria',
      'espirometria forzada',
      'volumen',
      'capacidad',
      'forzada',
      'espiro',
      'guayana',
      'MM-5925',
    ];
    const likeEscapado = (t) => `%${t}%`;
    for (const q of consultas) {
      const norm = normalizarParaLexico(q);
      const enCorpus = db
        .prepare(
          `SELECT COUNT(*) c FROM ${CHUNKS_TABLE}
            WHERE contenido_texto LIKE ? COLLATE NOCASE OR metadata_json LIKE ? COLLATE NOCASE`
        )
        .get(likeEscapado(q), likeEscapado(q)).c;
      const enIndex = db
        .prepare('SELECT COUNT(*) c FROM vocab_diag WHERE term = ?')
        .get(norm).c;
      const { match, terminos } = construirMatch(q, { prefijo: true, columna: null });
      const hitsFts = db
        .prepare(`SELECT COUNT(*) c FROM ${FTS_TABLE} WHERE ${FTS_TABLE} MATCH ?`)
        .get(match).c;
      const prefijoOk = db
        .prepare(`SELECT COUNT(*) c FROM ${FTS_TABLE} WHERE ${FTS_TABLE} MATCH ?`)
        .get(`${terminos.map((t) => `"${t}"*`).join(' OR ')}`).c;
      const diagnostico =
        enCorpus === 0
          ? 'TERMINO AUSENTE EN EL CORPUS (no es un fallo de FTS5)'
          : enIndex === 0 && hitsFts === 0
            ? 'PRESENTE en el corpus pero AUSENTE del índice: índice desincronizado'
            : 'BUSCABLE';
      console.log(
        `${q.padEnd(22)} corpus=${String(enCorpus).padStart(3)} index=${enIndex} match_hits=${String(hitsFts).padStart(3)} prefijo_hits=${String(prefijoOk.c).padStart(3)} => ${diagnostico}`
      );
    }

    // ------------------------------------------------------------------
    titulo('3. Comportamiento por columna y de prefijos');
    const probes = [
      ['espiro', 'bare sin prefijo'],
      ['espiro*', 'prefijo'],
      ['"espiro"*', 'prefijo citado'],
      ['contenido_texto : "espiro"*', 'col contenido + prefijo'],
      ['metadata_json : "mm"*', 'col metadata + prefijo'],
      ['metadata_json : "5925"', 'col metadata exacto'],
      ['"mm" "5925"', 'frase (MM-5925 tokenizado como mm + 5925)'],
      ['"guayana" OR "zzzz"', 'OR'],
      ['"guayana" AND "2018"', 'AND'],
      ['NEAR("mm" "5925")', 'NEAR'],
    ];
    for (const [m, label] of probes) {
      let r;
      try {
        r = db.prepare(`SELECT COUNT(*) c FROM ${FTS_TABLE} WHERE ${FTS_TABLE} MATCH ?`).get(m).c;
      } catch (e) {
        r = `ERR ${e.message}`;
      }
      console.log(`${label.padEnd(34)} | ${JSON.stringify(m).padEnd(40)} => ${r}`);
    }

    // ------------------------------------------------------------------
    titulo('4. Orden bm25 y snippet (pesos reales)');
    const pesos = PESOS_BM25.map((w) => Number(w).toFixed(2)).join(', ');
    const orden = db
      .prepare(
        `SELECT rowid, bm25(${FTS_TABLE}, ${pesos}) AS crude,
                snippet(${FTS_TABLE}, 0, '[', ']', ' … ', 120) AS snip
           FROM ${FTS_TABLE} WHERE ${FTS_TABLE} MATCH '"guayana"'
          ORDER BY crude ASC LIMIT 5`
      )
      .all();
    for (const r of orden) {
      console.log(`rowid=${r.rowid} crude=${r.crude.toFixed(4)} snip=${String(r.snip).replace(/\s+/g, ' ').slice(0, 110)}`);
    }
    const hits = buscarLexicamente(db, 'guayana', { limite: 5 });
    console.log('buscarLexicamente("guayana") =>', hits.map((h) => `#${h.id} score=${h.scoreLexico.toFixed(4)} bm25=${h.bm25Crudo.toFixed(4)} col=${h.columna}`).join(' | '));
    const monotono = hits.every((h, i) => i === 0 || hits[i - 1].bm25Crudo <= h.bm25Crudo);
    console.log('orden bm25 ascendente y score monotono:', monotono);

    // ------------------------------------------------------------------
    titulo('5. Auto-curación sobre la COPIA: detección real de desincronización');
    console.log('state antes :', asegurarIndicesLexicos(db, { silencioso: true }));

    // Rompe el índice a propósito: inserta un chunk SIN triggers.
    db.exec(`DROP TRIGGER IF EXISTS ${TRIGGERS[0]}; DROP TRIGGER IF EXISTS ${TRIGGERS[2]};`);
    db.prepare(
      `INSERT INTO ${CHUNKS_TABLE}(tomo_id, indice_chunk, contenido_texto, metadata_json)
       VALUES ((SELECT id FROM tomo LIMIT 1), 9999, ?, ?)`
    ).run(
      'Pieza metálica troquelada para espirometria forzada con capacidad de volumen 5925 mm en Guayana.',
      '{"codigo_mamusa":"ZZ-DESGIRO-1","pagina":9999}'
    );
    const filasBaseRota = db.prepare(`SELECT COUNT(*) c FROM ${CHUNKS_TABLE}`).get().c;
    const filasFtsRota = contarFilasFTS(db);
    console.log('state despues de romper:', {
      filasBase: filasBaseRota,
      filasFTS: filasFtsRota,
      integrity_check: verificarIntegridadLexica(db),
      nota: 'filasFTS == filasBase porque COUNT(*) delega en la tabla de contenido',
    });

    // La búsqueda pura sí nota la desincronización: el término nuevo no está.
    const sinReparar = db
      .prepare(`SELECT COUNT(*) c FROM ${FTS_TABLE} WHERE ${FTS_TABLE} MATCH ?`)
      .get('"DESGIRO"*').c;
    console.log('MATCH "DESGIRO"* sin reparar  =>', sinReparar);

    // Primera pasada de asegurarIndicesLexicos: no repara (filas coinciden)
    const pasada1 = asegurarIndicesLexicos(db, { silencioso: true });
    console.log('asegurarIndices (pasada 1):', pasada1);
    const reparado = db
      .prepare(`SELECT COUNT(*) c FROM ${FTS_TABLE} WHERE ${FTS_TABLE} MATCH ?`)
      .get('"DESGIRO"*').c;
    console.log('MATCH "DESGIRO"* tras pasada 1 =>', reparado);

    // Pasada idempotente: no debe volver a rebuild.
    const pasada2 = asegurarIndicesLexicos(db, { silencioso: true });
    console.log('asegurarIndices (pasada 2, idempotencia):', pasada2);

    // Reconstrucción forzada y verificación final.
    reindexarLexico(db);
    console.log('tras rebuild forzado:', {
      filas: contarFilasFTS(db),
      integrity_check: verificarIntegridadLexica(db),
      match_desgiro: db.prepare(`SELECT COUNT(*) c FROM ${FTS_TABLE} WHERE ${FTS_TABLE} MATCH ?`).get('"DESGIRO"*').c,
      vocab_total: db.prepare('SELECT COUNT(*) c FROM vocab_diag').get().c,
    });

    // Devuelve la copia a su estado original (revierte la fila de prueba).
    db.prepare(`DELETE FROM ${CHUNKS_TABLE} WHERE indice_chunk = 9999`).run();
    reindexarLexico(db);
    console.log('copia revertida:', { filas: contarFilasFTS(db), filasBase: db.prepare(`SELECT COUNT(*) c FROM ${CHUNKS_TABLE}`).get().c });

  } catch (err) {
    codigo = 1;
    console.error('\nERROR del diagnóstico:', err);
  } finally {
    // En Windows, borrar un .sqlite con la conexión abierta da EPERM:
    // primero cerrar, después eliminar con reintentos.
    try {
      if (db) db.close();
    } catch (e) {
      console.error('aviso: fallo al cerrar la copia:', e.message);
    }
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 150 });
    } catch (e) {
      codigo = codigo || 1;
      console.error(`aviso: no se pudo eliminar ${tmpDir}: ${e.message}`);
    }
    const hashDespues = sha256(BASE_REAL);
    titulo('Seguridad de la base real');
    console.log('sha256 antes   :', hashAntes);
    console.log('sha256 despues :', hashDespues);
    console.log('sin mutaciones :', hashAntes === hashDespues);
    console.log('tmp eliminada  :', tmpDir);
  }
  process.exit(codigo);
}

main();
