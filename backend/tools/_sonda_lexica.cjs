'use strict';
// _sonda_lexica.cjs — diagnóstico CommonJS de la capa léxica.
// No toca la base real para escribir: solo abre lecturas o copia a temp.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { DatabaseSync } = require('node:sqlite');
const svc = require('../services/busquedaLexica.js');

const RAIZ = path.resolve(__dirname, '..', '..');
const REAL = path.join(RAIZ, 'backend', 'mamusa_guayana.db');
const TMP = path.join(os.tmpdir(), `sonda_lex_${Date.now()}`);
fs.mkdirSync(TMP, { recursive: true });

function titulo(t) {
  console.log(`\n=== ${t} ===`);
}

function sombras(db) {
  const filas = db
    .prepare("SELECT name, type FROM sqlite_master WHERE name LIKE 'rag_document_chunk_fts%' ORDER BY name")
    .all();
  console.log('objetos fts:', filas.map((f) => `${f.type}:${f.name}`).join(', ') || '(ninguno)');
  for (const f of filas) {
    try {
      const c = db.prepare(`SELECT COUNT(*) AS c FROM "${f.name}"`).get().c;
      console.log(`   ${f.name} -> ${c} filas`);
    } catch (e) {
      console.log(`   ${f.name} -> ERROR ${e.message}`);
    }
  }
}

function intentos(db, etiquetas) {
  for (const q of etiquetas) {
    const { match } = svc.construirMatch(q, { prefijo: true, columna: null });
    const r = svc.buscarLexico(db, q, { limite: 5 });
    console.log(`   MATCH ${JSON.stringify(match)} -> disponible=${r.disponible} hits=${r.hits.length} ${r.motivo ?? ''}`);
    for (const h of r.hits.slice(0, 3)) {
      console.log(`      id=${h.id} bm25=${h.bm25Crudo} col=${h.columna} snip=${h.snippet.slice(0, 60)}`);
    }
  }
}

// ---------------------------------------------------------------- 1) base real, lectura
titulo('1) BASE REAL (openReadonly)');
const real = new DatabaseSync(REAL, { open: true, readOnly: true });
console.log('definicion:', svc.definicionTabla(real, svc.FTS_TABLE).replace(/\s+/g, ' '));
console.log('compatible:', svc.definicionCompatible(real));
console.log('filas chunks:', real.prepare('SELECT COUNT(*) AS c FROM rag_document_chunk').get().c);
console.log('contarFilasFTS:', svc.contarFilasFTS(real));
console.log('filasIndexadasReales:', svc.filasIndexadasReales(real));
sombras(real);
console.log('terminos reales con espirom:');
for (const f of real.prepare("SELECT id, substr(contenido_texto,1,80) AS t FROM rag_document_chunk WHERE contenido_texto LIKE '%espirom%' LIMIT 5").all()) {
  console.log(`   id=${f.id} ${f.t}`);
}
intentos(real, ['espirom', 'espirometría', 'espirometria forzada', 'oxigenoterapia', 'MM-5925', 'zzzznoexiste']);
console.log('match crudo sin prefijo/columna:');
try {
  const filas = real.prepare(`SELECT rowid, bm25(rag_document_chunk_fts, 1.00, 0.15) AS crude FROM rag_document_chunk_fts WHERE rag_document_chunk_fts MATCH '"espirom"*' LIMIT 5`).all();
  console.log('   "espirom"* ->', JSON.stringify(filas));
} catch (e) {
  console.log('   ERROR', e.message);
}
try {
  const filas = real.prepare(`SELECT rowid FROM rag_document_chunk_fts WHERE rag_document_chunk_fts MATCH 'contenido_texto : "espirom"*' LIMIT 5`).all();
  console.log('   contenido_texto:"espirom"* ->', JSON.stringify(filas));
} catch (e) {
  console.log('   ERROR columna-query:', e.message);
}
real.close();

// ---------------------------------------------------------------- 2) copia de la base real
titulo('2) COPIA DE LA BASE REAL (como copiaBase del test)');
const cp = path.join(TMP, 'copia.db');
// OJO: no se toca el -wal/-shm de la base real. En WAL, esos archivos contienen
// datos confirmados que aún no están en el .db; borrarlos destruiría cambios.
// Se copia la base con la sentencia VACUUM INTO de SQLite, que produce una copia
// consistente en un solo archivo.
{
  const src = new DatabaseSync(REAL, { open: true, readOnly: true });
  src.exec(`VACUUM main INTO '${cp.replace(/'/g, "''")}'`);
  src.close();
}
if (!fs.existsSync(cp)) throw new Error(`no se pudo crear la copia ${cp}`);
const dbC = new DatabaseSync(cp, { open: true });
console.log('antes de asegurar: filasIndexadasReales=', svc.filasIndexadasReales(dbC), 'contarFilasFTS=', svc.contarFilasFTS(dbC));
sombras(dbC);
console.log('asegurarIndicesLexicos:', JSON.stringify(svc.asegurarIndicesLexicos(dbC, { silencioso: true })));
sombras(dbC);
intentos(dbC, ['espirom', 'espirometria forzada', 'oxigenoterapia', 'MM-5925']);
dbC.close();

