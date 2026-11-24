'use strict';
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mamusa-diag-'));
const copia = path.join(dir, 'copia.db');
fs.copyFileSync(path.join(__dirname, '..', 'mamusa_guayana.db'), copia);

const db = new DatabaseSync(copia);
const q = (s, ...a) => {
  try { return db.prepare(s).all(...a); } catch (e) { return { error: e.message }; }
};

console.log('== vocab (fts5vocab instance) ==');
try {
  db.exec('CREATE VIRTUAL TABLE tmp_vocab USING fts5vocab(rag_document_chunk_fts, instance)');
  console.log('cols:', q('PRAGMA table_info(tmp_vocab)'));
  console.log('total terms:', q('SELECT COUNT(*) c FROM tmp_vocab'));
  console.log('terms espirom%:', q("SELECT * FROM tmp_vocab WHERE term LIKE 'espirom%'"));
  console.log('terms esp%:', q("SELECT * FROM tmp_vocab WHERE term LIKE 'esp%'"));
  console.log('terms con digitos:', q("SELECT * FROM tmp_vocab WHERE term GLOB '[0-9]*' LIMIT 10"));
} catch (e) { console.log('vocab error:', e.message); }

console.log('\n== MATCH por rowid ==');
for (const m of ['"espirometria"', '"espirometria"*', 'espirometria', 'paciente', '"mm 5925"', 'contenido_texto : espirometria', '"espirometría"']) {
  let r;
  try { r = db.prepare('SELECT rowid, bm25(rag_document_chunk_fts) s FROM rag_document_chunk_fts WHERE rag_document_chunk_fts MATCH ?').all(m); }
  catch (e) { r = { error: e.message }; }
  console.log(JSON.stringify(m), '=>', Array.isArray(r) ? r.length + ' [' + r.map((x) => x.rowid).join(',') + ']' : r);
}

console.log('\n== docsize ==');
console.log('cols:', q('PRAGMA table_info(rag_document_chunk_fts_docsize)'));
console.log('sample:', q('SELECT * FROM rag_document_chunk_fts_docsize LIMIT 5'));

console.log('\n== config ==');
console.log(q('SELECT * FROM rag_document_chunk_fts_config'));

console.log('\n== definicion real ==');
console.log(q("SELECT sql FROM sqlite_master WHERE name LIKE 'rag_document_chunk_fts%'").map(r => r.sql));

console.log('\n== contenido_texto real id 1 ==');
console.log(q('SELECT id, substr(contenido_texto,1,200) t, metadata_json FROM rag_document_chunk WHERE id=1'));

db.close();
fs.rmSync(dir, { recursive: true, force: true });
