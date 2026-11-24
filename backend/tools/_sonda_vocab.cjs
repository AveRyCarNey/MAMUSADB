'use strict';
// Sonda: vocabulario real del índice + soporte de `separators` en unicode61.
const { DatabaseSync } = require('node:sqlite');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const svc = require('../services/busquedaLexica.js');

const REAL = path.resolve(__dirname, '..', 'mamusa_guayana.db');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sonda-vocab-'));
const copia = path.join(tmp, 'copia.db');
fs.copyFileSync(REAL, copia);
for (const ext of ['-wal', '-shm']) if (fs.existsSync(REAL + ext)) fs.copyFileSync(REAL + ext, copia + ext);

const db = new DatabaseSync(copia);
svc.asegurarIndicesLexicos(db, { silencioso: true });

console.log('--- 1. vocabulario completo del índice (término: filas_doc) ---');
try {
  db.exec(`CREATE VIRTUAL TABLE main.vocab_fts USING fts5vocab('${svc.FTS_TABLE}', 'col')`);
  const filas = db.prepare('SELECT * FROM vocab_fts ORDER BY term').all();
  console.log(`total términos: ${filas.length}`);
  for (const f of filas) console.log('   ', JSON.stringify(f));
  db.exec('DROP TABLE vocab_fts');
} catch (e) {
  console.log('   fts5vocab error:', e.message);
}

console.log('\n--- 2. separadores explícitos en unicode61 ---');
const variantes = [
  `unicode61 remove_diacritics 2 separators '_'`,
  `unicode61 remove_diacritics 2 separators "_-.,"`,
  `unicode61 remove_diacritics 2 separators '_' categories 'L* N* Co'`,
];
for (const tok of variantes) {
  try {
    db.exec(`CREATE VIRTUAL TABLE main.sonda USING fts5(t, tokenize = "${tok}")`);
    db.exec(`INSERT INTO main.sonda(rowid,t) VALUES (1,'numero_cotizacion MM-5925 camscanner_tecnologia 4500195572')`);
    db.exec(`CREATE VIRTUAL TABLE main.svocab USING fts5vocab('main.sonda','col')`);
    const toks = db.prepare('SELECT * FROM main.svocab ORDER BY term').all();
    console.log(`   OK ${JSON.stringify(tok)} ->`, toks.map((x) => JSON.stringify(x)).join(' '));
    const pr = db.prepare('SELECT rowid FROM main.sonda WHERE main.sonda MATCH ?').all('"cotizacion"*');
    console.log('      MATCH "cotizacion"* ->', pr.map((r) => r.rowid).join(','));
    db.exec('DROP TABLE main.svocab'); db.exec('DROP TABLE main.sonda');
  } catch (e) {
    console.log(`   FALLA ${JSON.stringify(tok)} -> ${e.message}`);
  }
}

console.log('\n--- 3. columna generada que referencia otra columna generada ---');
try {
  db.exec(`ALTER TABLE ${svc.CHUNKS_TABLE} ADD COLUMN g1 TEXT GENERATED ALWAYS AS (replace(contenido_texto,'_',' ')) VIRTUAL`);
  db.exec(`ALTER TABLE ${svc.CHUNKS_TABLE} ADD COLUMN g2 TEXT GENERATED ALWAYS AS (lower(g1)) VIRTUAL`);
  console.log('   OK: g2 sobre g1 creada ->', JSON.stringify(db.prepare(`SELECT g2 v FROM ${svc.CHUNKS_TABLE} LIMIT 1`).get().v).slice(0, 60));
} catch (e) {
  console.log('   FALLA:', e.message);
}

console.log('\n--- 4. FTS externa sobre columnas generadas ---');
try {
  db.exec('DROP TABLE IF EXISTS main.gen_fts');
  db.exec(`CREATE VIRTUAL TABLE main.gen_fts USING fts5(c, m, content='${svc.CHUNKS_TABLE}', content_rowid='id', tokenize="unicode61 remove_diacritics 2")`);
  db.exec(`INSERT INTO main.gen_fts(rowid,c,m) SELECT id, g2, lower(replace(IFNULL(metadata_json,''),'_',' ')) FROM ${svc.CHUNKS_TABLE}`);
  db.exec(`CREATE VIRTUAL TABLE main.gvocab USING fts5vocab('main.gen_fts','col')`);
  const toks = db.prepare("SELECT * FROM main.gvocab WHERE term LIKE '%espirom%' OR term LIKE '%volumen%' ORDER BY term LIMIT 30").all();
  console.log('   tokens:', toks.map((x) => JSON.stringify(x)).join(' '));
  console.log('   rebuild:', db.prepare('SELECT count(*) c FROM main.gen_fts WHERE main.gen_fts MATCH \'contenido_texto : "espirometalica"\'').get().c);
  db.exec('DROP TABLE main.gvocab'); db.exec('DROP TABLE main.gen_fts');
} catch (e) {
  console.log('   FALLA:', e.message);
}

db.close();
fs.rmSync(tmp, { recursive: true, force: true });