// ---------------------------------------------------------------- 3) fixture mínimo en memoria
titulo('3) FIXTURE MINIMO EN MEMORIA');
const mem = new DatabaseSync(':memory:');
mem.exec('PRAGMA foreign_keys = ON');
mem.exec(`CREATE TABLE documento (id INTEGER PRIMARY KEY, titulo TEXT NOT NULL, tipo TEXT, ano INTEGER, documento_path TEXT, hash TEXT, total_tokens INTEGER, actualizado_en TEXT);`);
mem.exec(`CREATE TABLE rag_tomo (id INTEGER PRIMARY KEY, documento_id INTEGER REFERENCES documento(id) ON DELETE CASCADE, pagina_desde INTEGER, pagina_hasta INTEGER);`);
mem.exec(`CREATE TABLE rag_document_chunk (id INTEGER PRIMARY KEY, document_id INTEGER NOT NULL REFERENCES documento(id) ON DELETE CASCADE, tomo_id INTEGER REFERENCES rag_tomo(id) ON DELETE SET NULL, chunk_index INTEGER NOT NULL, contenido_texto TEXT NOT NULL, metadata_json TEXT NOT NULL DEFAULT '{}', token_count INTEGER, UNIQUE (document_id, chunk_index));`);
mem.exec(`INSERT INTO documento (id, titulo) VALUES (1, 'Guía EPOC');`);
mem.exec(`INSERT INTO rag_tomo (id, documento_id, pagina_desde, pagina_hasta) VALUES (1, 1, 1, 10);`);
const ins = mem.prepare(
  'INSERT INTO rag_document_chunk(document_id, tomo_id, chunk_index, contenido_texto, metadata_json) VALUES (?,?,?,?,?)'
);
ins.run(1, 1, 1, 'Esferas de flujo inspiratorio: EPICS, IN-EPICS y B-TOT. Esfera EPICS inspiratoria para flujo inspiratorio.', '{}');
ins.run(1, 1, 2, 'Medidor de espirometría forzada MicroOrbit con boquilla boquilla MM-5925 y sensor de oxígeno.', '{"pedido":"MM-5925"}');
console.log('asegurar:', JSON.stringify(svc.asegurarIndicesLexicos(mem, { silencioso: true })));
sombras(mem);
intentos(mem, ['espirom', 'espirometría', 'espirometria forzada', 'oxigenoterapia', 'MM-5925', 'boquilla']);
console.log('definicion:', svc.definicionTabla(mem, svc.FTS_TABLE).replace(/\s+/g, ' '));

// 3b) ¿sobrevive una copia física del índice creado en memoria?
const memPath = path.join(TMP, 'mem.db');
mem.exec(`VACUUM main INTO '${memPath.replace(/'/g, "''")}'`);
mem.close();
const memCopy = new DatabaseSync(memPath, { open: true });
console.log('\n(3b) copia física del fixture en memoria:', JSON.stringify(svc.asegurarIndicesLexicos(memCopy, { silencioso: true })));
intentos(memCopy, ['espirom', 'MM-5925']);
memCopy.close();

// ---------------------------------------------------------------- 4) fixture en disco y copia física
titulo('4) FIXTURE EN DISCO -> COPIA FISICA -> reabrir (simula copiaBase)');
const origPath = path.join(TMP, 'orig.db');
const orig = new DatabaseSync(origPath, { open: true });
orig.exec('PRAGMA foreign_keys = ON');
orig.exec(`CREATE TABLE documento (id INTEGER PRIMARY KEY, titulo TEXT NOT NULL);`);
orig.exec(`CREATE TABLE rag_tomo (id INTEGER PRIMARY KEY, documento_id INTEGER REFERENCES documento(id) ON DELETE CASCADE);`);
orig.exec(`CREATE TABLE rag_document_chunk (id INTEGER PRIMARY KEY, document_id INTEGER NOT NULL REFERENCES documento(id) ON DELETE CASCADE, tomo_id INTEGER REFERENCES rag_tomo(id) ON DELETE SET NULL, chunk_index INTEGER NOT NULL, contenido_texto TEXT NOT NULL, metadata_json TEXT NOT NULL DEFAULT '{}', UNIQUE (document_id, chunk_index));`);
orig.exec(`INSERT INTO documento (id, titulo) VALUES (1,'Guía EPOC'),(2,'Código MM-5925'),(3,'Medidor de espirometría forzada'),(4,'Código MM-5925 forzada');`);
orig.exec(`INSERT INTO rag_tomo (id, documento_id) VALUES (1,1),(2,2),(3,3),(4,4);`);
const oins = orig.prepare(
  'INSERT INTO rag_document_chunk(document_id, tomo_id, chunk_index, contenido_texto, metadata_json) VALUES (?,?,?,?,?)'
);
oins.run(1, 1, 1, 'Esferas de flujo inspiratorio: EPICS, IN-EPICS y B-TOT.', '{}');
oins.run(2, 2, 1, 'Código MM-5925 pedido', '{"pedido":"MM-5925"}');
oins.run(3, 3, 1, 'Medidor de espirometría forzada MicroOrbit boquilla MM-5925 sensor de oxígeno saturación', '{}');
oins.run(4, 4, 1, 'Código MM-5925 para espirometría forzada', '{"codigo":"MM-5925"}');
console.log('orig asegurar:', JSON.stringify(svc.asegurarIndicesLexicos(orig, { silencioso: true })));
sombras(orig);
intentos(orig, ['espirom', 'espirometría', 'espirometria forzada', 'MM-5925', 'oxigenoterapia']);
const triggersOrig = orig.prepare("SELECT name FROM sqlite_master WHERE type='trigger'").all();
console.log('triggers en orig:', triggersOrig.map((t) => t.name).join(', '));
orig.close();

const copyPath = path.join(TMP, 'orig_copy.db');
fs.copyFileSync(origPath, copyPath);
const cop = new DatabaseSync(copyPath, { open: true });
console.log('copia ANTES de asegurar:', JSON.stringify(svc.asegurarIndicesLexicos(cop, { silencioso: true })));
sombras(cop);
intentos(cop, ['espirom', 'espirometría', 'espirometria forzada', 'MM-5925', 'oxigenoterapia']);
cop.close();

console.log('\nTMP:', TMP);
