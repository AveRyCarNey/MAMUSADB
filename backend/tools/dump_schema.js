const { DatabaseSync } = require('node:sqlite');
const path = require('path');
const dbPath = path.join(__dirname, '..', 'mamusa_guayana.db');
const d = new DatabaseSync(dbPath, { readOnly: true });
const rows = d.prepare("SELECT name, sql FROM sqlite_master WHERE type='table' AND name IN ('rag_document_chunk','tomo')").all();
for (const r of rows) console.log(r.name + '\n' + r.sql + '\n');
