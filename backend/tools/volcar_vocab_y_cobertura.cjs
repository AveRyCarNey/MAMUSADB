'use strict';
/*
  Volcar (dump) del vocabulario FTS y de los trozos base, y comparación real.

  Objetivo: determinar si el índice FTS5 cubre el mismo texto que la tabla base.
  - tokenizador aproximado a unicode61 remove_diacritics 2 (separadores no alfanuméricos)
  - compara tokens derivados del texto base contra el vocabulario real del índice
  - mide cobertura por trozo
  - repite la medición sobre una COPIA reconstruida ('rebuild') para comparar

  No modifica la base real: trabaja sobre una copia en %TEMP%.
*/

const { DatabaseSync } = require('node:sqlite');
const fs = require('fs');
const os = require('os');
const path = require('path');

const DB_REAL = path.resolve(__dirname, '..', 'mamusa_guayana.db');
const dirSalida = __dirname;

// --------------------------------------------------------------------------
// tokenizador aproximado unicode61
// --------------------------------------------------------------------------
const DIACRITICOS = new Map(
  Object.entries({
    à: 'a', á: 'a', â: 'a', ã: 'a', ä: 'a', å: 'a',
    è: 'e', é: 'e', ê: 'e', ë: 'e',
    ì: 'i', í: 'i', î: 'i', ï: 'i',
    ò: 'o', ó: 'o', ô: 'o', õ: 'o', ö: 'o',
    ù: 'u', ú: 'u', û: 'u', ü: 'u',
    ñ: 'n', ç: 'c',
  })
);

function normalizarTermino(t) {
  let salida = '';
  for (const ch of t.toLowerCase()) salida += DIACRITICOS.get(ch) ?? ch;
  return salida;
}

// unicode61: letras y dígitos son parte de token; el resto es separador.
function tokenizar(texto) {
  if (!texto) return [];
  const tokens = [];
  let actual = '';
  for (const ch of texto) {
    const esParte = /[\p{L}\p{N}]/u.test(ch);
    if (esParte) actual += ch;
    else if (actual) {
      tokens.push(normalizarTermino(actual));
      actual = '';
    }
  }
  if (actual) tokens.push(normalizarTermino(actual));
  return tokens.filter(Boolean);
}

function abrirCopia(etiqueta) {
  const copia = path.join(os.tmpdir(), `copia_${etiqueta}_${process.pid}.db`);
  for (const sufijo of ['', '-wal', '-shm']) {
    const origen = `${DB_REAL}${sufijo}`;
    if (fs.existsSync(origen)) fs.copyFileSync(origen, `${copia}${sufijo}`);
  }
  return { db: new DatabaseSync(copia), copia };
}

// --------------------------------------------------------------------------
// medición de cobertura
// --------------------------------------------------------------------------
function vocabulario(db, termino = null) {
  // fts5vocab se declara como tabla virtual; no es utilizable como función.
  db.exec('DROP TABLE IF EXISTS _vocab_col');
  db.exec(
    `CREATE VIRTUAL TABLE _vocab_col USING fts5vocab('rag_document_chunk_fts','col')`
  );
  if (termino) {
    return db.prepare('SELECT term, col, doc, cnt FROM _vocab_col WHERE term = ?').all(termino);
  }
  return db.prepare('SELECT term, col, doc, cnt FROM _vocab_col').all();
}

function medirCobertura(db, etiqueta) {
  const vocab = new Map();
  for (const t of vocabulario(db)) {
    vocab.set(t.term, { cnt: t.cnt, doc: t.doc, col: t.col });
  }

  const chunks = db
    .prepare(
      `SELECT id, indice_chunk, length(contenido_texto) AS largo, contenido_texto, metadata_json
         FROM rag_document_chunk ORDER BY id`
    )
    .all();

  const filas = [];
  let totalTokens = 0;
  let totalTokensUnicos = 0;
  let totalFaltantes = 0;

  for (const c of chunks) {
    const tokens = tokenizar(`${c.contenido_texto} ${c.metadata_json ?? ''}`);
    const unicos = new Map();
    for (const t of tokens) unicos.set(t, (unicos.get(t) ?? 0) + 1);
    const faltantes = [...unicos.keys()].filter((t) => !vocab.has(t));
    totalTokens += tokens.length;
    totalTokensUnicos += unicos.size;
    totalFaltantes += faltantes.length;
    filas.push({
      id: c.id,
      indice: c.indice_chunk,
      largo: c.largo,
      tokens: tokens.length,
      unicos: unicos.size,
      faltantes: faltantes.length,
      cobertura: unicos.size ? (1 - faltantes.length / unicos.size) : 1,
      muestraFaltantes: faltantes.slice(0, 12),
    });
  }

  console.log(`\n=== ${etiqueta} ===`);
  console.log(
    `vocabulario(terms)=${vocab.size}  chunks=${filas.length}  ` +
      `tokens(texto base)=${totalTokens}  tokens_unicos=${totalTokensUnicos}  ` +
      `tokens_unicos_no_indexados=${totalFaltantes}`
  );
  console.log('  id  indice  largo  tokens  unicos  faltantes  cobertura  muestra_faltantes');
  for (const f of filas) {
    console.log(
      `  ${String(f.id).padStart(3)}  ${String(f.indice).padStart(6)}  ${String(f.largo).padStart(5)}  ` +
        `${String(f.tokens).padStart(6)}  ${String(f.unicos).padStart(6)}  ${String(f.faltantes).padStart(9)}  ` +
        `${(f.cobertura * 100).toFixed(1).padStart(7)}%  ${f.muestraFaltantes.join(', ')}`
    );
  }
  return { vocab, filas };
}

