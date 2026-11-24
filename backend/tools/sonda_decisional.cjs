'use strict';
// =============================================================================
// sonda_decisional.cjs — sonda definitiva sobre la base REAL (solo lectura)
//
// Contexto: la sonda anterior usó `better-sqlite3`, cuya copia nativa de SQLite
// está rota en este entorno (fallo "no such module: fts5", `prepare()` devuelve
// undefined, `exec()` no crea tablas). Todas sus conclusiones son FALSAS.
// Esta sonda usa `node:sqlite`, que es la misma pila que usa
// services/busquedaLexica.js en producción.
//
// Usa una COPIA temporal de la base real, nunca el fichero original, para poder
// crear tablas de diagnóstico (fts5vocab) sin tocar producción.
//
// Correcciones de sintaxis respecto a la sonda anterior:
//   * FTS5: los términos van SIEMPRE entre comillas dobles SQL, no simples:
//       ok    : MATCH '"espirometria"*'
//       ok    : MATCH 'contenido_texto : "espirometria"*'
//       mal   : MATCH 'espirometria'      (identificador, no término)
//       mal   : MATCH 'contenido_texto:"espirometria"'  (espacio tras ':')
//   * FTS5 no tiene `term LIKE`: para inspeccionar el vocabulario se usa la
//     tabla espejo `fts5vocab`.
// =============================================================================

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { DatabaseSync } = require('node:sqlite');

const BASE = path.join(__dirname, '..', 'mamusa_guayana.db');

function linea(c = '=', n = 78) {
  return c.repeat(n);
}
function titulo(texto) {
  console.log(`\n${linea('-')}\n${texto}\n${linea('-')}`);
}

// -----------------------------------------------------------------------------
// 0. Copia temporal de la base real
// -----------------------------------------------------------------------------
const tmp = path.join(os.tmpdir(), `sonda_decisional_${process.pid}.db`);
fs.copyFileSync(BASE, tmp);
for (const ext of ['-wal', '-shm']) {
  const origen = BASE + ext;
  if (fs.existsSync(origen)) fs.copyFileSync(origen, tmp + ext);
}
console.log(`base real    : ${BASE}`);
console.log(`copia sonda  : ${tmp}`);

const db = new DatabaseSync(tmp, { readOnly: false });
console.log(`sqlite       : ${db.prepare('SELECT sqlite_version() AS v').get().v}`);

