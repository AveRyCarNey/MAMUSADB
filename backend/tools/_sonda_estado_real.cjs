'use strict';
const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync('./mamusa_guayana.db', { readOnly: true });

const objs = db
  .prepare("SELECT type, name, sql FROM sqlite_master WHERE type IN ('table','trigger') ORDER BY type, name")
  .all();
for (const o of objs) {
  console.log(`${o.type} | ${o.name} | ${String(o.sql || '').replace(/\s+/g, ' ').slice(0, 300)}`);
}

console.log('---');
console.log('chunks:', db.prepare('SELECT COUNT(*) c FROM rag_document_chunk').get().c);
try {
  console.log('fts rows:', db.prepare('SELECT COUNT(*) c FROM rag_lexico_fts').get().c);
} catch (e) {
  console.log('fts rows err:', e.message);
}
db.close();
