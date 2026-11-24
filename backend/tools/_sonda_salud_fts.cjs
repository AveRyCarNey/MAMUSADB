'use strict';
/**
 * Sonda de salud del índice léxico sobre la base real (solo lectura).
 * No escribe en mamusa_guayana.db: integrity-check se ejecuta sobre una copia.
 */
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { DatabaseSync } = require('node:sqlite');

const raiz = path.resolve(__dirname, '..');
const original = path.join(raiz, 'mamusa_guayana.db');
const copia = path.join(os.tmpdir(), `mamusa_sonda_${Date.now()}.db`);

const fuente = new DatabaseSync(original, { readOnly: true });
fuente.prepare('VACUUM INTO ?').run(copia);
fuente.close();

const db = new DatabaseSync(copia);
const q = (s, ...a) => db.prepare(s).all(...a);
const out = {};

try {
  out.totalChunks = q('SELECT COUNT(*) n FROM rag_document_chunk')[0].n;
  out.totalFTS = q('SELECT COUNT(*) n FROM rag_document_chunk_fts')[0].n;
  out.docsize = q('SELECT COUNT(*) n FROM rag_document_chunk_fts_docsize')[0].n;

  // ¿El índice guarda su propio texto (contentless) o lee de rag_document_chunk?
  out.ftsSinDocsize = q(
    'SELECT COUNT(*) n FROM rag_document_chunk_fts f WHERE NOT EXISTS (SELECT 1 FROM rag_document_chunk_fts_docsize d WHERE d.id = f.rowid)'
  )[0].n;
  out.ftsTextoLeidoDesdeTablaBase = (() => {
    const fila = db.prepare('SELECT contenido_texto FROM rag_document_chunk_fts LIMIT 1').get();
    const base = db.prepare('SELECT contenido_texto FROM rag_document_chunk WHERE id = ?').get(fila ? 1 : -1);
    return {
      fts_len: fila && fila.contenido_texto ? String(fila.contenido_texto).length : 0,
      id: 1,
      base_len: base && base.contenido_texto ? String(base.contenido_texto).length : 0,
    };
  })();

  try {
    db.prepare("INSERT INTO rag_document_chunk_fts(rag_document_chunk_fts) VALUES('integrity-check')").run();
    out.integrityCheck = 'ok';
  } catch (e) {
    out.integrityCheck = `falló: ${e.message}`;
  }

  out.missingInFts = q(
    'SELECT COUNT(*) n FROM rag_document_chunk c WHERE NOT EXISTS (SELECT 1 FROM rag_document_chunk_fts f WHERE f.rowid = c.id)'
  )[0].n;
  out.ghostInFts = q(
    'SELECT COUNT(*) n FROM rag_document_chunk_fts f WHERE NOT EXISTS (SELECT 1 FROM rag_document_chunk c WHERE c.id = f.rowid)'
  )[0].n;

  // Distribución bm25 real para un término común.
  out.bm25Espirom = q(
    "SELECT rowid, bm25(rag_document_chunk_fts, 1.0, 0.15) r FROM rag_document_chunk_fts WHERE rag_document_chunk_fts MATCH 'espirom*' ORDER BY r LIMIT 6"
  );
  out.faseFinal = q(
    "SELECT rowid, bm25(rag_document_chunk_fts, 1.0, 0.15) r FROM rag_document_chunk_fts WHERE rag_document_chunk_fts MATCH 'fase* final*' ORDER BY r LIMIT 4"
  );

  // ¿Cuántos chunks contienen X como subcadena pero el FTS no lo devuelve?
  for (const termino of ['espirom', 'orinoco', 'pendiente', '5925']) {
    const sub = q(
      "SELECT COUNT(*) n FROM rag_document_chunk WHERE lower(contenido_texto) LIKE ?",
      `%${termino}%`
    )[0].n;
    const fts = q('SELECT COUNT(*) n FROM rag_document_chunk_fts WHERE rag_document_chunk_fts MATCH ?', `${termino}*`)[0].n;
    out[`termino_${termino}`] = { subcadena: sub, fts_prefijo: fts };
  }
} finally {
  db.close();
  fs.rmSync(copia, { force: true });
}

console.log(JSON.stringify(out, null, 2));
