'use strict';
// Sonda 2: FTS5 external-content sin funcion custom (tokenizer nativo).
const { DatabaseSync } = require('node:sqlite');
const d = new DatabaseSync(':memory:');

d.exec('CREATE TABLE t(id INTEGER PRIMARY KEY, txt TEXT)');
d.exec(
  `CREATE VIRTUAL TABLE f USING fts5(
      txt,
      content='t',
      content_rowid='id',
      tokenize='unicode61 remove_diacritics 2'
   )`
);
d.exec(`
  CREATE TRIGGER t_ai AFTER INSERT ON t BEGIN
    INSERT INTO f(rowid, txt) VALUES (new.id, new.txt);
  END;
  CREATE TRIGGER t_ad AFTER DELETE ON t BEGIN
    INSERT INTO f(f, rowid, txt) VALUES ('delete', old.id, old.txt);
  END;
  CREATE TRIGGER t_au AFTER UPDATE ON t BEGIN
    INSERT INTO f(f, rowid, txt) VALUES ('delete', old.id, old.txt);
    INSERT INTO f(rowid, txt) VALUES (new.id, new.txt);
  END;
`);
console.log('FTS5 external-content + triggers: OK');

const filas = [
  'Junta Espirometalica de 32" para tanque METALMESH MM-5925',
  'Proppant 40/70 malla RESOPRO 5000 lb',
  'Válvula de retención espirometálica de 12 pulgadas, tanque 4',
  'Junta espirometálica 32 pulgadas para tanque metalmesh',
  'Pedido MM-11117001300 Bauxilum despachado parcialmente',
];
const ins = d.prepare('INSERT INTO t(txt) VALUES (?)');
for (const f of filas) ins.run(f);

const q = (s) => {
  try {
    return d
      .prepare(
        "SELECT rowid, bm25(f) AS b, snippet(f, 0, '<', '>', ' ... ', 12) AS s FROM f WHERE f MATCH ? ORDER BY b LIMIT 4"
      )
      .all(s);
  } catch (e) {
    return 'ERROR: ' + e.message;
  }
};

const casos = [
  'espirometalica',
  'espirometálica',
  'espirometalic*',
  'espirometalica AND pulgad*',
  'metalmesh AND "32"',
  'mm 5925',
  '"mm 5925"',
  'mm* 5925',
  '5925',
  'MM-5925',
  'proppant OR resopro',
  'bauxilum',
  'noexiste',
  '"espirometalica 32"',
];
for (const c of casos) {
  const r = q(c);
  console.log(
    (c + ' ').padEnd(28),
    Array.isArray(r) ? `hits=${r.length} ids=${r.map((x) => x.rowid).join(',')}` : r
  );
}

// counts / collocations
console.log('\n--- tokenización de MM-5925 vista por FTS ---');
console.log(JSON.stringify(q('"mm 5925"')));
console.log('size fts:', JSON.stringify(d.prepare('SELECT COUNT(*) c FROM f').get()));

// probar db.function con orden alterna
try {
  d.function('lex', { directOnly: false }, (s) => String(s ?? '').toUpperCase());
  console.log('\ndb.function(name, options, fn): OK ->', d.prepare('SELECT lex(?) v').get('abc').v);
} catch (e) {
  console.log('\ndb.function(name, options, fn) FALLA:', e.message);
}
