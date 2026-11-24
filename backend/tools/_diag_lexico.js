// Diagnóstico temporal del índice léxico (borrar cuando la búsqueda léxica esté estable).
//
// Regla de seguridad: la base real (mamusa_guayana.db) se abre SOLO en lectura.
// Todo lo que escriba (la tabla auxiliar fts5vocab) se hace sobre una COPIA
// temporal en _diag_lexico.db, que se borra al terminar.
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const BASE = path.resolve(__dirname, '..', 'mamusa_guayana.db');
const COPIA = path.resolve(__dirname, '..', '_diag_lexico.db');

const out = [];
const say = (...a) => out.push(a.join(' '));

// ---------------------------------------------------------------------------
// Copia de trabajo (copia en crudo: la base está en modo journal por defecto)
// ---------------------------------------------------------------------------
for (const f of [COPIA, `${COPIA}-wal`, `${COPIA}-shm`]) if (fs.existsSync(f)) fs.rmSync(f);
for (const f of [BASE, `${BASE}-wal`, `${BASE}-shm`]) {
  if (fs.existsSync(f)) fs.copyFileSync(f, path.join(path.dirname(COPIA), path.basename(f).replace('mamusa_guayana.db', path.basename(COPIA))));
}
if (!fs.existsSync(COPIA)) {
  say(`no se pudo crear la copia ${COPIA}`);
  console.log(out.join('\n'));
  process.exit(1);
}

const db = new DatabaseSync(COPIA);

// ---------------------------------------------------------------------------
// 0) Estado del índice
// ---------------------------------------------------------------------------
const definicion = db
  .prepare("SELECT sql FROM sqlite_master WHERE name = 'rag_document_chunk_fts'")
  .get()?.sql;
say('definicion FTS:', String(definicion).replace(/\s+/g, ' '));

const chunks = db.prepare('SELECT COUNT(*) c FROM rag_document_chunk').get().c;
let indexadas = -1;
try {
  indexadas = db.prepare('SELECT COUNT(*) c FROM rag_document_chunk_fts_docsize').get().c;
} catch (e) {
  say('sin tabla docsize:', e.message);
}
say(`chunks=${chunks} indexadas(docsize)=${indexadas}`);

// fts5vocab auxiliar (sólo en la copia)
try {
  db.exec(
    "CREATE VIRTUAL TABLE temp.rag_vocab USING fts5vocab('main', 'rag_document_chunk_fts', 'row')"
  );
} catch (e) {
  say('no se pudo crear fts5vocab:', e.message);
}
const vocabHay = (() => {
  try {
    db.prepare('SELECT term FROM temp.rag_vocab LIMIT 1').all();
    return true;
  } catch {
    return false;
  }
})();

// ---------------------------------------------------------------------------
// 1) ¿Qué texto REAL contiene "espirom"?
// ---------------------------------------------------------------------------
say('\n-- coincidencias textuales con "espirom" --');
const likeRows = db
  .prepare(
    `SELECT id, substr(contenido_texto, max(1, instr(lower(contenido_texto), 'espirom') - 70), 180) t
       FROM rag_document_chunk
      WHERE lower(contenido_texto) LIKE ?
      LIMIT 10`
  )
  .all('%espirom%');
say(`coincidencias LIKE espirom: ${likeRows.length}`);
for (const r of likeRows) say(`  id=${r.id}: ${String(r.t).replace(/\s+/g, ' ')}`);

// ---------------------------------------------------------------------------
// 2) Términos del vocabulario FTS5 relacionados
// ---------------------------------------------------------------------------
say('\n-- vocabulario FTS5: términos con "espirom" --');
if (vocabHay) {
  const terms = db
    .prepare("SELECT term, doc, cnt FROM temp.rag_vocab WHERE term LIKE ? ORDER BY cnt DESC LIMIT 25")
    .all('%espirom%');
  say(`  terminos encontrados: ${terms.length}`);
  for (const t of terms) say(`  ${JSON.stringify(t)}`);
  const total = db.prepare('SELECT COUNT(*) c, SUM(cnt) n FROM temp.rag_vocab').get();
  say(`  vocab total=${total.c} terminos, apariciones=${total.n}`);
} else {
  say('  (fts5vocab no disponible en esta build)');
}

// ---------------------------------------------------------------------------
// 3) Tokens que mezclan letras y dígitos (1850mm, 592mm, ...)
// ---------------------------------------------------------------------------
say('\n-- tokens mezclando letras y dígitos --');
if (vocabHay) {
  const mix = db
    .prepare(
      "SELECT term, doc, cnt FROM temp.rag_vocab WHERE (term GLOB '*[0-9]*[a-z]*' OR term GLOB '*[a-z]*[0-9]*') ORDER BY cnt DESC LIMIT 20"
    )
    .all();
  for (const t of mix) say(`  ${JSON.stringify(t)}`);
}

// ---------------------------------------------------------------------------
// 4) MATCH crudos
// ---------------------------------------------------------------------------
say('\n-- MATCH crudos --');
const pruebas = [
  ['espirometria', '"espirometria"'],
  ['espirometria* ', '"espirometria*"'],
  ['espirom* prefijo', '"espirom*"'],
  ['espirometrica', '"espirometrica"'],
  ['espirometrica*', '"espirometrica*"'],
  ['mm suelto', '"mm"'],
  ['5925', '"5925"'],
  ['mm AND 5925', '"mm" AND "5925"'],
  ['frase "mm 5925"', '"mm 5925"'],
  ['5925mm', '"5925mm"'],
  ['1850mm', '"1850mm"'],
  ['basura AND', 'AND OR NOT'],
];
for (const [etiqueta, match] of pruebas) {
  try {
    const filas = db
      .prepare('SELECT rowid FROM rag_document_chunk_fts WHERE rag_document_chunk_fts MATCH ? LIMIT 5')
      .all(match);
    say(`  ${etiqueta.padEnd(18)} ${JSON.stringify(match).padEnd(24)} -> ${filas.length} ids=${JSON.stringify(filas.map((f) => f.rowid))}`);
  } catch (e) {
    say(`  ${etiqueta.padEnd(18)} ${JSON.stringify(match).padEnd(24)} -> ERROR ${e.message}`);
  }
}

// ---------------------------------------------------------------------------
// 5) Muestra de contenido real para ver cómo tokeniza
// ---------------------------------------------------------------------------
say('\n-- muestra de contenido (chunks con números) --');
const muestra = db
  .prepare("SELECT id, substr(contenido_texto,1,220) t FROM rag_document_chunk WHERE contenido_texto GLOB '*[0-9][0-9][0-9]*' LIMIT 5")
  .all();
for (const r of muestra) say(`  id=${r.id}: ${String(r.t).replace(/\s+/g, ' ')}`);

console.log(out.join('\n'));
db.close();
for (const f of [COPIA, `${COPIA}-wal`, `${COPIA}-shm`]) if (fs.existsSync(f)) fs.rmSync(f);