// --------------------------------------------------------------------------
// 1. copia sin tocar: estado actual del índice
// --------------------------------------------------------------------------
const primera = abrirCopia('vocab');
let db = primera.db;
try {
  console.log('==================================================================');
  console.log('COPIA 1: estado actual del índice (sin reconstruir)');
  console.log('==================================================================');
  console.log(`sqlite: ${db.prepare('SELECT sqlite_version() AS v').get().v}`);
  console.log(`chunks=${db.prepare('SELECT COUNT(*) AS c FROM rag_document_chunk').get().c}`);
  console.log(`filas_fts=${db.prepare('SELECT COUNT(*) AS c FROM rag_document_chunk_fts').get().c}`);

  medirCobertura(db, 'cobertura con el índice TAL CUAL está en la base');

  // términos que existen en el índice pero NO en el texto base (basura/index viejo)
  const baseTokens = new Map();
  for (const c of db.prepare('SELECT contenido_texto, metadata_json FROM rag_document_chunk').all()) {
    for (const t of tokenizar(`${c.contenido_texto} ${c.metadata_json ?? ''}`))
      baseTokens.set(t, (baseTokens.get(t) ?? 0) + 1);
  }
  const huerfanos = vocabulario(db).filter((t) => !baseTokens.has(t.term));
  console.log(`\ntérminos del índice que NO aparecen en el texto base: ${huerfanos.length}`);
  console.log(huerfanos.slice(0, 40).map((t) => `${t.term}(${t.cnt})`).join(', '));

  fs.writeFileSync(
    path.join(dirSalida, '_vocab_actual.txt'),
    vocabulario(db).map((t) => `${t.term}\t${t.col}\t${t.doc}\t${t.cnt}`).join('\n') + '\n',
    'utf8'
  );
  fs.writeFileSync(
    path.join(dirSalida, '_chunks_texto.txt'),
    db
      .prepare('SELECT id, indice_chunk, contenido_texto, metadata_json FROM rag_document_chunk ORDER BY id')
      .all()
      .map((c) => `### id=${c.id} indice=${c.indice_chunk}\n${c.contenido_texto}\n--- metadata: ${c.metadata_json}\n`)
      .join('\n'),
    'utf8'
  );
  console.log('\nvolcado: tools/_vocab_actual.txt  tools/_chunks_texto.txt');
} finally {
  db.close();
  for (const sufijo of ['', '-wal', '-shm']) {
    const f = `${primera.copia}${sufijo}`;
    if (fs.existsSync(f)) fs.rmSync(f, { force: true });
  }
}

// --------------------------------------------------------------------------
// 2. copia reconstruida: mismo análisis tras 'rebuild'
// --------------------------------------------------------------------------
const segunda = abrirCopia('rebuild');
db = segunda.db;
try {
  console.log('\n\n==================================================================');
  console.log('COPIA 2: la MISMA base tras INSERT INTO fts(fts) VALUES("rebuild")');
  console.log('==================================================================');
  db.exec(`INSERT INTO rag_document_chunk_fts(rag_document_chunk_fts) VALUES('rebuild')`);
  const despues = medirCobertura(db, 'cobertura tras rebuild');

  const nuevoVocab = despues.vocab;
  console.log(`vocab después de rebuild = ${nuevoVocab.size}`);
  const crudos = vocabulario(db);
  console.log('términos más frecuentes después de rebuild:');
  console.log(
    crudos
      .slice()
      .sort((a, b) => b.count - a.count)
      .slice(0, 25)
      .map((t) => `${t.term}(${t.cnt})`)
      .join(', ')
  );
  fs.writeFileSync(
    path.join(dirSalida, '_vocab_rebuild.txt'),
    crudos.map((t) => `${t.term}\t${t.col}\t${t.doc}\t${t.cnt}`).join('\n') + '\n',
    'utf8'
  );
  console.log('volcado: tools/_vocab_rebuild.txt');
} finally {
  db.close();
  for (const sufijo of ['', '-wal', '-shm']) {
    const f = `${segunda.copia}${sufijo}`;
    if (fs.existsSync(f)) fs.rmSync(f, { force: true });
  }
}
