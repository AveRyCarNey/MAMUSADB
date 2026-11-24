'use strict';
// Sonda: ¿FTS5 + función custom + trigger funcionan en node:sqlite?
const { DatabaseSync } = require('node:sqlite');
const d = new DatabaseSync(':memory:');

function lex(s) {
  return String(s ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

d.exec('CREATE TABLE t(id INTEGER PRIMARY KEY, txt TEXT)');
d.exec("CREATE VIRTUAL TABLE f USING fts5(tid UNINDEXED, tokens, tokenize='unicode61 remove_diacritics 2')");

try {
  d.function('lex', lex, { directOnly: false });
  console.log('d.function() soportado');
} catch (e) {
  console.log('d.function() NO soportado:', e.message);
}

try {
  d.exec(
    'CREATE TRIGGER tr_i AFTER INSERT ON t BEGIN ' +
      "INSERT INTO f(tid, tokens) VALUES (new.id, lex(new.txt)); END;"
  );
  console.log('TRIGGER con funcion custom: OK');
} catch (e) {
  console.log('TRIGGER con funcion custom FALLA:', e.message);
}

d.prepare('INSERT INTO t(txt) VALUES (?)').run('Junta Espirometalica de 32" para tanque METALMESH MM-5925');
d.prepare('INSERT INTO t(txt) VALUES (?)').run('Proppant 40/70 malla RESOPRO 5000 lb');

const q = (s) => {
  try {
    return d.prepare('SELECT tid, rank FROM f WHERE f MATCH ? ORDER BY rank LIMIT 5').all(s);
  } catch (e) {
    return 'ERROR: ' + e.message;
  }
};

console.log('espirometalic* ->', JSON.stringify(q('espirometalic*')));
console.log('"32"           ->', JSON.stringify(q('"32"')));
console.log('MM-5925        ->', JSON.stringify(q('MM-5925')));
console.log('mm             ->', JSON.stringify(q('mm*')));
console.log('5925           ->', JSON.stringify(q('5925')));
console.log('proppant OR resopro ->', JSON.stringify(q('proppant OR resopro')));
console.log('espirometalica (sin acento, texto tenia acento?) ->', JSON.stringify(q(lex('espirometálica'))));
console.log('bm25 func ->', JSON.stringify(q('bm25')));