try {
  // ---------------------------------------------------------------------------
  // 1. Forma real de las tablas
  // ---------------------------------------------------------------------------
  titulo('1. esquema real');
  const ddl = db
    .prepare(
      "SELECT type, name, sql FROM sqlite_master WHERE name LIKE 'rag%' ORDER BY type, name"
    )
    .all();
  for (const d of ddl) console.log(`${d.type}  ${d.name}\n  ${String(d.sql ?? '').replace(/\s+/g, ' ')}`);

  const conteo = db.prepare('SELECT COUNT(*) AS c FROM rag_document_chunk').get().c;
  const enFTS = db.prepare('SELECT COUNT(*) AS c FROM rag_document_chunk_fts').get().c;
  const docsize = db.prepare('SELECT COUNT(*) AS c FROM rag_document_chunk_fts_docsize').get().c;
  const terminosFTS = db.prepare('SELECT COUNT(*) AS n FROM rag_document_chunk_fts_idx').get().n;
  console.log(
    `chunks=${conteo}  fts(le contenido)=${enFTS}  docsize(realmente indexadas)=${docsize}  filas_en_idx=${terminosFTS}`
  );

  // ---------------------------------------------------------------------------
  // 2. Vocabulario real con fts5vocab (el método fiable; `LIKE` sobre fts5 no existe)
  // ---------------------------------------------------------------------------
  titulo('2. vocabulario real (fts5vocab, columnas indexadas)');
  db.exec(`DROP TABLE IF EXISTS vocab_fila`);
  db.exec(`CREATE VIRTUAL TABLE vocab_fila USING fts5vocab('rag_document_chunk_fts', 'row')`);
  db.exec(`DROP TABLE IF EXISTS vocab_col`);
  db.exec(
    `CREATE VIRTUAL TABLE vocab_col USING fts5vocab('rag_document_chunk_fts', 'col', 'contenido_texto')`
  );
  db.exec(`DROP TABLE IF EXISTS vocab_meta`);
  db.exec(
    `CREATE VIRTUAL TABLE vocab_meta USING fts5vocab('rag_document_chunk_fts', 'col', 'metadata_json')`
  );

  const vocabTotal = db.prepare('SELECT COUNT(*) AS c FROM vocab_fila').get().c;
  console.log(`vocabulario total=${vocabTotal}`);

  const prefijos = [
    'espiro',
    'espirom',
    'espiromet',
    'espirometr',
    'espirometa',
    'volum',
    'volu',
    'capac',
    'forza',
    'fuerza',
    'capacidad',
    'prueba',
    'guay',
    '592',
    'orca',
    'carbon',
    'claus',
    'ano',
    'anio',
    'pulga',
    'medic',
    'traba',
    'cursa',
    'pacient',
  ];
  for (const p of prefijos) {
    const filas = db
      .prepare(
        'SELECT term, count FROM vocab_fila WHERE term >= ? AND term < ? ORDER BY count DESC LIMIT 12'
      )
      .all(p, p + '\uffff');
    console.log(`  prefijo "${p}" -> ${filas.length ? filas.map((f) => `${f.term}(${f.count})`).join(', ') : 'NINGUN termino'}`);
  }

  titulo('2b. vocabulario por columna: terminos que SOLO viven en metadata_json');
  const soloMeta = db
    .prepare(
      `SELECT v.term, v.count, mc.count AS en_contenido
         FROM vocab_fila v
         JOIN vocab_meta mc ON mc.term = v.term
         LEFT JOIN vocab_col cc ON cc.term = v.term
        WHERE cc.term IS NULL
        ORDER BY v.count DESC LIMIT 25`
    )
    .all();
  console.log(soloMeta.length ? soloMeta.map((r) => `${r.term}(${r.count})`).join(', ') : 'ninguno');
  const soloContenido = db
    .prepare(
      `SELECT v.term, v.count
         FROM vocab_fila v
         JOIN vocab_col cc ON cc.term = v.term
         LEFT JOIN vocab_meta mm ON mm.term = v.term
        WHERE mm.term IS NULL AND v.term LIKE 'espiro%' ORDER BY v.count DESC LIMIT 25`
    )
    .all();
  console.log(`  espiro* solo en contenido_texto: ${soloContenido.map((r) => `${r.term}(${r.count})`).join(', ') || 'ninguno'}`);

  // ---------------------------------------------------------------------------
  // 3. Textos reales que contienen las cadenas buscadas (sin FTS)
  // ---------------------------------------------------------------------------
  titulo('3. donde está literalmente cada cadena (LIKE sobre la tabla real)');
  const literales = [
    'espirom',
    'Espirom',
    'espiro',
    'volumen',
    'Volumen',
    'total espirom',
    'capacidad',
    'forzada',
    'MM-5925',
    'carbon_orca',
    '10_080',
    'año',
    'cláusula',
  ];
  for (const s of literales) {
    const filas = db
      .prepare(
        `SELECT id,
                instr(contenido_texto, ?) AS pos_contenido,
                instr(metadata_json, ?)   AS pos_metadata
           FROM rag_document_chunk
          WHERE contenido_texto LIKE '%' || ? || '%' OR metadata_json LIKE '%' || ? || '%'
          ORDER BY id LIMIT 6`
      )
      .all(s, s, s, s);
    console.log(
      `  "${s}" -> ${filas.length} filas: ${filas.map((f) => `#${f.id}(cont=${f.pos_contenido},meta=${f.pos_metadata})`).join(' ')}`
    );
  }

  // ---------------------------------------------------------------------------
  // 4. Sondas MATCH: sintaxis correcta, medida por nº de filas y por columna
  // ---------------------------------------------------------------------------
  titulo('4. sondas MATCH (sintaxis FTS5 correcta)');
  const sondas = [
    '"espirometria"',
    '"espirometria"*',
    '"espirometrica"',
    '"espirometrica"*',
    '"espiro"*',
    '"espirom"*',
    '"espirometr"*',
    '"espirometric"*',
    'contenido_texto : "espirometria"*',
    'contenido_texto : "espirometrica"*',
    'contenido_texto : "espiro"*',
    'metadata_json : "espiro"*',
    '"volumen"*',
    'contenido_texto : "volumen"*',
    '"volumen" AND "espirometrica"*',
    '"capacidad" AND "forzada"',
    '"total"',
    '"total" AND "espiro"*',
    '"guayana"',
    'contenido_texto : "guayana"',
    '"5925"',
    '"592"*',
    '"mm" AND "5925"',
    '"mm 5925"*',
    '"carbon" AND "orca"',
    '"10" AND "080"',
    '"ano"',
    '"clausulas"',
    '"clausula"*',
  ];
  for (const s of sondas) {
    let n = -1;
    let err = '';
    try {
      n = db
        .prepare(
          `SELECT COUNT(*) AS c FROM rag_document_chunk_fts WHERE rag_document_chunk_fts MATCH ?`
        )
        .get(s).c;
    } catch (e) {
      err = ` ERROR: ${e.message}`;
    }
    console.log(`  MATCH '${s}' -> ${n}${err}`);
  }

  titulo('4b. sondas con sintaxis INCORRECTA (para documentar el fallo visto)');
  const malas = [
    'espirometria',
    'espirometria*',
    'contenido_texto:"espirometria"*',
    'contenido_texto : espiro*',
    '"carbon_orca"',
    '"10_080"',
    '"MM-5925"',
    'term LIKE "espiro%"',
    'rag_document_chunk_fts LIKE "%espiro%"',
  ];
  for (const s of malas) {
    let n = 'EXCEPCION';
    try {
      n = db
        .prepare(
          `SELECT COUNT(*) AS c FROM rag_document_chunk_fts WHERE rag_document_chunk_fts MATCH ?`
        )
        .get(s).c;
    } catch (e) {
      n = `ERROR: ${e.message}`;
    }
    console.log(`  MATCH '${s}' -> ${n}`);
  }

  // ---------------------------------------------------------------------------
  // 5. Qué produce realmente construirMatch() del servicio
  // ---------------------------------------------------------------------------
  titulo('5. construirMatch() del servicio -> cadenas MATCH reales');
  const lex = require('../services/busquedaLexica.js');
  const consultas = [
    'espirometria',
    'espirometría',
    'volumen total espirometrico',
    'volumen total espirométrico',
    'espiro',
    'capacidad vital forzada',
    'MM-5925',
    'carbon_orca',
    '10_080',
    'año',
    'cláusulas',
    'guayana',
    '5925',
  ];
  for (const c of consultas) {
    for (const columna of [null, 'contenido_texto', 'metadata_json']) {
      const { match } = lex.construirMatch(c, { prefijo: true, columna });
      let n = 'n/a';
      let err = '';
      try {
        n = db
          .prepare(
            `SELECT COUNT(*) AS c FROM rag_document_chunk_fts WHERE rag_document_chunk_fts MATCH ?`
          )
          .get(match).c;
      } catch (e) {
        err = ` ERROR: ${e.message}`;
      }
      console.log(`  "${c}" [${columna ?? 'fila_completa'}] match=${JSON.stringify(match)} -> ${n}${err}`);
    }
    const hits = lex.buscarLexicamente(db, c, { limite: 5 });
    console.log(
      `      buscarLexicamente("${c}") -> ${hits.length} hits: ${hits.map((h) => `#${h.id} bm25=${h.bm25Crudo.toFixed(2)} score=${h.scoreLexico.toFixed(3)}`).join(', ')}`
    );
  }

  // ---------------------------------------------------------------------------
  // 6. Auto-curación sobre la copia: señales y reconstrucción
  // ---------------------------------------------------------------------------
  titulo('6. asegurarIndicesLexicos sobre la copia (estado real del índice)');
  console.log(JSON.stringify(lex.asegurarIndicesLexicos(db, { silencioso: false })));
  console.log(
    `despues: filasBase=${db.prepare('SELECT COUNT(*) AS c FROM rag_document_chunk').get().c} ` +
      `docsize=${db.prepare('SELECT COUNT(*) AS c FROM rag_document_chunk_fts_docsize').get().c} ` +
      `docsize=${db.prepare('SELECT COUNT(*) AS n FROM rag_document_chunk_fts_docsize').get().n}`
  );

  titulo('6b. prueba de desincronización: borrar triggers, insertar directo, volver a detectar');
  db.exec('DROP TRIGGER IF EXISTS rag_chunk_lex_ai');
  const baseChunk = db
    .prepare(
      `SELECT tomo_id, pedido_id, documento_pedido_id
         FROM rag_document_chunk ORDER BY id LIMIT 1`
    )
    .get();
  db.exec(
    `INSERT INTO rag_document_chunk (tomo_id, pedido_id, documento_pedido_id, indice_chunk, contenido_texto, metadata_json)
     VALUES (${baseChunk.tomo_id}, ${baseChunk.pedido_id ?? 'NULL'}, ${baseChunk.documento_pedido_id ?? 'NULL'}, 9999,
             'texto de prueba espirometria voladura inexistente', '{"prueba":"sonda"}')`
  );
  console.log(
    `insertada fila directa -> COUNT(fts)=${lex.contarFilasFTS(db)} docsize=${lex.filasIndexadasReales(db)} integrity=${lex.verificarIntegridadLexica(db)}`
  );
  console.log(`  MATCH '"sonda"' antes de rebuild -> ${db.prepare(`SELECT COUNT(*) AS c FROM rag_document_chunk_fts WHERE rag_document_chunk_fts MATCH '"sonda"'`).get().c}`);
  db.exec('CREATE TABLE IF NOT EXISTS x_placeholder(v INTEGER)');
  db.exec('DROP TABLE x_placeholder');
  lex.crearTriggers(db);
  console.log(`  asegurarIndicesLexicos -> ${JSON.stringify(lex.asegurarIndicesLexicos(db, { silencioso: false }))}`);
  console.log(`  MATCH '"sonda"' despues de rebuild -> ${db.prepare(`SELECT COUNT(*) AS c FROM rag_document_chunk_fts WHERE rag_document_chunk_fts MATCH '"sonda"'`).get().c}`);
  const idPrueba = db.prepare('SELECT MAX(id) AS m FROM rag_document_chunk').get().m;
  db.exec(`DELETE FROM rag_document_chunk WHERE id = ${idPrueba}`);
  console.log(`  tras borrar fila de prueba -> ${JSON.stringify(lex.asegurarIndicesLexicos(db, { silencioso: false }))}`);
} finally {
  db.close();
  for (const ext of ['', '-wal', '-shm']) {
    try {
      fs.rmSync(tmp + ext, { force: true });
    } catch {}
  }
}
