'use strict';
const { DatabaseSync } = require('node:sqlite');

function norm(v) {
  if (v === null || v === undefined) return '';
  return String(v).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ').replace(/\s+/gu, ' ').trim();
}
function normMeta(v) {
  if (v === null || v === undefined) return '';
  try {
    const o = JSON.parse(v);
    const out = [];
    (function walk(x) {
      if (x === null || x === undefined) return;
      if (Array.isArray(x)) return x.forEach(walk);
      if (typeof x === 'object') { for (const k in x) walk(x[k]); return; }
      out.push(String(x));
    })(o);
    return norm(out.join(' '));
  } catch { return norm(v); }
}

function test(label, cols, deleteStyle) {
  console.log(`\n=== ${label} (delete: ${deleteStyle}) ===`);
  const d = new DatabaseSync(':memory:');
  d.exec('PRAGMA foreign_keys = ON');
  d.function('mamusa_lex', { directOnly: false }, norm);
  d.function('mamusa_lex_meta', { directOnly: false }, normMeta);
  d.exec('CREATE TABLE tomo (id INTEGER PRIMARY KEY, siglas TEXT NOT NULL UNIQUE)');
  d.exec(`CREATE TABLE rag_document_chunk (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tomo_id INTEGER NOT NULL REFERENCES tomo(id) ON DELETE CASCADE,
    indice_chunk INTEGER NOT NULL,
    contenido_texto TEXT NOT NULL,
    metadata_json TEXT
  )`);
  const names = cols.map((c) => c.n);
  try {
    d.exec(`CREATE VIRTUAL TABLE rag_document_chunk_fts USING fts5(
      ${names.join(', ')},
      content='rag_document_chunk', content_rowid='id',
      tokenize='unicode61 remove_diacritics 2')`);
  } catch (e) { console.log('  CREATE ERR:', e.message); return; }

  const delFts = deleteStyle === 'simple'
    ? `INSERT INTO rag_document_chunk_fts(rag_document_chunk_fts, rowid) VALUES ('delete', old.id)`
    : `INSERT INTO rag_document_chunk_fts(rag_document_chunk_fts, rowid, ${names.join(', ')})
       VALUES ('delete', old.id, ${cols.map((c) => c.f + '(old.' + c.src + ')').join(', ')})`;

  try {
    d.exec(`CREATE TRIGGER t_ai AFTER INSERT ON rag_document_chunk BEGIN
      INSERT INTO rag_document_chunk_fts(rowid, ${names.join(', ')})
      VALUES (new.id, ${cols.map((c) => c.f + '(new.' + c.src + ')').join(', ')});
    END`);
    d.exec(`CREATE TRIGGER t_ad AFTER DELETE ON rag_document_chunk BEGIN ${delFts}; END`);
    d.exec(`CREATE TRIGGER t_au AFTER UPDATE OF contenido_texto, metadata_json ON rag_document_chunk BEGIN
      ${delFts.replace(/old\./g, 'old.')}
      ;
      INSERT INTO rag_document_chunk_fts(rowid, ${names.join(', ')})
      VALUES (new.id, ${cols.map((c) => c.f + '(new.' + c.src + ')').join(', ')});
    END`);
  } catch (e) { console.log('  TRIGGER ERR:', e.message); return; }

  d.prepare('INSERT INTO tomo (id, siglas) VALUES (1, ?)').run('II');
  const ins = d.prepare('INSERT INTO rag_document_chunk (tomo_id, indice_chunk, contenido_texto, metadata_json) VALUES (?,?,?,?)');
  ins.run(1, 1, 'Junta Espirometalica de 32" MM-5925', JSON.stringify({ partida: '8467.90.00', tomo: 'Tomo II' }));
  ins.run(1, 2, 'Bauxilum 101155 para soldadura', JSON.stringify({ npu: 'NPU-77' }));
  ins.run(1, 3, 'Filtro de aceite hidraulico', null);

  // carga inicial via INSERT ... SELECT (idempotencia del backfill)
  try {
    d.exec(`INSERT INTO rag_document_chunk_fts(rowid, ${names.join(', ')})
            SELECT id, ${cols.map((c) => c.f + '(' + c.src + ')').join(', ')} FROM rag_document_chunk WHERE 1=0`);
    console.log('  backfill SELECT: ok');
  } catch (e) { console.log('  backfill SELECT ERR:', e.message); }

  const q = (sql, ...a) => { try { return JSON.stringify(d.prepare(sql).all(...a)); } catch (e) { return `ERR: ${e.message}`; } };
  const w = cols.length > 1 ? ', 1.0, 0.25' : '';

  console.log('  COUNT fts      :', q('SELECT COUNT(*) c FROM rag_document_chunk_fts'));
  console.log('  match 5925     :', q(`SELECT rowid FROM rag_document_chunk_fts WHERE rag_document_chunk_fts MATCH '"5925"'`));
  console.log('  bm25           :', q(`SELECT rowid, bm25(rag_document_chunk_fts${w}) s FROM rag_document_chunk_fts WHERE rag_document_chunk_fts MATCH '"5925"'`));
  console.log('  snippet(0)     :', q(`SELECT snippet(rag_document_chunk_fts, 0, '[', ']', '...', 24) s FROM rag_document_chunk_fts WHERE rag_document_chunk_fts MATCH '"5925"'`));
  if (cols.length > 1) {
    console.log('  match partida  :', q(`SELECT rowid FROM rag_document_chunk_fts WHERE rag_document_chunk_fts MATCH '"8467" "90" "00"'`));
    console.log('  match npu 77   :', q(`SELECT rowid FROM rag_document_chunk_fts WHERE rag_document_chunk_fts MATCH '"npu" "77"'`));
    console.log('  snippet(1)     :', q(`SELECT snippet(rag_document_chunk_fts, 1, '[', ']', '...', 30) s FROM rag_document_chunk_fts WHERE rag_document_chunk_fts MATCH '"npu"'`));
  }

  // UPDATE
  try { d.prepare('UPDATE rag_document_chunk SET contenido_texto = ? WHERE id = 3').run('Filtro Aceite Hidraulico MM-5925 variantZ'); console.log('  UPDATE         : ok'); }
  catch (e) { console.log('  UPDATE ERR     :', e.message); }
  console.log('  match variantZ :', q(`SELECT rowid FROM rag_document_chunk_fts WHERE rag_document_chunk_fts MATCH '"variantZ"'`));
  console.log('  residuo viejo  :', q(`SELECT rowid FROM rag_document_chunk_fts WHERE rag_document_chunk_fts MATCH '"hidraulico"'`));
  console.log('  snippet postupd:', q(`SELECT rowid, snippet(rag_document_chunk_fts, 0, '[', ']', '...', 30) s FROM rag_document_chunk_fts WHERE rag_document_chunk_fts MATCH '"variantZ"'`));

  // DELETE por cascada FK
  try { d.prepare('DELETE FROM tomo WHERE id = 1').run(); console.log('  DELETE cascade : ok'); }
  catch (e) { console.log('  DELETE ERR     :', e.message); }
  console.log('  COUNT fts      :', q('SELECT COUNT(*) c FROM rag_document_chunk_fts'));
  console.log('  COUNT base     :', q('SELECT COUNT(*) c FROM rag_document_chunk'));
  console.log('  residuo baux   :', q(`SELECT rowid FROM rag_document_chunk_fts WHERE rag_document_chunk_fts MATCH '"bauxilum"'`));
  d.close();
}

test('A) solo contenido_texto', [{ n: 'contenido_texto', src: 'contenido_texto', f: 'mamusa_lex' }], 'simple');
test('B) texto + metadata', [
  { n: 'contenido_texto', src: 'contenido_texto', f: 'mamusa_lex' },
  { n: 'metadata_json', src: 'metadata_json', f: 'mamusa_lex_meta' },
], 'simple');
test('C) texto + metadata (delete con columnas)', [
  { n: 'contenido_texto', src: 'contenido_texto', f: 'mamusa_lex' },
  { n: 'metadata_json', src: 'metadata_json', f: 'mamusa_lex_meta' },
], 'full');
